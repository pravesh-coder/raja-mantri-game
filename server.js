const express = require("express");
const http = require("http");
const { WebSocketServer } = require("ws");
const crypto = require("crypto");

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server });
app.use(express.static("public"));
app.get("/health", (_, res) => res.json({ ok: true }));

const rooms = new Map();
const PORT = process.env.PORT || 3000;
const ROLES = [
  { id: "raja", name: "Raja", points: 1000 },
  { id: "mantri", name: "Mantri", points: 800 },
  { id: "sipahi", name: "Sipahi", points: 500 },
  { id: "chor", name: "Chor", points: 0 }
];

function code() {
  return crypto.randomBytes(3).toString("hex").toUpperCase();
}
function send(ws, type, data={}) {
  if (ws.readyState === 1) ws.send(JSON.stringify({ type, ...data }));
}
function publicRoom(room) {
  return {
    code: room.code, mode: room.mode, status: room.status,
    players: room.players.map(p => ({ id:p.id, name:p.name, ready:p.ready })),
    round: room.round, scores: room.scores
  };
}
function broadcast(room) {
  const snapshot = publicRoom(room);
  room.players.forEach(p => send(p.ws, "room", { room:snapshot, you:p.id }));
}
function shuffle(a) {
  for (let i=a.length-1;i>0;i--) {
    const j=Math.floor(Math.random()*(i+1)); [a[i],a[j]]=[a[j],a[i]];
  }
  return a;
}
function startRound(room) {
  if (room.players.length !== 4) return;
  const roles = shuffle([...ROLES]);
  room.players.forEach((p,i) => { p.role=roles[i]; p.guess=null; });
  room.status="playing"; room.round++;
  room.guessOpen=true;
  room.players.forEach(p => send(p.ws,"role",{role:p.role,round:room.round}));
  broadcast(room);
}
function finishRound(room) {
  if (!room.players.every(p => p.guess !== null)) return;
  const minister=room.players.find(p=>p.role.id==="mantri");
  const thief=room.players.find(p=>p.role.id==="chor");
  const correct=minister.guess===thief.id;
  // Classic scoring: correct identification earns Minister 800; wrong identification
  // transfers the Minister's 800-point award to the Thief.
  if (correct) room.scores[minister.id]=(room.scores[minister.id]||0)+800;
  else room.scores[thief.id]=(room.scores[thief.id]||0)+800;
  room.players.forEach(p=>send(p.ws,"result",{
    roles:room.players.map(x=>({id:x.id,name:x.name,role:x.role})),
    guesses:room.players.map(x=>({id:x.id,guess:x.guess})),
    correct, minister:minister.id, thief:thief.id, scores:room.scores
  }));
  room.status="results"; room.guessOpen=false; broadcast(room);
}
function removePlayer(ws) {
  const roomCode=ws.roomCode, id=ws.playerId;
  if (!roomCode || !rooms.has(roomCode)) return;
  const room=rooms.get(roomCode);
  room.players=room.players.filter(p=>p.id!==id);
  if (room.players.length===0) rooms.delete(roomCode);
  else {
    if (room.status==="playing") room.status="waiting";
    room.players.forEach(p=>{p.role=null;p.guess=null;});
    broadcast(room);
    room.players.forEach(p=>send(p.ws,"notice",{message:"A player disconnected. The room has returned to the lobby."}));
  }
}
wss.on("connection", ws => {
  ws.on("message", raw => {
    let msg; try { msg=JSON.parse(raw); } catch { return; }
    if (msg.type==="create") {
      const roomCode=code();
      const room={code:roomCode,mode:msg.mode==="public"?"public":"private",status:"waiting",players:[],round:0,scores:{}};
      rooms.set(roomCode,room); join(ws,room,msg.name);
    } else if (msg.type==="join") {
      const room=rooms.get(String(msg.code||"").toUpperCase());
      if (!room) return send(ws,"error",{message:"Room not found."});
      join(ws,room,msg.name);
    } else if (msg.type==="list") {
      send(ws,"rooms",{rooms:[...rooms.values()].filter(r=>r.mode==="public"&&r.status==="waiting"&&r.players.length<4).map(publicRoom)});
    } else if (msg.type==="ready") {
      const room=rooms.get(ws.roomCode); if(!room)return;
      const p=room.players.find(x=>x.id===ws.playerId); if(p)p.ready=!!msg.ready;
      broadcast(room);
      if(room.players.length===4&&room.players.every(x=>x.ready)) startRound(room);
    } else if (msg.type==="guess") {
      const room=rooms.get(ws.roomCode); if(!room||room.status!=="playing")return;
      const p=room.players.find(x=>x.id===ws.playerId);
      if(!p||p.role.id!=="mantri"||p.guess!==null)return;
      if(!room.players.some(x=>x.id===msg.target&&x.role.id!=="mantri"))return;
      p.guess=msg.target;
      // Only the Minister guesses in the classic game; mark other seats as complete.
      room.players.filter(x=>x.id!==p.id).forEach(x=>x.guess="skip");
      finishRound(room);
    } else if (msg.type==="next") {
      const room=rooms.get(ws.roomCode); if(!room||room.status!=="results")return;
      if(room.players.length===4) {
        room.players.forEach(p=>{p.ready=true;p.guess=null;});
        startRound(room);
      }
    } else if (msg.type==="leave") {
      removePlayer(ws); ws.roomCode=null; ws.playerId=null;
    }
  });
  ws.on("close",()=>removePlayer(ws));
});
function join(ws,room,name) {
  if(room.players.length>=4)return send(ws,"error",{message:"This table already has four players."});
  const id=crypto.randomUUID();
  const player={id,name:String(name||"Player").trim().slice(0,18)||"Player",ws,ready:false,role:null,guess:null};
  room.players.push(player); ws.roomCode=room.code; ws.playerId=id;
  send(ws,"joined",{you:id,code:room.code});
  broadcast(room);
}
server.listen(PORT,()=>console.log(`Game server running on port ${PORT}`));
