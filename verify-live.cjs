const {chromium}=require("playwright-core");
const {randomUUID}=require("node:crypto");
(async()=>{
 const browser=await chromium.launch({channel:"chrome"});
 try{
  const room=randomUUID(),secret=randomUUID();
  const open=async mode=>{
    const p=await browser.newPage();
    p.setDefaultTimeout(12000);
    await p.goto(process.argv[2]);
    await p.click(".copy [data-mode="+mode+"]");
    if(mode==="join") await p.click("#flip");
    await p.fill("#auth [name=name]","demo_"+randomUUID().slice(0,8));
    await p.fill("#auth [name=password]",randomUUID());
    await p.click("#auth .blue");
    await p.waitForFunction(()=>socket.connected);
    await p.fill("#roomName",room);
    await p.fill("#roomPassword",secret);
    await p.click("#joinBtn");
    await p.waitForSelector(".chat");
    return p;
  };
  const a=await open("create"),b=await open("join");
  await a.fill("#messageInput","Connection check");
  await a.click("#sendBtn");
  await b.waitForSelector(".message-bubble");
  await b.waitForSelector("#alerts.blue");
  console.log("Public HTTPS chat and notification delivered");
 }finally{await browser.close()}
})();
