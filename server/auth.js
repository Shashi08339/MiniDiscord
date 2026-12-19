const crypto=require("node:crypto");
const derive=require("node:util").promisify(crypto.scrypt);
const digest=s=>crypto.createHash("sha256").update(s).digest("hex");
const lifetime=7*86400000;

module.exports=(app,db)=>{
  db.exec(`CREATE TABLE IF NOT EXISTS accounts(id TEXT PRIMARY KEY,name TEXT UNIQUE COLLATE NOCASE,salt TEXT,hash TEXT);
    CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,account TEXT,expires INTEGER);
    CREATE TABLE IF NOT EXISTS owners(room TEXT PRIMARY KEY,account TEXT);
    CREATE TABLE IF NOT EXISTS membership(room TEXT,account TEXT,PRIMARY KEY(room,account));
    CREATE TABLE IF NOT EXISTS files(path TEXT PRIMARY KEY,room TEXT,account TEXT);`);
  const active=new Map();
  const token=req=>digest(req.headers.cookie?.match(/(?:^|; *)mini=([a-f0-9]{64})(?:;|$)/)?.[1]||"");
  const lookup=req=>db.prepare("SELECT id,name,expires FROM sessions JOIN accounts ON accounts.id=sessions.account WHERE token=? AND expires>?").get(token(req),Date.now());
  const origin=req=>{
    if(!req.headers.origin) return true;
    try{return new URL(req.headers.origin).host===req.headers.host}catch{return false}
  };
  app.use((req,res,next)=>{
    res.set({"X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self' wss: ws:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'","Cache-Control":"no-store"});
    if(req.method==="POST" && (!origin(req)||req.headers["x-mini"]!=="1")) return res.sendStatus(403);
    next();
  });
  app.use(require("express").json({limit:"4kb"}));
  app.get("/me",(req,res)=>res.json(lookup(req)||null));
  const options={httpOnly:true,sameSite:"lax",secure:process.env.NODE_ENV==="production",path:"/"};
  function revoke(req){
    const key=token(req);
    db.prepare("DELETE FROM sessions WHERE token=? OR expires<=?").run(key,Date.now());
    for(const s of [...active.values()]) if(s.key===key) s.disconnect();
  }
  app.post("/logout",(req,res)=>{revoke(req);res.clearCookie("mini",options).end()});
  let attempts=0;
  setInterval(()=>attempts=0,60000).unref();
  app.post(["/signup","/login"],async(req,res)=>{
    if(++attempts>80) return res.status(429).send("Please try again in a minute.");
    const {name,password}=req.body||{};
    if(typeof name!=="string"||!/^[a-z0-9_]{3,24}$/i.test(name)||typeof password!=="string"||password.length<12||password.length>128)
      return res.status(400).send("Use 3–24 letters, numbers or underscores and a password of 12–128 characters.");
    let account=db.prepare("SELECT * FROM accounts WHERE name=?").get(name);
    const salt=account?.salt||crypto.randomUUID();
    const hash=await derive(password,salt,64);
    if(req.path==="/signup"){
      const id=crypto.randomUUID();
      if(!db.prepare("INSERT OR IGNORE INTO accounts VALUES(?,?,?,?)").run(id,name,salt,hash.toString("hex")).changes)
        return res.status(409).send("Username already taken.");
      account={name,id};
    }else if(!account||!crypto.timingSafeEqual(hash,Buffer.from(account.hash,"hex")))
      return res.status(401).send("Incorrect username or password.");
    revoke(req);
    const value=crypto.randomBytes(32).toString("hex");
    db.prepare("INSERT INTO sessions VALUES(?,?,?)").run(digest(value),account.id,Date.now()+lifetime);
    res.cookie("mini",value,{...options,maxAge:lifetime}).json({name:account.name,id:account.id});
  });
  return {active,lookup,token,origin};
};
