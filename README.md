# TERRITORY THIEF — NO MERCY 1v1

A real-time, authoritative 1v1 multiplayer territory-capture game built with **Phaser 3**, **Colyseus**, **TypeScript**, and **Vite**, designed for mobile browsers and desktop.

## Project Structure

```text
territory/
├── backend/                  # Authoritative Colyseus Node.js + TypeScript server
│   ├── src/
│   │   ├── game/             # MovementSystem, TerritorySystem, CollisionSystem, PowerUpSystem, ScoreSystem
│   │   ├── rooms/            # TerritoryRoom (max 2 players, private 6-char codes, reconnection)
│   │   ├── schemas/          # GameState, PlayerState Colyseus schemas
│   │   ├── utils/            # RoomCode, Validation & rate limiting
│   │   └── index.ts          # Express + Colyseus WebSocket server (/health, /api/rooms/:code)
│   ├── tests/                # Multiplayer lifecycle & game mechanics tests
│   ├── .env.example
│   ├── package.json
│   └── tsconfig.json
├── frontend/                 # Phaser 3 + Colyseus.js + Vite frontend
│   ├── src/
│   │   ├── config/           # Environment & server URL resolution
│   │   ├── entities/         # Territory (100x100 CanvasTexture), Player, PowerUp
│   │   ├── game/             # Phaser GameConfig
│   │   ├── multiplayer/      # ColyseusClient, RoomManager
│   │   ├── scenes/           # BootScene, MenuScene, LobbyScene, GameScene, ResultScene
│   │   ├── systems/          # InputController (Touch Joystick + WASD/Arrows), CameraController, SoundManager
│   │   ├── ui/               # Glassmorphic screens & modals
│   │   ├── styles/           # Responsive dark neon CSS
│   │   └── main.js
│   ├── .env.example
│   ├── index.html
│   ├── package.json
│   └── vite.config.js
├── .github/workflows/deploy.yml  # GitHub Pages automated deployment
└── render.yaml                   # Render Web Service deployment config
```

## Features

- **Authoritative 1v1 Colyseus Backend:** Server controls movement, `100 x 100` flood-fill territory capture, trail cutting, power-ups, 3-minute timer, scoring, and match outcomes.
- **Optimized Territory Sync:** Sends compact RLE snapshots on join/reconnect/match-start and delta cell updates on capture (no full-grid broadcast on player movement).
- **Private Room Matchmaking:** 6-character room codes, copy-code button, invalid/full-room rejection (max 2 players), ready checks, host start, rematch, and 20s reconnection window.
- **5 Balanced Power-Ups:** Speed Boost (`⚡`), Shield (`🛡️`), Teleport (`🌀`), Double Capture (`2X`), and Radar (`📡`).
- **Mobile-First Controls:** Touch floating virtual joystick / swipe + Teleport button (`touch-action: none`, no accidental scrolling), plus desktop WASD/Arrow keys + Spacebar.
- **Web Audio Synth:** Disabled by default; toggleable SFX & ambient music with zero external audio asset dependencies.

## Local Development Setup

### 1. Backend
```bash
cd backend
cp .env.example .env
npm install
npm run dev
```
Server listens on `http://0.0.0.0:2567` (`GET /health`).

### 2. Frontend
In a second terminal:
```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```
Open `http://localhost:5173` in two browser windows (or two devices on the same LAN using your machine's LAN IP in `VITE_SERVER_URL`).

## Automated Testing

Build the backend and run the unit + real 2-client WebSocket integration tests:
```bash
cd backend
npm run build
npm test
```

Build the frontend production bundle:
```bash
cd frontend
npm run build
```

## Production Deployment (Render + GitHub Pages)

### Step 1: Deploy Backend to Render
1. Push this repository to GitHub.
2. In **Render**, create a **New Blueprint** (uses `render.yaml`) or **New Web Service** connected to your repo:
   - **Root Directory:** `backend`
   - **Build Command:** `npm ci && npm run build`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/health`
3. Set environment variable `CORS_ORIGIN` to your GitHub Pages origin, e.g. `https://<your-username>.github.io`.
4. Copy your deployed Render service URL (e.g. `https://territory-thief-backend.onrender.com`).

### Step 2: Deploy Frontend to GitHub Pages
1. In your GitHub repository, open **Settings → Pages** and set **Source** to **GitHub Actions**.
2. Open **Settings → Secrets and variables → Actions → Variables** and add:
   - **Name:** `VITE_SERVER_URL`
   - **Value:** `wss://territory-thief-backend.onrender.com` (use your actual Render URL with `wss://`)
3. Push to `main` (or manually trigger **Deploy Frontend to GitHub Pages** in the Actions tab).
4. Open `https://<your-username>.github.io/<repo-name>/` on two phones, create a private room, share the 6-character code, and play!

## Known Notes / Limitations
- Two-browser live UI gameplay on separate phones was not executed in a live cloud deployment here (the repository is ready to push to GitHub/Render; local Node integration tests verified full 2-client WebSocket gameplay against the compiled Colyseus server).
- Free-tier Render instances spin down after inactivity, so the first connection after idle may take ~20–30 seconds to wake.
