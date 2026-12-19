(()=>{
  const $=selector=>document.querySelector(selector);
  const tabs=[...document.querySelectorAll("#tabs button")];
  const form=$("#addItem"), cards=$("#cards"), notice=$("#notice");
  let page="Chat", items=[], pins=[], unread=0;
  function node(tag,text,parent=cards){
    const el=document.createElement(tag);
    el.textContent=text;
    parent.append(el);
    return el;
  }
  function action(parent,text,click){
    const button=node("button",text,parent);
    button.onclick=click;
    return button;
  }
  function show(name){
    page=name;
    const chat=page==="Chat";
    if(chat) unread=0;
    tabs[0].textContent=unread?"Chat ("+unread+")":"Chat";
    tabs.forEach((tab,i)=>tab.setAttribute("aria-pressed",String(i===0?chat:tab.textContent===page)));
    $("#work").hidden=chat;
    for(const el of [chatBox,typingBox,$("footer"),searchInput]) el.hidden=!chat;
    form.hidden=!["Tasks","Polls"].includes(page);
    form.elements.title.placeholder=page==="Tasks"?"What needs doing?":"Ask a question";
    form.elements.due.hidden=page!=="Tasks";
    $("#filter").hidden=page!=="Tasks";
    form.elements.choices.hidden=page!=="Polls";
    form.elements.assignee.hidden=page!=="Tasks";
    form.querySelector("button").textContent=page==="Tasks"?"Add task":"Start poll";
    form.reset();
    notice.textContent="";
    draw();
    if(chat) scrollChatToBottom();
  }
  tabs.forEach((tab,i)=>tab.onclick=()=>show(i?tab.textContent:"Chat"));
  mentionBadge.addEventListener("click",()=>show("Chat"));
  form.onsubmit=e=>{
    e.preventDefault();
    const d=Object.fromEntries(new FormData(form));
    d.kind=page==="Tasks"?"task":"poll";
    d.options=d.choices.split(",").map(v=>v.trim());
    socket.timeout(5000).emit("add-item",d,(err,msg)=>{
      notice.textContent=err?"Connection lost. Check the list before retrying.":msg||"";
      if(!err&&!msg) form.reset();
    });
  };
  function draw(){
    cards.replaceChildren();
    if(page==="Chat") return;
    const tasks=items.filter(i=>i.kind==="task"), polls=items.filter(i=>i.kind==="poll");
    const admin=currentUsers.some(u=>u.id===mySocketId && u.role==="admin");
    if(page==="Overview"){
      const done=tasks.filter(t=>t.status==="Done").length;
      node("h2","Room overview");
      const stats=node("div","");
      stats.className="stats";
      for(const [label,n] of [["Online",currentUsers.length],["Tasks done",done+" / "+tasks.length],["Open polls",polls.filter(p=>!p.closed).length],["Pinned",pins.length]]){
        const cell=node("article","",stats);
        node("small",label,cell);
        node("h3",n,cell);
      }
      node("h3","Task progress");
      const bar=node("progress","");
      bar.max=tasks.length||1;
      bar.value=done;
      node("p",tasks.length?Math.round(done/tasks.length*100)+"% complete":"Add tasks to start tracking progress.");
      action(cards,"Download report ↓",()=>{
        const report=["# "+currentRoom,new Date().toLocaleString(),"","## Tasks",
          ...tasks.map(t=>"- "+t.status+" | "+t.title+" | "+t.assignee),"","## Polls",
          ...polls.flatMap(p=>[p.title+(p.closed?" (closed)":" (open)"),...p.options.map((o,i)=>"- "+o+" — "+p.votes.filter(v=>v.choice===i).length+" votes")]),
          "","## Pins",...pins.map(m=>m.username+" — "+m.text)];
        const link=document.createElement("a");
        link.href=URL.createObjectURL(new Blob([report.join("\n")],{type:"text/plain"}));
        link.download="room-report.txt";
        link.click();
        setTimeout(()=>URL.revokeObjectURL(link.href),3000);
      });
      return;
    }
    if(page==="Pins"){
      pins.forEach(m=>cards.append(createMessageElement(m)));
      if(!pins.length) node("p","Use Pin on a chat message to save it here for everyone.");
      return;
    }
    const mine=$("#filter input").checked;
    const selected=page==="Tasks"?tasks.filter(t=>!mine||t.assigneeId===account.id):polls;
    if(page==="Polls") node("small","Votes are public. Choose again to change your vote.");
    if(!selected.length) node("p",page==="Tasks"?"Add your first task above.":"Start a poll with 2–6 choices.");
    for(const item of selected){
      const card=node("article","");
      const change=data=>socket.emit("change-item",{id:item.id,...data});
      node("small","Created by "+item.author+" · "+new Date(item.created).toLocaleDateString(),card);
      node("h3",item.title,card);
      if(item.kind==="task"){
        const allowed=admin||item.creatorId===account.id||item.assigneeId===account.id;
        node("p",item.assignee+(item.due?" / Due "+item.due:""),card);
        if(!allowed) node("small","View only",card);
        for(const status of ["To do","In progress","Done"]){
          const control=action(card,status,()=>change({status }));
          control.disabled=!allowed;
          control.setAttribute("aria-pressed",String(item.status===status));
        }
      } else {
        item.options.forEach((o,choice)=>{
          const voters=item.votes.filter(v=>v.choice===choice).map(v=>v.name);
          const option=action(card,o+" · "+voters.length,()=>change({choice}));
          option.className="option";
          option.disabled=!!item.closed;
          option.style.setProperty("--percent",100*voters.length/(item.votes.length||1)+"%");
          if(voters.length) node("small",voters.join(", "),card);
        });
        if(item.closed) node("p","Voting closed",card);
        else if(admin) action(card,"Close poll",()=>change({close:true}));
      }
      if(admin) action(card,"Remove",()=>{if(confirm("Remove this "+item.kind+"?")) change({remove:true})});
    }
  }
  socket.on("workspace",data=>{items=data.items;pins=data.pins;draw()});
  socket.on("room-users",()=>{
    $("#names").replaceChildren();
    currentUsers.forEach(u=>node("option",u.username,$("#names")));
    draw();
  });
  socket.on("message",()=>{if(page!=="Chat") tabs[0].textContent="Chat ("+(++unread)+")"});
  $("#filter input").onchange=draw;
  show("Chat");
})();
