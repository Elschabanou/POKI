const express = require("express");
const http = require("http");
const path = require("path");
const WebSocket = require("ws");

const PORT = Number(process.env.PORT || 3000);
const app = express();
const server = http.createServer(app);

// Serve the repo root (index.html, src/, assets/, style.css, ...)
const staticRoot = path.join(__dirname, "..");
app.use(express.static(staticRoot));

// Optional SPA fallback (safe even without a router)
app.get("*", (req, res) => res.sendFile(path.join(staticRoot, "index.html")));

// --- WebSocket State-Relay (same origin/port) ---
const wss = new WebSocket.Server({server, path: "/ws"});

let nextId = 1;
const clients = new Map(); // id -> ws
const states = new Map(); // id -> last state

function broadcast(obj, exceptWs) {
  const msg = JSON.stringify(obj);
  for (const ws of clients.values()) {
    if (ws.readyState === WebSocket.OPEN && ws !== exceptWs) ws.send(msg);
  }
}

function safeParseJSON(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

wss.on("connection", (ws) => {
  const id = String(nextId++);
  clients.set(id, ws);

  const existing = {};
  for (const [pid, st] of states) existing[pid] = st;
  ws.send(JSON.stringify({type: "welcome", id, players: existing}));
  broadcast({type: "playerJoined", id}, ws);

  ws.on("message", (raw) => {
    const data = safeParseJSON(raw);
    if (!data) return;

    if (data.type === "state" && data.state && typeof data.state === "object") {
      // minimal sanity: expect arrays of numbers
      const pos = data.state.position;
      const quat = data.state.quaternion;
      if (
        Array.isArray(pos) &&
        pos.length === 3 &&
        pos.every((n) => Number.isFinite(n)) &&
        Array.isArray(quat) &&
        quat.length === 4 &&
        quat.every((n) => Number.isFinite(n))
      ) {
        const state = {position: pos, quaternion: quat};
        states.set(id, state);
        broadcast({type: "state", id, state}, ws);
      }
    }
  });

  ws.on("close", () => {
    clients.delete(id);
    states.delete(id);
    broadcast({type: "playerLeft", id});
  });
});

server.listen(PORT, () => {
  console.log(`HTTP server listening on http://localhost:${PORT}`);
  console.log(`WebSocket server listening on ws://localhost:${PORT}/ws`);
});
