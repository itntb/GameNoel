import express from 'express';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { Server } from 'socket.io';
import { SINGLE_ROOM_CODE } from '../shared/constants.js';
import type {
  ChatMessage,
  ClientToServerEvents,
  GameConfig,
  GameMode,
  GiftDrawClaimRequest,
  ServerToClientEvents,
} from '../shared/types.js';
import { GiftDrawService } from './GiftDrawService.js';
import { RoomManager } from './RoomManager.js';

const PORT = Number(process.env.PORT) || 3000;

const app = express();
app.use(express.json({ limit: '1mb' }));

const server = http.createServer(app);
const io = new Server<ClientToServerEvents, ServerToClientEvents>(server, {
  cors: { origin: '*' },
  perMessageDeflate: false,
  httpCompression: false,
  transports: ['websocket', 'polling'],
  pingInterval: 25000,
  pingTimeout: 20000,
});

const roomManager = new RoomManager(io);
const giftDrawService = new GiftDrawService();

// --- Secret Gift Number Draw REST API ---

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, status: 'snowball-plaza-ready' });
});

app.get('/api/gift-draw/status', (_req, res) => {
  res.json(giftDrawService.getPublicStatus());
});

app.post('/api/gift-draw/claim', (req, res) => {
  const body = req.body as GiftDrawClaimRequest;
  const result = giftDrawService.claim({
    mode: body?.mode === 'gift' ? 'gift' : 'wish_only',
    ownGiftNumber: body?.ownGiftNumber,
    playerName: body?.playerName,
  });
  res.status(result.ok ? 200 : 400).json(result);
});

function requireAdminPin(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
): void {
  const pin = String(req.headers['x-admin-pin'] ?? req.body?.pin ?? '');
  if (!giftDrawService.verifyAdminPin(pin)) {
    res.status(401).json({ ok: false, error: 'Sai mã PIN quản trị viên.' });
    return;
  }
  next();
}

app.get('/api/gift-draw/admin/state', requireAdminPin, (req, res) => {
  const reveal = req.query.reveal === 'true';
  res.json(giftDrawService.getAdminState(reveal));
});

app.post('/api/gift-draw/admin/remove', requireAdminPin, (req, res) => {
  const giftNumber = String(req.body?.giftNumber ?? '');
  const result = giftDrawService.removeParticipant(giftNumber);
  res.status(result.ok ? 200 : 400).json(result);
});

app.post('/api/gift-draw/admin/lock', requireAdminPin, (_req, res) => {
  const result = giftDrawService.lockAndShuffle();
  if (result.ok) {
    roomManager.broadcastSystemMessage(
      '🎁✨ Rương Quà Bí Mật ĐÃ MỞ! Mọi người mau chạy về gốc Cây Thông hoặc bấm nút "🎁 Bốc Quà" để mở Hộp Quà Bí Mật & Lời Chúc nhé!',
      '🎁 Rương Quà Bí Mật'
    );
  }
  res.status(result.ok ? 200 : 400).json(result);
});

app.post('/api/gift-draw/admin/reset', requireAdminPin, (req, res) => {
  const clearAll = Boolean(req.body?.clearAll);
  res.json(giftDrawService.resetDraw(clearAll));
});

// --- Admin Game & Audio Control API ---

app.post('/api/admin/mode', requireAdminPin, (req, res) => {
  const mode: GameMode = req.body?.mode === 'arena' ? 'arena' : 'plaza';
  roomManager.engine.setMode(mode);
  io.to(SINGLE_ROOM_CODE).emit('room:state', roomManager.engine.getSnapshot());
  res.json({ ok: true, mode });
});

app.post('/api/admin/bot', requireAdminPin, (req, res) => {
  const action = req.body?.action;
  if (action === 'add') {
    const bot = roomManager.engine.addBot();
    res.json({ ok: Boolean(bot), error: bot ? undefined : 'Đã đạt số lượng Bot tối đa.' });
    return;
  }
  const removed = roomManager.engine.removeBot();
  res.json({ ok: removed, error: removed ? undefined : 'Không có Bot nào trong phòng.' });
});

app.get('/api/admin/config', requireAdminPin, (_req, res) => {
  res.json({ ok: true, config: { ...roomManager.engine.config } });
});

app.post('/api/admin/config', requireAdminPin, (req, res) => {
  const updated = roomManager.engine.updateConfig((req.body ?? {}) as Partial<GameConfig>);
  io.to(SINGLE_ROOM_CODE).emit('room:state', roomManager.engine.getSnapshot());
  res.json({ ok: true, config: updated });
});

app.post('/api/admin/announce', requireAdminPin, (req, res) => {
  const text = String(req.body?.text ?? '').trim().slice(0, 160);
  if (!text) {
    res.status(400).json({ ok: false, error: 'Nội dung thông báo trống.' });
    return;
  }
  roomManager.broadcastSystemMessage(`📢 ${text}`, '👑 Ban Tổ Chức');
  res.json({ ok: true });
});

app.post('/api/admin/reset-real-prizes', requireAdminPin, (_req, res) => {
  roomManager.engine.resetRealPrizes();
  io.to(SINGLE_ROOM_CODE).emit('room:state', roomManager.engine.getSnapshot());
  res.json({ ok: true });
});

app.post('/api/admin/reset-arena-winners', requireAdminPin, (_req, res) => {
  roomManager.engine.resetArenaWinners();
  io.to(SINGLE_ROOM_CODE).emit('room:state', roomManager.engine.getSnapshot());
  res.json({ ok: true });
});

// --- Socket.IO Real-Time Game Events (Single Shared Village) ---

io.on('connection', (socket) => {
  let joined = false;
  let isSpectator = false;
  const engine = roomManager.engine;

  socket.on('admin:spectate', ({ pin }, cb) => {
    if (!giftDrawService.verifyAdminPin(pin)) {
      cb({ ok: false, error: 'Sai mã PIN quản trị viên.' });
      return;
    }
    isSpectator = true;
    roomManager.addSpectator(socket.id);
    socket.join(SINGLE_ROOM_CODE);
    socket.emit('room:state', engine.getSnapshot());
    cb({ ok: true });
  });

  socket.on('room:join', (payload, cb) => {
    try {
      const cleanName = String(payload.name ?? '').trim().slice(0, 18);
      if (!cleanName) {
        cb({ ok: false, error: 'Vui lòng nhập nickname của bạn.' });
        return;
      }

      if (joined) {
        engine.removePlayer(socket.id);
      }

      const player = engine.addPlayer(socket.id, cleanName, payload.skin, false);
      joined = true;
      socket.join(SINGLE_ROOM_CODE);

      roomManager.broadcastSystemMessage(`${player.name} đã bước vào Ngôi Làng Giáng Sinh! 🎄`);
      socket.emit('room:state', engine.getSnapshot());

      cb({
        ok: true,
        roomCode: SINGLE_ROOM_CODE,
        playerId: socket.id,
      });
    } catch {
      cb({ ok: false, error: 'Không thể tham gia phòng chơi.' });
    }
  });

  socket.on('player:input', (input) => {
    if (!joined) return;
    engine.setInput(socket.id, input);
  });

  socket.on('player:throw', ({ angle }) => {
    if (!joined) return;
    engine.throwSnowball(socket.id, angle);
  });

  socket.on('player:interact', () => {
    if (!joined) return;
    engine.interact(socket.id);
  });

  socket.on('player:firework', () => {
    if (!joined) return;
    engine.launchFirework(socket.id);
  });

  socket.on('player:emote', ({ emote }) => {
    if (!joined) return;
    engine.setEmote(socket.id, emote);
  });

  socket.on('player:chat', ({ text }) => {
    if (!joined) return;
    const player = engine.getPlayer(socket.id);
    const clean = engine.setChat(socket.id, text);
    if (player && clean) {
      const msg: ChatMessage = {
        id: `chat_${Date.now()}_${socket.id.slice(0, 4)}`,
        senderId: socket.id,
        senderName: player.name,
        text: clean,
        timestamp: Date.now(),
      };
      io.to(SINGLE_ROOM_CODE).emit('room:chat', msg);
    }
  });

  socket.on('player:quiz_answer', ({ quizToken, answerIndex }, cb) => {
    if (!joined) {
      cb({ ok: false, correct: false, message: 'Chưa tham gia phòng.' });
      return;
    }
    const result = engine.answerQuiz(socket.id, quizToken, answerIndex);
    cb(result);
  });

  socket.on('player:quiz_cancel', () => {
    if (!joined) return;
    engine.cancelQuiz(socket.id);
  });

  socket.on('player:open_gift', (payload, cb) => {
    if (!joined) {
      cb({ ok: false, error: 'Chưa tham gia phòng.' });
      return;
    }
    const result = engine.openGiftChest(
      socket.id,
      Date.now(),
      Math.random(),
      Math.random(),
      payload?.giftBoxId
    );
    if (result.ok) {
      io.to(SINGLE_ROOM_CODE).emit('room:state', engine.getSnapshot());
      const player = engine.getPlayer(socket.id);
      if (player && result.realPrize) {
        roomManager.broadcastSystemMessage(
          `🎉🎁 CHÚC MỪNG ${player.name} vừa trúng QUÀ BÍ MẬT THỰC TẾ #${result.realPrize.prizeIndex}/${result.realPrize.totalPrizes} (Mã: ${result.realPrize.claimCode})! Hãy gặp Ông Già Noel (BTC) bên ngoài để bốc quà nhé! 🎅✨`,
          '🎅 Ông Già Noel BTC'
        );
      } else if (player && result.cosmetic) {
        roomManager.broadcastSystemMessage(
          `🎁 ${player.name} vừa mở Hộp Quà nhận phụ kiện ${result.cosmetic.emoji} ${result.cosmetic.name}!`,
          '🎁 Hộp Quà Noel'
        );
      }
    }
    cb(result);
  });

  socket.on('player:toggle_cosmetic', ({ cosmeticId }) => {
    if (!joined) return;
    engine.toggleCosmetic(socket.id, cosmeticId);
  });

  socket.on('player:unequip_all', () => {
    if (!joined) return;
    engine.unequipAllCosmetics(socket.id);
  });

  socket.on('room:return_to_plaza', () => {
    if (!joined && !isSpectator) return;
    if (engine.mode === 'arena' && engine.matchResult) {
      engine.setMode('plaza');
      io.to(SINGLE_ROOM_CODE).emit('room:state', engine.getSnapshot());
    }
  });

  socket.on('disconnect', () => {
    if (isSpectator) {
      roomManager.removeSpectator(socket.id);
    }
    if (!joined) return;
    const player = engine.getPlayer(socket.id);
    if (player) {
      engine.removePlayer(socket.id);
      roomManager.broadcastSystemMessage(`${player.name} đã rời khỏi ngôi làng.`);
    }
  });
});

// --- Serve Built Static Client in Production ---
const clientDistDir = path.resolve(process.cwd(), 'dist', 'client');
if (fs.existsSync(clientDistDir)) {
  app.use(
    '/assets',
    express.static(path.join(clientDistDir, 'assets'), {
      maxAge: '7d',
      immutable: true,
    })
  );
  app.use(express.static(clientDistDir, { maxAge: 0 }));
  app.get('/admin', (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(clientDistDir, 'admin.html'));
  });
  app.get('*', (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(clientDistDir, 'index.html'));
  });
}

const HOST = '0.0.0.0';
server.listen(PORT, HOST, () => {
  console.log(`🎄 Làng Tuyết Nutribiz server listening on http://${HOST}:${PORT}`);
});

function gracefulShutdown(signal: string): void {
  console.log(`[Server] Received ${signal}, shutting down cleanly...`);
  roomManager.shutdown();
  io.close();
  server.close(() => {
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 3000).unref();
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
