const {randomUUID}=require("node:crypto");

module.exports=function workspace(db,io){
  db.exec(`CREATE TABLE IF NOT EXISTS items(
    room TEXT, id TEXT PRIMARY KEY, kind TEXT, payload TEXT);
    CREATE INDEX IF NOT EXISTS room_items ON items(room);`);
  const list=db.prepare("SELECT payload FROM items WHERE room=? ORDER BY rowid DESC");
  const pins=db.prepare("SELECT data FROM messages WHERE room=? AND json_extract(data,'$.pinned')=1 AND json_extract(data,'$.deleted') IS NOT 1 ORDER BY rowid DESC");
  const read=db.prepare("SELECT payload FROM items WHERE room=? AND id=?");
  const valid=(v,n)=>typeof v==="string" && v.trim().length>0 && v.length<=n;

  return (socket,room,user)=>{
    function publish(target=io.to(room)){
      target.emit("workspace",{
        items:list.all(room).map(r=>JSON.parse(r.payload)),
        pins:pins.all(room).map(r=>JSON.parse(r.data))
      });
    }
    publish(socket);
    socket.on("add-item",(d,ack)=>{
      if(typeof ack!=="function") return;
      if(d?.assignee && typeof d.assignee!=="string") return ack("Invalid assignee");
      if(!valid(d?.title,140)) return ack("Enter a title.");
      const item={id:randomUUID(),kind:d.kind,title:d.title.trim(),author:user.username,creatorId:user.accountId,created:Date.now()};
      if(d.kind==="task"){
        const assigned=valid(d.assignee,24)&&db.prepare("SELECT id,name FROM accounts JOIN membership ON membership.account=accounts.id WHERE room=? AND name=?").get(room,d.assignee.trim());
        if(d.assignee?.trim?.() && !assigned) return ack("Choose someone who has joined this room.");
        item.assignee=assigned?.name||"Unassigned";
        item.assigneeId=assigned?.id||null;
        if(typeof d.due==="string" && /^\d{4}-\d{2}-\d{2}$/.test(d.due)) item.due=d.due;
        item.status="To do";
      } else if(d.kind==="poll"){
        if(!Array.isArray(d.options)||d.options.length<2||d.options.length>6||!d.options.every(o=>valid(o,60)) ||
          new Set(d.options.map(o=>o.trim().toLowerCase())).size!==d.options.length)
          return ack("Enter 2–6 different choices, up to 60 characters each.");
        item.options=d.options.map(o=>o.trim());
        item.votes=[];
      } else return ack("Unknown item type.");
      db.prepare("INSERT INTO items VALUES(?,?,?,?)").run(room,item.id,item.kind,JSON.stringify(item));
      publish();
      socket.notice(item.kind==="task"?"created a task for "+item.assignee+" - "+item.title:"started a poll - "+item.title);
      ack();
    });
    socket.on("change-item",d=>{
      if(!valid(d?.id,36)) return;
      const row=read.get(room,d.id);
      if(!row) return;
      const item=JSON.parse(row.payload);
      if(d.remove && user.role==="admin"){
        db.prepare("DELETE FROM items WHERE room=? AND id=?").run(room,item.id);
        return publish();
      }
      if(item.kind==="task" && ["To do","In progress","Done"].includes(d.status)){
        if(user.role!=="admin" && user.accountId!==item.creatorId && user.accountId!==item.assigneeId)
          return socket.emit("denied","Only the creator, assignee or room owner can update this task.");
        item.status=d.status;
        socket.notice("set "+item.title+" to "+item.status);
      } else if(item.kind==="poll" && d.close && user.role==="admin"){
        item.closed=true;
        socket.notice("closed the poll - "+item.title);
      } else if(item.kind==="poll" && !item.closed && Number.isInteger(d.choice) && item.options[d.choice]){
        item.votes=item.votes.filter(v=>v.name.toLowerCase()!==user.username.toLowerCase());
        socket.notice("voted on "+item.title);
        item.votes.push({name:user.username,choice:d.choice});
      } else return;
      db.prepare("UPDATE items SET payload=? WHERE room=? AND id=?").run(JSON.stringify(item),room,item.id);
      publish();
    });
    return publish;
  };
};
