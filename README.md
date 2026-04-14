# POKI 3D Viewer

Kurzes Minimales Projekt zum Rendern eines GLB-Modells (`992.glb`) auf einer flachen Ebene.

Vorraussetzungen

- Node.js/npm installiert

Projekt starten

1. Optional: `npm install` (nicht zwingend, da `npx http-server` verwendet wird)
2. Starte den statischen Server: `npm start`
3. (Optional, für Mehrspieler) Starte den WebSocket-Server in einem zweiten Terminal: `npm run server`
4. Öffne im Browser: `http://localhost:3000`

Model verwenden

- Lege das Modell unter `assets/source/992.glb` ab.
- Die App lädt `./assets/source/992.glb` automatisch.

# Arcade Police Chase — Prototype

Run locally (Node.js required):

```bash
npm install
npm start
# open http://localhost:3000 in one or two browser windows
```

Notes:

- Minimal HTML5 Canvas prototype with arcade driving and basic police AI.
- Local WebSocket server included for simple 2-player LAN sync.
- Upgrades are session-only and limited; only one car is available initially.

Place your 3D car model at `public/assets/992.glb`. The game will attempt to load `/assets/992.glb` on startup and fall back to a placeholder box if the file is missing or fails to load.
