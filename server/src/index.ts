import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import { Server } from 'socket.io';
import { GameRoom } from './GameRoom.js';
import type {
  CreateRoomPayload,
  CreateTradePayload,
  JoinRoomPayload,
  RoomRules,
  TokenId,
} from '../../shared/types.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT ?? 3001);

const app = express();
app.use(cors());
app.use(express.json());

const httpServer = http.createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST'],
  },
  transports: ['websocket', 'polling'],
  pingInterval: 20000,
  pingTimeout: 15000,
});

const rooms = new Map<string, GameRoom>();
const socketRoomMap = new Map<string, string>(); // socketId -> roomCode

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return rooms.has(code) ? generateRoomCode() : code;
}

function broadcastRoomState(room: GameRoom): void {
  io.to(room.roomCode).emit('game:state', room.getState());
  broadcastPublicRooms();
}

function getPublicRoomList() {
  return Array.from(rooms.values())
    .filter((r) => r.isPublic && r.status === 'lobby' && r.players.length < 6)
    .map((r) => r.getSummary());
}

function broadcastPublicRooms(): void {
  io.emit('lobby:rooms', getPublicRoomList());
}

// REST endpoints
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, rooms: rooms.size, uptime: process.uptime() });
});

app.get('/api/rooms', (_req, res) => {
  res.json(getPublicRoomList());
});

// Serve production frontend if built
const clientDistCandidates = [
  path.resolve(__dirname, '../../../dist/client'),
  path.resolve(__dirname, '../../client/dist'),
  path.resolve(process.cwd(), 'dist/client'),
];
const clientDist = clientDistCandidates.find((p) => fs.existsSync(path.join(p, 'index.html')));

if (clientDist) {
  app.use(express.static(clientDist));
  app.get('/{*splat}', (_req, res) => {
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

// Cleanup inactive rooms every 5 minutes
setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms.entries()) {
    const emptyLobby = room.status === 'lobby' && room.players.length === 0;
    const stale = !room.hasConnectedHumans() && now - room.lastActivityAt > 30 * 60 * 1000;
    if (emptyLobby || stale) {
      room.destroy();
      rooms.delete(code);
    }
  }
}, 5 * 60 * 1000);

// Socket.IO handlers
io.on('connection', (socket) => {
  socket.emit('lobby:rooms', getPublicRoomList());

  const getContext = () => {
    const code = socketRoomMap.get(socket.id);
    if (!code) return null;
    const room = rooms.get(code);
    if (!room) return null;
    const player = room.getPlayerBySocket(socket.id);
    if (!player) return null;
    return { room, player };
  };

  socket.on('lobby:list', (cb?: (roomsList: ReturnType<typeof getPublicRoomList>) => void) => {
    cb?.(getPublicRoomList());
  });

  socket.on('room:create', (payload: CreateRoomPayload, cb?: (res: unknown) => void) => {
    const roomCode = generateRoomCode();
    const room = new GameRoom(
      roomCode,
      payload.roomName || `Table de ${payload.playerName || 'Paris'}`,
      payload.isPublic ?? true,
      payload.rules,
      broadcastRoomState,
    );
    rooms.set(roomCode, room);

    const joined = room.addOrReconnectPlayer(
      socket.id,
      payload.playerName || 'Joueur 1',
      payload.token || 'car',
      payload.playerToken,
    );

    if (!joined.ok) {
      rooms.delete(roomCode);
      cb?.({ ok: false, error: joined.error });
      return;
    }

    socket.join(roomCode);
    socketRoomMap.set(socket.id, roomCode);
    broadcastRoomState(room);
    cb?.({
      ok: true,
      roomCode,
      playerId: joined.playerId,
      playerToken: joined.playerToken,
      state: room.getState(),
    });
  });

  socket.on('room:join', (payload: JoinRoomPayload, cb?: (res: unknown) => void) => {
    const code = (payload.roomCode || '').trim().toUpperCase();
    const room = rooms.get(code);
    if (!room) {
      cb?.({ ok: false, error: `Aucun salon trouvé avec le code « ${code} ».` });
      return;
    }

    const joined = room.addOrReconnectPlayer(
      socket.id,
      payload.playerName || 'Joueur',
      payload.token || 'hat',
      payload.playerToken,
    );

    if (!joined.ok) {
      cb?.({ ok: false, error: joined.error });
      return;
    }

    socket.join(code);
    socketRoomMap.set(socket.id, code);
    broadcastRoomState(room);
    cb?.({
      ok: true,
      roomCode: code,
      playerId: joined.playerId,
      playerToken: joined.playerToken,
      state: room.getState(),
    });
  });

  socket.on('room:leave', (cb?: (res: unknown) => void) => {
    const code = socketRoomMap.get(socket.id);
    if (code) {
      const room = rooms.get(code);
      socket.leave(code);
      socketRoomMap.delete(socket.id);
      if (room) {
        room.leaveRoom(socket.id);
        if (room.players.length === 0) {
          room.destroy();
          rooms.delete(code);
          broadcastPublicRooms();
        }
      }
    }
    cb?.({ ok: true });
  });

  socket.on('lobby:add_bot', (cb?: (res: unknown) => void) => {
    const ctx = getContext();
    if (!ctx) return cb?.({ ok: false, error: 'Non connecté à un salon.' });
    cb?.(ctx.room.addBot(ctx.player.id));
  });

  socket.on('lobby:remove_bot', (botId: string, cb?: (res: unknown) => void) => {
    const ctx = getContext();
    if (!ctx) return cb?.({ ok: false, error: 'Non connecté à un salon.' });
    cb?.(ctx.room.removeBot(ctx.player.id, botId));
  });

  socket.on('lobby:rules', (rules: Partial<RoomRules>, cb?: (res: unknown) => void) => {
    const ctx = getContext();
    if (!ctx) return cb?.({ ok: false, error: 'Non connecté à un salon.' });
    cb?.(ctx.room.updateRules(ctx.player.id, rules));
  });

  socket.on('lobby:token', (token: TokenId, cb?: (res: unknown) => void) => {
    const ctx = getContext();
    if (!ctx) return cb?.({ ok: false, error: 'Non connecté à un salon.' });
    cb?.(ctx.room.selectToken(ctx.player.id, token));
  });

  socket.on('lobby:ready', (cb?: (res: unknown) => void) => {
    const ctx = getContext();
    if (!ctx) return cb?.({ ok: false, error: 'Non connecté à un salon.' });
    cb?.(ctx.room.toggleReady(ctx.player.id));
  });

  socket.on('game:start', (cb?: (res: unknown) => void) => {
    const ctx = getContext();
    if (!ctx) return cb?.({ ok: false, error: 'Non connecté à un salon.' });
    cb?.(ctx.room.startGame(ctx.player.id));
  });

  socket.on('game:restart', (cb?: (res: unknown) => void) => {
    const ctx = getContext();
    if (!ctx) return cb?.({ ok: false, error: 'Non connecté à un salon.' });
    cb?.(ctx.room.restartToLobby(ctx.player.id));
  });

  socket.on('game:roll', (cb?: (res: unknown) => void) => {
    const ctx = getContext();
    if (!ctx) return cb?.({ ok: false, error: 'Non connecté.' });
    cb?.(ctx.room.rollDice(ctx.player.id));
  });

  socket.on('game:buy', (cb?: (res: unknown) => void) => {
    const ctx = getContext();
    if (!ctx) return cb?.({ ok: false, error: 'Non connecté.' });
    cb?.(ctx.room.buyProperty(ctx.player.id));
  });

  socket.on('game:decline', (cb?: (res: unknown) => void) => {
    const ctx = getContext();
    if (!ctx) return cb?.({ ok: false, error: 'Non connecté.' });
    cb?.(ctx.room.declineProperty(ctx.player.id));
  });

  socket.on('game:end_turn', (cb?: (res: unknown) => void) => {
    const ctx = getContext();
    if (!ctx) return cb?.({ ok: false, error: 'Non connecté.' });
    cb?.(ctx.room.endTurn(ctx.player.id));
  });

  socket.on('game:jail_pay', (cb?: (res: unknown) => void) => {
    const ctx = getContext();
    if (!ctx) return cb?.({ ok: false, error: 'Non connecté.' });
    cb?.(ctx.room.payJailFine(ctx.player.id));
  });

  socket.on('game:jail_card', (cb?: (res: unknown) => void) => {
    const ctx = getContext();
    if (!ctx) return cb?.({ ok: false, error: 'Non connecté.' });
    cb?.(ctx.room.useJailCard(ctx.player.id));
  });

  socket.on('auction:bid', (amount: number, cb?: (res: unknown) => void) => {
    const ctx = getContext();
    if (!ctx) return cb?.({ ok: false, error: 'Non connecté.' });
    cb?.(ctx.room.placeBid(ctx.player.id, amount));
  });

  socket.on('auction:pass', (cb?: (res: unknown) => void) => {
    const ctx = getContext();
    if (!ctx) return cb?.({ ok: false, error: 'Non connecté.' });
    cb?.(ctx.room.passAuction(ctx.player.id));
  });

  socket.on('property:build', (spaceIndex: number, cb?: (res: unknown) => void) => {
    const ctx = getContext();
    if (!ctx) return cb?.({ ok: false, error: 'Non connecté.' });
    cb?.(ctx.room.buildHouse(ctx.player.id, spaceIndex));
  });

  socket.on('property:sell_house', (spaceIndex: number, cb?: (res: unknown) => void) => {
    const ctx = getContext();
    if (!ctx) return cb?.({ ok: false, error: 'Non connecté.' });
    cb?.(ctx.room.sellHouse(ctx.player.id, spaceIndex));
  });

  socket.on('property:mortgage', (spaceIndex: number, cb?: (res: unknown) => void) => {
    const ctx = getContext();
    if (!ctx) return cb?.({ ok: false, error: 'Non connecté.' });
    cb?.(ctx.room.mortgageProperty(ctx.player.id, spaceIndex));
  });

  socket.on('property:unmortgage', (spaceIndex: number, cb?: (res: unknown) => void) => {
    const ctx = getContext();
    if (!ctx) return cb?.({ ok: false, error: 'Non connecté.' });
    cb?.(ctx.room.unmortgageProperty(ctx.player.id, spaceIndex));
  });

  socket.on('debt:pay', (cb?: (res: unknown) => void) => {
    const ctx = getContext();
    if (!ctx) return cb?.({ ok: false, error: 'Non connecté.' });
    cb?.(ctx.room.payPendingDebt(ctx.player.id));
  });

  socket.on('debt:bankrupt', (cb?: (res: unknown) => void) => {
    const ctx = getContext();
    if (!ctx) return cb?.({ ok: false, error: 'Non connecté.' });
    cb?.(ctx.room.declareBankruptcy(ctx.player.id));
  });

  socket.on('trade:propose', (payload: CreateTradePayload, cb?: (res: unknown) => void) => {
    const ctx = getContext();
    if (!ctx) return cb?.({ ok: false, error: 'Non connecté.' });
    cb?.(ctx.room.proposeTrade(ctx.player.id, payload));
  });

  socket.on('trade:accept', (cb?: (res: unknown) => void) => {
    const ctx = getContext();
    if (!ctx) return cb?.({ ok: false, error: 'Non connecté.' });
    cb?.(ctx.room.acceptTrade(ctx.player.id));
  });

  socket.on('trade:reject', (cb?: (res: unknown) => void) => {
    const ctx = getContext();
    if (!ctx) return cb?.({ ok: false, error: 'Non connecté.' });
    cb?.(ctx.room.rejectTrade(ctx.player.id));
  });

  socket.on('chat:send', (text: string, cb?: (res: unknown) => void) => {
    const ctx = getContext();
    if (!ctx) return cb?.({ ok: false, error: 'Non connecté.' });
    cb?.(ctx.room.sendChat(ctx.player.id, text));
  });

  socket.on('disconnect', () => {
    const code = socketRoomMap.get(socket.id);
    socketRoomMap.delete(socket.id);
    if (!code) return;
    const room = rooms.get(code);
    if (!room) return;
    room.handleDisconnect(socket.id);
    if (room.status === 'lobby' && room.players.length === 0) {
      room.destroy();
      rooms.delete(code);
      broadcastPublicRooms();
    }
  });
});

httpServer.listen(PORT, '0.0.0.0', () => {
  console.log(`🎲 MONOPOLE 3D Server listening on http://0.0.0.0:${PORT}`);
});

process.on('SIGTERM', () => {
  console.log('SIGTERM received, shutting down gracefully...');
  io.close();
  httpServer.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 5000).unref();
});
