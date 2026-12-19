const el=id=>document.getElementById(id);
const authDialog=el("auth"), loginForm=authDialog.querySelector("form");
const inviteName=new URLSearchParams(location.search).get("room");
let signup=false, nextRoom="join";
function authenticate(create,action){
  signup=create;
  nextRoom=action;
  authDialog.querySelector("h2").textContent=create?"Create account":"Welcome back";
  loginForm.querySelector("button").textContent=create?"Sign up":"Log in";
  loginForm.querySelector("p").textContent="";
  loginForm.elements.password.autocomplete=create?"new-password":"current-password";
  el("flip").textContent=create?"Already registered? Log in":"New here? Sign up";
  authDialog.showModal();
  loginForm.elements.name.focus();
}
el("reveal").onchange=e=>loginForm.elements.password.type=e.target.checked?"text":"password";
el("flip").onclick=()=>authenticate(!signup,nextRoom);
for(const d of [authDialog,el("inbox")]) d.querySelector(".close").onclick=()=>d.close();
async function logout(){
  const res=await fetch("/logout",{method:"POST",headers:{"X-Mini":"1"}});
  if(res.ok) location.assign("/");
}
el("logout").onclick=logout;
el("accountBtn").onclick=()=>account?logout():authenticate(false,"join");
function signedIn(data){
  account=data;
  el("accountBtn").textContent="Log out";
  document.querySelector("nav .blue").textContent="Create room";
  socket.connect();
}
loginForm.onsubmit=async e=>{
  e.preventDefault();
  const button=loginForm.querySelector("button");
  button.disabled=true;
  try{
    const res=await fetch(signup?"/signup":"/login",{method:"POST",headers:{"Content-Type":"application/json","X-Mini":"1"},body:JSON.stringify(Object.fromEntries(new FormData(loginForm)))});
    if(!res.ok) return loginForm.querySelector("p").textContent=await res.text();
    signedIn(await res.json());
    loginForm.reset();
    loginForm.elements.password.type="password";
    authDialog.close();
    openRoom(nextRoom);
  } catch {loginForm.querySelector("p").textContent="Connection failed. Please retry."}
  finally{button.disabled=false}
};
fetch("/me").then(r=>r.json()).then(data=>{
  if(data) signedIn(data);
  if(inviteName){
    roomNameInput.value=inviteName;
    openRoom("join");
  }
}).catch(()=>toast("Could not restore your session."));
socket.on("connect_error",err=>{
  if(err.message==="Sign in required") location.reload();
});
socket.on("disconnect",reason=>{
  if(reason==="io server disconnect") location.reload();
});
let timer,events=[],read=0;
const storageKey=()=>"seen:"+account.id+":"+currentRoom;
function toast(text){
  clearTimeout(timer);
  el("toast").textContent=text;
  el("toast").hidden=false;
  timer=setTimeout(()=>el("toast").hidden=true,3800);
}
function renderInbox(){
  const list=el("events");
  list.replaceChildren();
  if(el("inbox").open && events.length){
    read=events[0].seq;
    localStorage.setItem(storageKey(),String(read));
  }
  const count=events.filter(a=>a.seq>read).length;
  el("alerts").textContent=count?"Alerts "+count:"Alerts";
  el("alerts").classList.toggle("blue",count>0);
  document.title=(count?"("+count+") ":"")+currentRoom+" · MiniDiscord";
  if(!events.length) list.textContent="You're all caught up.";
  for(const a of events){
    const row=document.createElement("p");
    row.textContent=a.actor+" "+a.body;
    const time=document.createElement("small");
    time.textContent=new Date(a.stamp).toLocaleString();
    row.append(time);
    list.append(row);
  }
}
socket.on("recent",rows=>{
  read=Number(localStorage.getItem(storageKey())||0);
  events=rows.filter(a=>a.actor!==account.name);
  renderInbox();
});
socket.on("denied",toast);
socket.on("activity",a=>{
  events=[a,...events].slice(0,60);
  renderInbox();
  const text=a.actor+" "+a.body;
  if(!el("inbox").open) toast(text);
  if(document.hidden && localStorage.getItem("notify:"+account.id)==="on" && window.Notification?.permission==="granted"){
    try{new Notification(currentRoom,{body:text})}catch{}
  }
});
el("alerts").onclick=()=>{el("inbox").showModal();renderInbox()};
el("invite").onclick=async()=>{
  const url=location.origin+"/?room="+encodeURIComponent(currentRoom);
  try{await navigator.clipboard.writeText(url);el("invite").textContent="Copied · share the password separately"}
  catch{prompt("Copy invite link",url)}
};
const desktop=el("desktop");
function updateDesktop(){
  desktop.textContent=localStorage.getItem("notify:"+account?.id)==="on"?"Mute browser alerts":"Enable browser alerts";
}
el("inbox").addEventListener("beforetoggle",updateDesktop);
desktop.onclick=async()=>{
  const key="notify:"+account.id;
  if(localStorage.getItem(key)==="on") localStorage.removeItem(key);
  else if(!window.Notification||await Notification.requestPermission()!=="granted"){
    desktop.textContent="Browser alerts unavailable";
    return;
  }else localStorage.setItem(key,"on");
  updateDesktop();
};
