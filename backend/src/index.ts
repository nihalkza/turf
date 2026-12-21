import http from 'http';
import cors from 'cors';
import dotenv from 'dotenv';
import express from 'express';
import { matchMaker, Server } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { TerritoryRoom } from './rooms/TerritoryRoom';
import { isValidRoomCode, normalizeRoomCode } from './utils/RoomCode';

dotenv.config();

const PORT = Number(process.env.PORT) || 2567;
const HOST = '0.0.0.0';

function parseCorsOrigins(raw: string | undefined): string[] | true {
  if (!raw || raw.trim() === '*') return true;
  const list = raw
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
  return list.length > 0 ? list : true;
}

const corsOrigin = parseCorsOrigins(process.env.CORS_ORIGIN);

const app = express();
app.use(
  cors({
    origin: corsOrigin,
    credentials: true
  })
);
app.use(express.json());

app.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'territory-thief-backend',
    uptime: Math.round(process.uptime())
  });
});

app.get('/api/open-rooms', async (_req, res) => {
  try {
    const rooms = await matchMaker.query({ name: 'territory' });
    const open = rooms
      .filter(r => r.clients < r.maxClients && (!r.metadata?.phase || r.metadata.phase === 'lobby'))
      .map(r => ({
        roomId: r.roomId,
        roomCode: r.metadata?.roomCode || '',
        hostName: r.metadata?.hostName || 'Host',
        players: r.clients,
        maxPlayers: r.maxClients,
        gameMode: r.metadata?.gameMode === 'endless' ? 'endless' : 'win'
      }))
      .filter(r => r.roomCode);
    res.json({ rooms: open });
  } catch (err) {
    console.error('Error listing open rooms:', err);
    res.status(500).json({ error: 'Failed to list open rooms.' });
  }
});

app.get('/api/rooms/:code', async (req, res) => {
  try {
    const code = normalizeRoomCode(req.params.code);
    if (!isValidRoomCode(code)) {
      res.status(400).json({ error: 'Invalid room code format. Expected 6 characters.' });
      return;
    }

    const rooms = await matchMaker.query({ name: 'territory' });
    const match = rooms.find(r => r.metadata?.roomCode === code);
    if (!match) {
      res.status(404).json({ error: 'Room not found. Check the code and try again.' });
      return;
    }
    if (match.clients >= match.maxClients) {
      res.status(409).json({ error: `Room is already full (${match.clients}/${match.maxClients} players).` });
      return;
    }

    res.json({
      roomId: match.roomId,
      roomCode: code,
      clients: match.clients,
      maxClients: match.maxClients
    });
  } catch (err) {
    console.error('Error querying room:', err);
    res.status(500).json({ error: 'Failed to look up room.' });
  }
});

const server = http.createServer(app);
const gameServer = new Server({
  transport: new WebSocketTransport({
    server
  })
});

gameServer.define('territory', TerritoryRoom);

server.on('error', err => {
  console.error('Server startup error:', err);
  process.exit(1);
});

gameServer.listen(PORT, HOST).then(() => {
  console.log(`TERRITORY THIEF Colyseus server listening on http://${HOST}:${PORT}`);
}).catch(err => {
  console.error('Failed to bind Colyseus server:', err);
  process.exit(1);
});
