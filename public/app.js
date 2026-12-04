const $=id=>document.getElementById(id);
let ws, me=null, room=null, myRole=null, myReady=false;
const screens=["home","lobby","game","results"];
function show(id){screens.forEach(x=>$(x).classList.toggle("hidden",x!==id));}
function toast(s){$("toast").textContent=s;$("toast").style.display="block";setTimeout(()=>$("toast").style.display="none",2600);}
function connect(){
 if(ws&&ws.readyState===WebSocket.OPEN)return Promise.resolve();
 return new Promise((resolve,reject)=>{
  const proto=location.protocol==="https:"?"wss":"ws";ws=new WebSocket(`${proto}://${location.host}`);
  ws.onopen=resolve;ws.onerror=()=>reject(new Error("Could not connect to game server."));
  ws.onmessage=e=>handle(JSON.parse(e.data));
  ws.onclose=()=>{if(room)toast("Connection lost. Refresh to reconnect.");};
 });
}
function name(){return $("name").value.trim()||"Player";}
async function send(data){try{await connect();ws.send(JSON.stringify(data));}catch(e){toast(e.message);}}
$("createPrivate").onclick=()=>send({type:"create",mode:"private",name:name()});
$("createPublic").onclick=()=>send({type:"create",mode:"public",name:name()});
$("join").onclick=()=>send({type:"join",code:$("roomCode").value.trim(),name:name()});
$("browse").onclick=()=>send({type:"list"});
$("ready").onclick=()=>{myReady=!myReady;send({type:"ready",ready:myReady});$("ready").textContent=myReady?"Ready ✓ (tap to cancel)":"I'm ready";};
$("copyCode").onclick=async()=>{try{await navigator.clipboard.writeText(room.code);toast("Room code copied!");}catch{toast("Room code: "+room.code);}};
["leaveLobby","leaveGame","leaveResults"].forEach(id=>$(id).onclick=()=>{send({type:"leave"});room=null;myRole=null;myReady=false;show("home");});
$("nextRound").onclick=()=>send({type:"next"});
function handle(m){
 if(m.type==="error"){toast(m.message);return;}
 if(m.type==="joined"){me=m.you;toast("Joined room "+m.code);return;}
 if(m.type==="notice"){toast(m.message);return;}
 if(m.type==="rooms"){
  const root=$("publicRooms");root.innerHTML="<h3>Public rooms</h3>";
  if(!m.rooms.length){root.innerHTML+="<p class='muted'>No public rooms available right now.</p>";return;}
  m.rooms.forEach(r=>{const b=document.createElement("button");b.className="secondary wide";b.textContent=`${r.code} · ${r.players.length}/4 players`;b.onclick=()=>send({type:"join",code:r.code,name:name()});root.appendChild(b);});return;
 }
 if(m.type==="room"){
  room=m.room;me=m.you||me;
  if(room.status==="waiting"){show("lobby");renderLobby();}
  else if(room.status==="playing"){show("game");renderGame();}
  else if(room.status==="results")show("results");
 }
 if(m.type==="role"){myRole=m.role;$("roundNo").textContent=m.round;show("game");renderGame();}
 if(m.type==="result"){renderResults(m);show("results");}
}
function renderLobby(){
 $("codeLabel").textContent=room.code;
 $("players").innerHTML=room.players.map(p=>`<div class="player"><strong>${esc(p.name)} ${p.id===me?"(you)":""}</strong><span class="tag">${p.ready?"READY":"NOT READY"}</span></div>`).join("");
 $("slots").innerHTML=Array.from({length:4},(_,i)=>`<div class="slot">${i<room.players.length?"PLAYER "+(i+1):"OPEN SEAT"}</div>`).join("");
}
function renderGame(){
 if(!myRole)return;
 $("gameCode").textContent=room?.code||"";
 $("roleSymbol").textContent=({raja:"♛",mantri:"⚖",sipahi:"⚔",chor:"🎭"})[myRole.id];
 $("roleName").textContent=myRole.name.toUpperCase();$("rolePoints").textContent=myRole.points+" points";
 $("roleHint").textContent=myRole.id==="mantri"?"Your task: identify which player is the Chor.":myRole.id==="chor"?"Keep your identity secret. The Minister is trying to find you.":myRole.id==="raja"?"You are the Raja. Keep your identity secret until the reveal.":"You are the Sipahi. Keep your identity secret until the reveal.";
 const isMinister=myRole.id==="mantri";$("ministerGuess").classList.toggle("hidden",!isMinister);$("waitingGuess").classList.toggle("hidden",isMinister);
 if(isMinister&&room){$("guessChoices").innerHTML=room.players.filter(p=>p.id!==me).map(p=>`<button data-id="${p.id}">Choose ${esc(p.name)}<small>Suspected player</small></button>`).join("");$("guessChoices").querySelectorAll("button").forEach(b=>b.onclick=()=>{if(confirm("Accuse "+b.textContent.split("\n")[0]+" as the Chor?"))send({type:"guess",target:b.dataset.id});});}
}
function renderResults(m){
 $("resultMessage").textContent=m.correct?"Correct! The Minister identified the Chor.":"The Minister did not identify the Chor. The Chor receives the Minister's points.";
 $("roleResults").innerHTML=m.roles.map(p=>`<div class="player"><strong>${esc(p.name)}</strong><span class="tag">${p.role.name} · ${p.role.points} base points</span></div>`).join("");
 $("scoreboard").innerHTML=Object.entries(m.scores).map(([id,score])=>{const p=m.roles.find(x=>x.id===id);return `<div class="scoreline"><span>${esc(p?.name||"Player")}</span><b>${score} pts</b></div>`;}).join("")||"No points yet.";
}
function esc(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
if("serviceWorker"in navigator)window.addEventListener("load",()=>navigator.serviceWorker.register("/sw.js").catch(()=>{}));
