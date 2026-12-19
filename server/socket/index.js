const {Server} = require("socket.io");
const {randomUUID} = require("node:crypto");
const formatTime = require("../utils/time");

module.exports = (server,db,auth) => {
  db.exec(`CREATE TABLE IF NOT EXISTS activity(seq INTEGER PRIMARY KEY AUTOINCREMENT,room TEXT,actor TEXT,body TEXT,stamp INTEGER);
    CREATE INDEX IF NOT EXISTS room_activity ON activity(room);
    CREATE TABLE IF NOT EXISTS rooms(name TEXT PRIMARY KEY,salt TEXT,hash TEXT);
    CREATE TABLE IF NOT EXISTS messages(room TEXT,id TEXT PRIMARY KEY,data TEXT);
    CREATE INDEX IF NOT EXISTS history ON messages(room);`);
  let joins=0;
  setInterval(()=>joins=0,60000).unref();
  const io = new Server(server,{maxHttpBufferSize:65536,allowRequest:(req,cb)=>cb(null,auth.origin(req))});
  io.use((socket,next)=>{
    socket.account=auth.lookup(socket.request);
    socket.key=auth.token(socket.request);
    next(socket.account?undefined:new Error("Sign in required"));
  });
  const attachWorkspace=require("./workspace")(db,io);
  const members = new Map();
  const valid = (s,n) => typeof s==="string" && s.trim() && s.length<=n;
  io.on("connection", socket=>{
    auth.active.set(socket.id,socket);
    const account=socket.account;
    const expiry=setTimeout(()=>socket.disconnect(),Math.max(0,account.expires-Date.now()));
    let budget=80;
    const refill=setInterval(()=>budget=80,10000);
    socket.use((packet,next)=>{if(--budget>=0) next()});
    let room, user, publish, joining=false;
    const broadcast = () => io.to(room).emit("room-users",members.get(room));
    function leave(){
      clearInterval(refill);
      clearTimeout(expiry);
      auth.active.delete(socket.id);
      if(!room) return;
      const list=members.get(room);
      list.splice(list.indexOf(user),1);
      socket.leave(room);
      if(list.length){

        broadcast();
      } else members.delete(room);
      room=null;
    }
    socket.on("disconnect",leave);
    socket.on("join-room",async data=>{
      const username=account.name;
      const {room:name,password,mode}=data||{};
      const fail=m=>socket.emit("join-failed",m);
      if(room || joining || !['join','create'].includes(mode) || !valid(name,48)||!valid(username,24)||!valid(password,128)) return fail("Check your room details.");
      const saved=db.prepare("SELECT * FROM rooms WHERE name=?").get(name);
      if(saved && mode==="create") return fail("Room already exists. Choose Join room.");
      if(!saved && mode==="join") return fail("Room not found. Check spelling or create it.");
      const salt=saved?.salt||randomUUID();
      if(++joins>120) return fail("Please retry in a minute.");
      joining=true;
      const hash=(await require("node:util").promisify(require("node:crypto").scrypt)(password,salt,32)).toString("hex");
      joining=false;
      if(!socket.connected) return;
      if(saved && saved.hash!==hash) return fail("Incorrect room password.");

      const key="room:"+name;
      if(!saved){
        if(!db.prepare("INSERT OR IGNORE INTO rooms VALUES(?,?,?)").run(name,salt,hash).changes) return fail("Room exists.");
        db.prepare("INSERT INTO owners VALUES(?,?)").run(key,account.id);
      }
      const owner=db.prepare("SELECT account FROM owners WHERE room=?").get(key);
      const users=members.get(key)||[];
      if(users.some(u=>u.username.toLowerCase()===username.toLowerCase())) return fail("That name is in use.");
      room=key;
      user={username,id:socket.id,status:"online",accountId:account.id,role:owner?.account===account.id?"admin":"user"};
      socket.roomKey=room;
      db.prepare("INSERT OR IGNORE INTO membership VALUES(?,?)").run(room,account.id);
      users.push(user);
      members.set(room,users);
      socket.join(room);
      const messages=db.prepare("SELECT data FROM messages WHERE room=? ORDER BY rowid DESC LIMIT 50").all(room).reverse().map(r=>JSON.parse(r.data));
      socket.emit("join-success",{room:name,users,messages,yourId:socket.id});
      const recent=db.prepare("SELECT seq,actor,body,stamp FROM activity WHERE room=? ORDER BY seq DESC LIMIT 60").all(room);
      socket.emit("recent",recent);
      socket.notice=body=>{
        const stamp=Date.now();
        const seq=db.prepare("INSERT INTO activity(room,actor,body,stamp) VALUES(?,?,?,?)").run(room,username,body,stamp).lastInsertRowid;
        socket.to(room).emit("activity",{seq,actor:username,body,stamp});
      };
      publish=attachWorkspace(socket,room,user);
      broadcast();
    });
    socket.on("kick-user",data=>{
      if(!room || user.role!=="admin" || !members.get(room).some(u=>u.id===data?.targetId && u!==user)) return;
      const target=io.sockets.sockets.get(data.targetId);
      target.emit("kicked",{room:room.slice(5)});
      target.disconnect();
    });
    socket.on("typing",()=>{if(room) socket.to(room).emit("typing",user.username)});
    function post(text,file={}){
      if(!room || !valid(text,4000)) return;
      const msg={id:randomUUID(),username:user.username,ownerId:account.id,time:formatTime(),text,reactions:{},...file};
      db.prepare("INSERT INTO messages VALUES(?,?,?)").run(room,msg.id,JSON.stringify(msg));
      io.to(room).emit("message",msg);
      socket.notice(file.fileUrl?"shared a file":"sent a message");
    }
    socket.on("message",d=>post(d?.text));
    socket.on("file-message",d=>{
      if(room && typeof d?.fileUrl==="string" && /^\/uploads\/[a-f0-9-]{36}$/.test(d.fileUrl) && valid(d.fileType,128) && db.prepare("SELECT 1 FROM files WHERE path=? AND room=? AND account=?").get(d.fileUrl,room,account.id))
        post(d.fileName,{fileUrl:d.fileUrl,fileName:d.fileName,fileType:d.fileType});
    });
    for(const event of ["pin-message","react-message","edit-message","delete-message"]){
      socket.on(event,d=>{
        if(!room || !valid(d?.messageId,36)) return;
        const row=db.prepare("SELECT data FROM messages WHERE room=? AND id=?").get(room,d.messageId);
        if(!row) return;
        const msg=JSON.parse(row.data);
        if(msg.deleted) return;
        if(event==="pin-message"){
          msg.pinned=!msg.pinned;
          if(msg.pinned) socket.notice("pinned a message");
        } else if(event==="react-message"){
          if(!["👍","🔥","😂"].includes(d.emoji)) return;
          const key=msg.id+d.emoji;
          const active=socket.data[key]=!socket.data[key];
          msg.reactions[d.emoji]=(msg.reactions[d.emoji]||0)+(active?1:-1);
        } else if(msg.ownerId!==account.id) return;
        else if(event==="edit-message"){
          if(!valid(d.newText,4000)||msg.fileUrl) return;
          Object.assign(msg,{text:d.newText,edited:true});
        } else {
          Object.assign(msg,{text:"Message deleted",deleted:true,reactions:{}});
          delete msg.fileUrl;
          delete msg.fileName;
        }
        db.prepare("UPDATE messages SET data=? WHERE id=?").run(JSON.stringify(msg),msg.id);
        io.to(room).emit("message-updated",msg);
        if(msg.pinned || event==="pin-message") publish();
      });
    }
  });
};
