const WebSocket = require("ws");

const PORT = 3001;
const wss = new WebSocket.Server({port: PORT});

let nextId = 1;
const clients = new Map(); // id -> ws
const states = new Map(); // id -> last state

function broadcast(obj, exceptWs) {
  const msg = JSON.stringify(obj);
  for (const [id, ws] of clients) {
    if (ws.readyState === WebSocket.OPEN && ws !== exceptWs) ws.send(msg);
  }
}

wss.on("connection", (ws) => {
  const id = String(nextId++);
  clients.set(id, ws);
  // send welcome with existing players' states
  const existing = {};
  for (const [pid, st] of states) existing[pid] = st;
  ws.send(JSON.stringify({type: "welcome", id, players: existing}));

  // notify others
  broadcast({type: "playerJoined", id}, ws);

  ws.on("message", (raw) => {
    let data;
    try {
      data = JSON.parse(raw);
    } catch (e) {
      return;
    }
    if (data.type === "state") {
      // store and broadcast
      states.set(id, data.state);
      broadcast({type: "state", id, state: data.state}, ws);
    }
  });

  ws.on("close", () => {
    clients.delete(id);
    states.delete(id);
    broadcast({type: "playerLeft", id});
  });
});

console.log(`WebSocket server listening on ws://localhost:${PORT}`);
const express = require("express");
const http = require("http");
const WebSocket = require("ws");
const path = require("path");

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({server});

app.use(express.static(path.join(__dirname, "..", "public")));

// Simple in-memory client registry
const clients = new Map();

wss.on("connection", (ws) => {
  const id = Math.random().toString(36).slice(2, 9);
  clients.set(id, ws);
  ws.send(JSON.stringify({type: "welcome", id}));

  ws.on("message", (msg) => {
    // Broadcast received state to all other clients
    let data;
    try {
      data = JSON.parse(msg);
    } catch (e) {
      return;
    }

    if (data.type === "state") {
      // attach sender id and rebroadcast
      const out = JSON.stringify(Object.assign({}, data, {from: id}));
      for (const [otherId, otherWs] of clients.entries()) {
        if (otherId === id) continue;
        if (otherWs.readyState === WebSocket.OPEN) otherWs.send(out);
      }
    }
  });

  ws.on("close", () => {
    clients.delete(id);
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () =>
  console.log(`Server running on http://localhost:${PORT}`),
);
