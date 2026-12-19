const fs=require("node:fs");
const multer=require("multer");
module.exports=(app,db,auth)=>{
  const dir=require("node:path").resolve(process.env.UPLOAD_DIR||"uploads");
  fs.mkdirSync(dir,{recursive:true});
  const upload=multer({storage:multer.diskStorage({
    destination:dir,filename:(req,file,cb)=>cb(null,require("node:crypto").randomUUID())
  }),limits:{fileSize:10485760,files:1,fields:0}});
  let pending=0;
  app.post("/upload",(req,res,next)=>{
    const socket=auth.active.get(req.headers["x-socket"]);
    if(!socket?.roomKey || socket.key!==auth.token(req)||!auth.lookup(req)) return res.sendStatus(403);
    if(pending>=4 || db.prepare("SELECT count(*) AS n FROM files").get().n>=200)
      return res.sendStatus(429);
    pending++;
    res.once("close",()=>pending--);
    req.member=socket;
    next();
  },upload.single("file"),(req,res)=>{
    if(!req.file) return res.sendStatus(400);
    const url="/uploads/"+req.file.filename;
    db.prepare("INSERT INTO files VALUES(?,?,?)").run(url,req.member.roomKey,req.member.account.id);
    res.json({url,fileName:req.file.originalname,fileType:req.file.mimetype});
  });
  app.get("/uploads/:file",(req,res)=>{
    const account=auth.lookup(req);
    if(!account||!db.prepare("SELECT 1 FROM files JOIN membership USING(room) WHERE files.path=? AND membership.account=?").get(req.path,account.id))
      return res.sendStatus(404);
    res.attachment();
    res.set("Content-Security-Policy","sandbox; default-src 'none'");
    res.sendFile(req.params.file,{root:dir});
  });
};
