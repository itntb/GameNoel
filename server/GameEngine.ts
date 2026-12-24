import {
  ARENA_DURATION_SECONDS,
  BLUE_SPAWN,
  CAMPFIRE,
  CANDY_CANES,
  CENTER_TREE,
  CHARACTER_SKINS,
  CHRISTMAS_QUIZZES,
  CHRISTMAS_WISHES,
  COSMETIC_ITEMS,
  FIREWORK_COLORS,
  FIREWORK_COOLDOWN_MS,
  FIREWORK_HILL,
  FREEZE_DURATION_MS,
  GIANT_SNOWMEN,
  ICE_POND,
  INVULNERABLE_DURATION_MS,
  MAP_HEIGHT,
  MAP_WIDTH,
  MAP_ZONES,
  MAX_BOTS_PER_ROOM,
  MEGA_SNOWBALL_RADIUS,
  ORNAMENT_KINDS,
  PINE_TREES,
  PLAZA_GIFT_INTERACT_RADIUS,
  PLAZA_GIFT_MAX_COUNT,
  PLAZA_GIFT_SPAWN_INTERVAL_MS,
  PLAZA_GIFT_SPAWN_ZONES_PER_TICK,
  PLAYER_MAX_HP,
  PLAYER_RADIUS,
  PLAYER_SPEED,
  PLAYER_SPEED_BOOST_MULT,
  POWERUP_LABELS,
  POWERUP_TYPES,
  RECT_OBSTACLES,
  RED_SPAWN,
  SHIVER_DURATION_MS,
  SNOWBALL_COOLDOWN_MS,
  SNOWBALL_LIFETIME_MS,
  SNOWBALL_RADIUS,
  SNOWBALL_SPEED,
  TREE_TARGET_ORNAMENTS,
  type NamedZone,
} from '../shared/constants.js';
import type {
  CharacterSkin,
  CosmeticId,
  FireworkEvent,
  GameConfig,
  GameMode,
  GiftBoxState,
  HitEffectEvent,
  MatchResult,
  OpenGiftResult,
  OrnamentKind,
  OrnamentState,
  PlayerInputPayload,
  PlayerState,
  PlazaGiftBox,
  QuizAnswerResult,
  QuizPromptPayload,
  RealPrizeWin,
  RoomSnapshot,
  SnowballState,
  TeamId,
  TreeOrnament,
} from '../shared/types.js';

interface PendingQuiz {
  token: string;
  ornamentId: string;
  ornamentKind: OrnamentKind;
  correctIndex: number;
}

interface SavedPlayerSession {
  inventory: CosmeticId[];
  equipped: PlayerState['equipped'];
  hits: number;
  thaws: number;
  ornamentsHung: number;
  lastGiftOpenAt: number;
  x: number;
  y: number;
  team: TeamId;
  mode: GameMode;
  savedAt: number;
}

interface InternalPlayer extends PlayerState {
  inputDx: number;
  inputDy: number;
  lastThrowAt: number;
  lastFireworkAt: number;
  lastGiftOpenAt: number;
  pendingQuiz: PendingQuiz | null;
  quizCooldownUntil: number;
  botTargetX: number;
  botTargetY: number;
  botNextDecisionAt: number;
}

interface InternalSnowball extends SnowballState {
  createdAt: number;
}

export interface EngineCallbacks {
  onFirework?: (event: FireworkEvent) => void;
  onEffect?: (event: HitEffectEvent) => void;
  onSystemMessage?: (text: string) => void;
  onQuizPrompt?: (playerId: string, prompt: QuizPromptPayload) => void;
}

const BOT_NAMES = [
  'Bot Tuyết Bi',
  'Bot Tuần Lộc',
  'Bot Ông Già',
  'Bot Kẹo Gậy',
  'Bot Bông Tuyết',
  'Bot Chuông Vàng',
  'Bot Quả Châu',
  'Bot Băng Giá',
  'Bot Cacao',
  'Bot Pháo Hoa',
  'Bot Ngôi Sao',
  'Bot Bánh Gừng',
];

const ALL_CIRCLE_OBSTACLES = [
  CENTER_TREE,
  CAMPFIRE,
  ...PINE_TREES,
  ...GIANT_SNOWMEN,
  ...CANDY_CANES,
];

let uidCounter = 1;
function nextId(prefix: string): string {
  uidCounter += 1;
  return `${prefix}_${uidCounter}`;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function distSq(ax: number, ay: number, bx: number, by: number): number {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

function isPointBlocked(x: number, y: number, radius: number): boolean {
  if (x < radius || x > MAP_WIDTH - radius || y < radius || y > MAP_HEIGHT - radius) {
    return true;
  }
  for (const rect of RECT_OBSTACLES) {
    const cx = clamp(x, rect.x, rect.x + rect.w);
    const cy = clamp(y, rect.y, rect.y + rect.h);
    if (distSq(x, y, cx, cy) < radius * radius) return true;
  }
  for (const c of ALL_CIRCLE_OBSTACLES) {
    const minDist = radius + c.r;
    if (distSq(x, y, c.x, c.y) < minDist * minDist) return true;
  }
  return false;
}

export class GameEngine {
  public readonly roomCode: string;
  public mode: GameMode = 'plaza';
  public hostId = '';
  public timeLeft = ARENA_DURATION_SECONDS;
  public redScore = 0;
  public blueScore = 0;
  public treeProgress = 0;
  public treeLevel = 1;
  public treeOrnaments: TreeOrnament[] = [];
  public matchResult: MatchResult | null = null;
  public arenaRound = 0;
  public previousArenaWinners: string[] = [];
  public readonly realPrizesTotal = 0; // 0 = unlimited real-life organizer prizes
  public realPrizeWinners: RealPrizeWin[] = [];
  public config: GameConfig = {
    arenaDurationSeconds: ARENA_DURATION_SECONDS,
    freezeDurationSeconds: Math.round(FREEZE_DURATION_MS / 1000),
    treeTargetOrnaments: TREE_TARGET_ORNAMENTS,
    audioMuted: false,
    audioVolume: 0.8,
  };

  private players = new Map<string, InternalPlayer>();
  private savedSessions = new Map<string, SavedPlayerSession>();
  private snowballs: InternalSnowball[] = [];
  private giftBoxes: GiftBoxState[] = [];
  private plazaGiftBoxes: PlazaGiftBox[] = [];
  private ornaments: OrnamentState[] = [];
  private previousArenaWinnerKeys = new Set<string>();
  private lastGiftSpawnAt = 0;
  private lastPlazaGiftSpawnAt = 0;
  private lastOrnamentSpawnAt = 0;
  private callbacks: EngineCallbacks;

  constructor(roomCode: string, callbacks: EngineCallbacks = {}) {
    this.roomCode = roomCode;
    this.callbacks = callbacks;
    this.spawnInitialOrnaments();
    const now = Date.now();
    this.spawnPlazaGiftBoxesInRandomZones(now);
    this.lastPlazaGiftSpawnAt = now;
  }

  public getPlayerCount(includeBots = false): number {
    let count = 0;
    for (const p of this.players.values()) {
      if (includeBots || !p.isBot) count++;
    }
    return count;
  }

  public getPlayer(id: string): PlayerState | undefined {
    return this.players.get(id);
  }

  public addPlayer(
    id: string,
    name: string,
    skin: CharacterSkin,
    isBot = false
  ): PlayerState {
    const cleanName = name.trim().slice(0, 18) || 'Khách Noel';
    const sessionKey = cleanName.toLowerCase();
    const saved = !isBot ? this.savedSessions.get(sessionKey) : undefined;
    const isFreshSession = Boolean(saved && Date.now() - saved.savedAt < 5 * 60 * 1000);
    if (saved) this.savedSessions.delete(sessionKey);

    const team: TeamId =
      this.mode === 'arena'
        ? isFreshSession && saved && saved.mode === 'arena' && saved.team !== 'none'
          ? saved.team
          : this.pickBalancedTeam()
        : 'none';
    const spawn =
      isFreshSession && saved && saved.mode === this.mode
        ? { x: saved.x, y: saved.y }
        : this.getSpawnPoint(team);

    const player: InternalPlayer = {
      id,
      name: cleanName,
      skin,
      team,
      isBot,
      inventory: isFreshSession && saved ? [...saved.inventory] : [],
      equipped: isFreshSession && saved ? { ...saved.equipped } : {},
      x: spawn.x,
      y: spawn.y,
      vx: 0,
      vy: 0,
      angle: 0,
      hp: PLAYER_MAX_HP,
      maxHp: PLAYER_MAX_HP,
      frozenUntil: 0,
      invulnerableUntil: 0,
      shiverUntil: 0,
      hasShield: false,
      speedBoostUntil: 0,
      tripleUntil: 0,
      megaAmmo: 0,
      carryingOrnament: null,
      hits: isFreshSession && saved ? saved.hits : 0,
      thaws: isFreshSession && saved ? saved.thaws : 0,
      ornamentsHung: isFreshSession && saved ? saved.ornamentsHung : 0,
      chatText: '',
      chatUntil: 0,
      emote: '',
      emoteUntil: 0,
      inputDx: 0,
      inputDy: 0,
      lastThrowAt: 0,
      lastFireworkAt: 0,
      lastGiftOpenAt: isFreshSession && saved ? saved.lastGiftOpenAt : 0,
      pendingQuiz: null,
      quizCooldownUntil: 0,
      botTargetX: spawn.x,
      botTargetY: spawn.y,
      botNextDecisionAt: 0,
    };

    this.players.set(id, player);
    if (!isBot && !this.hostId) {
      this.hostId = id;
    }
    return player;
  }

  public removePlayer(id: string): void {
    const existing = this.players.get(id);
    if (existing && !existing.isBot) {
      const now = Date.now();
      this.savedSessions.set(existing.name.toLowerCase(), {
        inventory: [...existing.inventory],
        equipped: { ...existing.equipped },
        hits: existing.hits,
        thaws: existing.thaws,
        ornamentsHung: existing.ornamentsHung,
        lastGiftOpenAt: existing.lastGiftOpenAt,
        x: existing.x,
        y: existing.y,
        team: existing.team,
        mode: this.mode,
        savedAt: now,
      });
      if (this.savedSessions.size > 60) {
        for (const [k, v] of this.savedSessions) {
          if (now - v.savedAt > 5 * 60 * 1000) this.savedSessions.delete(k);
        }
      }
    }
    this.players.delete(id);
    if (this.hostId === id) {
      this.hostId = '';
      for (const p of this.players.values()) {
        if (!p.isBot) {
          this.hostId = p.id;
          this.callbacks.onSystemMessage?.(`👑 ${p.name} trở thành chủ phòng mới!`);
          break;
        }
      }
    }
  }

  public addBot(): PlayerState | null {
    let botCount = 0;
    for (const p of this.players.values()) {
      if (p.isBot) botCount++;
    }
    if (botCount >= MAX_BOTS_PER_ROOM) return null;

    const botId = nextId('bot');
    const name = BOT_NAMES[botCount % BOT_NAMES.length];
    const skin = CHARACTER_SKINS[botCount % CHARACTER_SKINS.length].id;
    const bot = this.addPlayer(botId, name, skin, true);
    this.callbacks.onSystemMessage?.(`🤖 ${name} đã tham gia ngôi làng tuyết!`);
    return bot;
  }

  public removeBot(): boolean {
    const bots = Array.from(this.players.values()).filter((p) => p.isBot);
    if (bots.length === 0) return false;
    const last = bots[bots.length - 1];
    this.players.delete(last.id);
    this.callbacks.onSystemMessage?.(`🤖 ${last.name} đã rời khỏi phòng.`);
    return true;
  }

  public setInput(playerId: string, input: PlayerInputPayload): void {
    const p = this.players.get(playerId);
    if (!p || p.isBot) return;
    p.inputDx = clamp(Number(input.dx) || 0, -1, 1);
    p.inputDy = clamp(Number(input.dy) || 0, -1, 1);
    if (Number.isFinite(input.angle)) {
      p.angle = input.angle;
    }
  }

  public setChat(playerId: string, text: string, now = Date.now()): string | null {
    const p = this.players.get(playerId);
    if (!p) return null;
    const clean = text.trim().slice(0, 120);
    if (!clean) return null;
    p.chatText = clean;
    p.chatUntil = now + 4500;
    return clean;
  }

  public setEmote(playerId: string, emote: string, now = Date.now()): void {
    const p = this.players.get(playerId);
    if (!p) return;
    p.emote = emote.slice(0, 4);
    p.emoteUntil = now + 2600;
  }

  public launchFirework(playerId: string, now = Date.now()): boolean {
    const p = this.players.get(playerId);
    if (!p) return false;
    const onHill =
      distSq(p.x, p.y, FIREWORK_HILL.x, FIREWORK_HILL.y) <=
      FIREWORK_HILL.r * FIREWORK_HILL.r;
    const cd = onHill ? 1400 : FIREWORK_COOLDOWN_MS;
    if (now - p.lastFireworkAt < cd) return false;
    p.lastFireworkAt = now;

    const bursts = onHill ? 2 : 1;
    for (let i = 0; i < bursts; i++) {
      const color = FIREWORK_COLORS[Math.floor(Math.random() * FIREWORK_COLORS.length)];
      this.callbacks.onFirework?.({
        id: nextId('fw'),
        x: p.x + (Math.random() - 0.5) * 120,
        y: p.y - 40 - Math.random() * 70,
        color,
        launchedBy: p.name,
      });
    }
    return true;
  }

  public throwSnowball(playerId: string, angle: number, now = Date.now()): boolean {
    const p = this.players.get(playerId);
    if (!p) return false;
    if (this.mode === 'arena' && this.matchResult) return false;
    if (p.frozenUntil > now || p.pendingQuiz) return false;
    if (now - p.lastThrowAt < SNOWBALL_COOLDOWN_MS) return false;

    p.lastThrowAt = now;
    p.angle = angle;

    const isFriendly = this.mode === 'plaza';
    const isMega = !isFriendly && p.megaAmmo > 0;
    if (isMega) p.megaAmmo -= 1;

    const isTriple = !isFriendly && p.tripleUntil > now;
    const angles = isTriple ? [angle - 0.22, angle, angle + 0.22] : [angle];

    for (const a of angles) {
      if (this.snowballs.length >= 160) {
        this.snowballs.shift();
      }
      const cos = Math.cos(a);
      const sin = Math.sin(a);
      this.snowballs.push({
        id: nextId('sb'),
        ownerId: p.id,
        team: p.team,
        x: p.x + cos * (PLAYER_RADIUS + 10),
        y: p.y + sin * (PLAYER_RADIUS + 10),
        vx: cos * SNOWBALL_SPEED,
        vy: sin * SNOWBALL_SPEED,
        radius: isMega ? MEGA_SNOWBALL_RADIUS : SNOWBALL_RADIUS,
        damage: isMega ? 2 : 1,
        isMega,
        friendly: isFriendly,
        createdAt: now,
      });
    }
    return true;
  }

  public interact(playerId: string, now = Date.now()): boolean {
    const p = this.players.get(playerId);
    if (!p || this.mode !== 'plaza') return false;

    // 1. Hang ornament on the central Christmas tree if carrying one and near tree
    if (p.carryingOrnament) {
      const d = Math.hypot(p.x - CENTER_TREE.x, p.y - CENTER_TREE.y);
      if (d <= CENTER_TREE.r + 80) {
        this.hangOrnament(p, now);
        return true;
      }
    }

    // 2. Otherwise trigger quiz for a nearby ornament
    if (!p.carryingOrnament && !p.pendingQuiz) {
      for (const o of this.ornaments) {
        if (Math.hypot(p.x - o.x, p.y - o.y) <= PLAYER_RADIUS + 46) {
          this.triggerOrnamentQuiz(p, o);
          return true;
        }
      }
    }
    return false;
  }

  public answerQuiz(
    playerId: string,
    quizToken: string,
    answerIndex: number,
    now = Date.now()
  ): QuizAnswerResult {
    const p = this.players.get(playerId);
    if (!p || !p.pendingQuiz || p.pendingQuiz.token !== quizToken) {
      return { ok: false, correct: false, message: 'Câu hỏi đã hết hạn.' };
    }

    const quiz = p.pendingQuiz;
    p.pendingQuiz = null;

    if (answerIndex === quiz.correctIndex) {
      p.carryingOrnament = quiz.ornamentKind;
      const idx = this.ornaments.findIndex((o) => o.id === quiz.ornamentId);
      if (idx !== -1) {
        this.ornaments.splice(idx, 1);
      }
      this.callbacks.onEffect?.({
        x: p.x,
        y: p.y - 16,
        kind: 'ornament',
        label: '🎉 Chính xác! Mang ra Cây Thông!',
      });
      return {
        ok: true,
        correct: true,
        message: '🎉 Chính xác! Bạn đã nhặt được đồ trang trí — Mang về Cây Thông Khổng Lồ nhé!',
      };
    }

    p.quizCooldownUntil = now + 2600;
    return {
      ok: true,
      correct: false,
      message: '😅 Chưa đúng rồi! Di chuyển nhẹ rồi thử lại câu hỏi khác nhé!',
    };
  }

  public resetRealPrizes(): void {
    this.realPrizeWinners = [];
  }

  public resetArenaWinners(): void {
    this.previousArenaWinnerKeys.clear();
    this.previousArenaWinners = [];
    this.arenaRound = 0;
  }

  public getRealPrizeDropRate(): number {
    // Tree Lv.1 = 10%, Lv.2 = 20%, Lv.3 = 30%, ... (+10% per level, capped at 100%)
    return Math.min(1, Math.max(1, this.treeLevel) * 0.1);
  }

  public openGiftChest(
    playerId: string,
    now = Date.now(),
    realPrizeRoll = Math.random(),
    cosmeticRoll = Math.random(),
    giftBoxId?: string
  ): OpenGiftResult {
    const p = this.players.get(playerId);
    if (!p) {
      return { ok: false, error: 'Không tìm thấy người chơi.' };
    }
    if (this.mode !== 'plaza') {
      return { ok: false, error: 'Chỉ mở Hộp Quà khi đang ở Quảng Trường Noel!' };
    }

    const maxReach = PLAZA_GIFT_INTERACT_RADIUS + 40;
    let targetIdx = -1;
    if (giftBoxId) {
      targetIdx = this.plazaGiftBoxes.findIndex((b) => b.id === giftBoxId);
      if (targetIdx === -1) {
        return {
          ok: false,
          error: '🎁 Hộp quà này vừa được người khác mở rồi! Hãy tìm hộp quà mới nhé!',
        };
      }
      const box = this.plazaGiftBoxes[targetIdx];
      if (Math.hypot(p.x - box.x, p.y - box.y) > maxReach) {
        return { ok: false, error: '🎁 Hãy lại gần hộp quà hơn để mở nhé!' };
      }
    } else {
      let bestDist = maxReach;
      for (let i = 0; i < this.plazaGiftBoxes.length; i++) {
        const b = this.plazaGiftBoxes[i];
        const d = Math.hypot(p.x - b.x, p.y - b.y);
        if (d <= bestDist) {
          bestDist = d;
          targetIdx = i;
        }
      }
      if (targetIdx === -1) {
        return {
          ok: false,
          error: '🎁 Hãy chạy đến gần một Hộp Quà đang rơi trên bản đồ để mở nhé!',
        };
      }
    }

    const cdMs = 30000;
    if (p.lastGiftOpenAt > 0 && now - p.lastGiftOpenAt < cdMs) {
      const wait = Math.ceil((cdMs - (now - p.lastGiftOpenAt)) / 1000);
      return { ok: false, error: `⏳ Chờ ${wait} giây nữa để mở hộp quà tiếp nhé!` };
    }

    // Remove the opened gift box from the map
    this.plazaGiftBoxes.splice(targetIdx, 1);

    p.lastGiftOpenAt = now;
    const wish = CHRISTMAS_WISHES[Math.floor(Math.random() * CHRISTMAS_WISHES.length)];

    // Unlimited real-life organizer mystery prizes; drop rate scales by treeLevel (Lv.1 = 10%, +20%/level)
    const alreadyWonReal = this.realPrizeWinners.some(
      (w) => w.winnerName.toLowerCase() === p.name.toLowerCase()
    );
    const dropRate = this.getRealPrizeDropRate();
    if (!alreadyWonReal && realPrizeRoll < dropRate) {
      const prizeIndex = this.realPrizeWinners.length + 1;
      const randTag = Math.random().toString(36).slice(2, 6).toUpperCase();
      const claimCode = `NOEL-${String(prizeIndex).padStart(2, '0')}-${randTag}`;
      const realPrize: RealPrizeWin = {
        prizeIndex,
        totalPrizes: 0,
        winnerName: p.name,
        claimCode,
        wonAt: new Date(now).toLocaleTimeString('vi-VN', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
      };
      this.realPrizeWinners.push(realPrize);

      // Celebratory fireworks around the lucky winner!
      for (let i = 0; i < 3; i++) {
        this.callbacks.onFirework?.({
          id: nextId('fw'),
          x: p.x + (Math.random() - 0.5) * 160,
          y: p.y - 40 + (Math.random() - 0.5) * 100,
          color: FIREWORK_COLORS[i % FIREWORK_COLORS.length],
          launchedBy: `🎉 ${p.name} TRÚNG QUÀ BTC!`,
        });
      }
      this.callbacks.onEffect?.({
        x: p.x,
        y: p.y - 26,
        kind: 'secret_draw',
        label: `🎉 ${p.name} TRÚNG QUÀ BÍ MẬT #${prizeIndex}!`,
      });

      return { ok: true, wish, realPrize };
    }

    // Otherwise: 50% chance to drop a random character cosmetic; 50% wish only
    if (cosmeticRoll >= 0.5) {
      this.callbacks.onEffect?.({
        x: p.x,
        y: p.y - 22,
        kind: 'secret_draw',
        label: `💌 ${p.name} nhận Lời Chúc Noel!`,
      });
      return { ok: true, wish };
    }

    const cosmetic = COSMETIC_ITEMS[Math.floor(Math.random() * COSMETIC_ITEMS.length)];
    const isDuplicate = p.inventory.includes(cosmetic.id);
    if (!isDuplicate) {
      p.inventory.push(cosmetic.id);
    }

    this.callbacks.onEffect?.({
      x: p.x,
      y: p.y - 22,
      kind: 'secret_draw',
      label: `🎁 ${p.name} mở ra ${cosmetic.emoji} ${cosmetic.name}!`,
    });

    return {
      ok: true,
      wish,
      cosmetic,
      isDuplicate,
    };
  }

  public toggleCosmetic(playerId: string, cosmeticId: CosmeticId): boolean {
    const p = this.players.get(playerId);
    if (!p || !p.inventory.includes(cosmeticId)) return false;
    const def = COSMETIC_ITEMS.find((c) => c.id === cosmeticId);
    if (!def) return false;

    if (p.equipped[def.slot] === cosmeticId) {
      delete p.equipped[def.slot];
    } else {
      p.equipped[def.slot] = cosmeticId;
    }
    return true;
  }

  public unequipAllCosmetics(playerId: string): void {
    const p = this.players.get(playerId);
    if (!p) return;
    p.equipped = {};
  }

  public cancelQuiz(playerId: string, now = Date.now()): void {
    const p = this.players.get(playerId);
    if (!p) return;
    p.pendingQuiz = null;
    p.quizCooldownUntil = now + 2600;
  }

  public updateConfig(partial: Partial<GameConfig>): GameConfig {
    if (typeof partial.arenaDurationSeconds === 'number' && Number.isFinite(partial.arenaDurationSeconds)) {
      this.config.arenaDurationSeconds = clamp(Math.round(partial.arenaDurationSeconds), 30, 600);
    }
    if (typeof partial.freezeDurationSeconds === 'number' && Number.isFinite(partial.freezeDurationSeconds)) {
      this.config.freezeDurationSeconds = clamp(Math.round(partial.freezeDurationSeconds), 3, 60);
    }
    if (typeof partial.treeTargetOrnaments === 'number' && Number.isFinite(partial.treeTargetOrnaments)) {
      this.config.treeTargetOrnaments = clamp(Math.round(partial.treeTargetOrnaments), 5, 100);
    }
    if (typeof partial.audioMuted === 'boolean') {
      this.config.audioMuted = partial.audioMuted;
    }
    if (typeof partial.audioVolume === 'number' && Number.isFinite(partial.audioVolume)) {
      this.config.audioVolume = clamp(partial.audioVolume, 0, 1);
    }
    return { ...this.config };
  }

  public setMode(mode: GameMode, now = Date.now()): void {
    this.mode = mode;
    this.snowballs = [];
    this.giftBoxes = [];
    this.matchResult = null;
    this.redScore = 0;
    this.blueScore = 0;
    this.timeLeft = this.config.arenaDurationSeconds;

    const allPlayers = Array.from(this.players.values());
    if (mode === 'arena') {
      this.arenaRound += 1;
      this.plazaGiftBoxes = [];
      const shuffled = [...allPlayers].sort(() => Math.random() - 0.5);
      shuffled.forEach((p, idx) => {
        p.team = idx % 2 === 0 ? 'red' : 'blue';
        this.resetPlayerForMode(p, now);
      });
      this.lastGiftSpawnAt = now;
      this.callbacks.onSystemMessage?.(
        `❄️ Đại Chiến Ném Tuyết Lượt ${this.arenaRound} bắt đầu! Đội Đỏ vs Đội Xanh — Top 5 điểm cao nhất (chưa thắng lượt trước) sẽ chiến thắng!`
      );
    } else {
      for (const p of allPlayers) {
        p.team = 'none';
        this.resetPlayerForMode(p, now);
      }
      this.spawnInitialOrnaments();
      this.plazaGiftBoxes = [];
      this.spawnPlazaGiftBoxesInRandomZones(now);
      this.lastPlazaGiftSpawnAt = now;
      this.callbacks.onSystemMessage?.(
        '🎄 Đã trở lại Quảng Trường Noel! Hộp quà sẽ rơi ngẫu nhiên mỗi 5 giây ở 2 khu vực bất kỳ — mau đi săn quà & trang trí Cây Thông nhé!'
      );
    }
  }

  public step(dtSeconds: number, now = Date.now()): void {
    const dt = clamp(dtSeconds, 0.001, 0.1);

    if (this.mode === 'arena' && !this.matchResult) {
      this.timeLeft = Math.max(0, this.timeLeft - dt);
      if (this.timeLeft <= 0) {
        this.finishArenaMatch();
      }
    }

    // Spawn collectibles scaled for 50-player map
    if (this.mode === 'plaza') {
      if (this.ornaments.length < 16 && now - this.lastOrnamentSpawnAt > 2500) {
        this.spawnOrnament();
        this.lastOrnamentSpawnAt = now;
      }
      if (now - this.lastPlazaGiftSpawnAt >= PLAZA_GIFT_SPAWN_INTERVAL_MS) {
        this.spawnPlazaGiftBoxesInRandomZones(now);
        this.lastPlazaGiftSpawnAt = now;
      }
    } else if (this.mode === 'arena' && !this.matchResult) {
      if (this.giftBoxes.length < 10 && now - this.lastGiftSpawnAt > 3500) {
        this.spawnGiftBox();
        this.lastGiftSpawnAt = now;
      }
    }

    for (const p of this.players.values()) {
      if (p.isBot) {
        this.updateBot(p, now);
      }
    }

    for (const p of this.players.values()) {
      if (p.chatUntil > 0 && now > p.chatUntil) {
        p.chatText = '';
        p.chatUntil = 0;
      }
      if (p.emoteUntil > 0 && now > p.emoteUntil) {
        p.emote = '';
        p.emoteUntil = 0;
      }

      if (p.frozenUntil > 0 && now >= p.frozenUntil) {
        p.frozenUntil = 0;
        p.hp = p.maxHp;
        p.invulnerableUntil = now + INVULNERABLE_DURATION_MS;
        const spawn = this.getSpawnPoint(p.team);
        p.x = spawn.x;
        p.y = spawn.y;
        p.vx = 0;
        p.vy = 0;
      }

      if (
        p.frozenUntil > now ||
        p.pendingQuiz ||
        (this.mode === 'arena' && this.matchResult)
      ) {
        p.vx *= 0.8;
        p.vy *= 0.8;
        continue;
      }

      let dx = p.inputDx;
      let dy = p.inputDy;
      const len = Math.hypot(dx, dy);
      if (len > 1) {
        dx /= len;
        dy /= len;
      }

      const speed =
        PLAYER_SPEED * (p.speedBoostUntil > now ? PLAYER_SPEED_BOOST_MULT : 1);
      const targetVx = dx * speed;
      const targetVy = dy * speed;

      const onIce =
        distSq(p.x, p.y, ICE_POND.x, ICE_POND.y) <= ICE_POND.r * ICE_POND.r;

      if (onIce) {
        const blend = clamp(dt * 2.4, 0, 1);
        p.vx += (targetVx - p.vx) * blend;
        p.vy += (targetVy - p.vy) * blend;
      } else {
        p.vx = targetVx;
        p.vy = targetVy;
      }

      p.x += p.vx * dt;
      p.y += p.vy * dt;
      this.resolvePlayerCollisions(p);

      // Plaza: touching an ornament triggers Christmas Quiz (humans) or direct pickup (bots)
      if (this.mode === 'plaza') {
        if (!p.carryingOrnament && !p.pendingQuiz && now >= p.quizCooldownUntil) {
          for (let i = 0; i < this.ornaments.length; i++) {
            const o = this.ornaments[i];
            if (distSq(p.x, p.y, o.x, o.y) <= (PLAYER_RADIUS + 18) ** 2) {
              if (p.isBot) {
                p.carryingOrnament = o.kind;
                this.ornaments.splice(i, 1);
              } else {
                this.triggerOrnamentQuiz(p, o);
              }
              break;
            }
          }
        } else if (
          p.carryingOrnament &&
          distSq(p.x, p.y, CENTER_TREE.x, CENTER_TREE.y) <=
            (CENTER_TREE.r + PLAYER_RADIUS + 20) ** 2
        ) {
          this.hangOrnament(p, now);
        }
      }

      // Arena power-up pickups & teammate thawing
      if (this.mode === 'arena' && !this.matchResult) {
        for (let i = this.giftBoxes.length - 1; i >= 0; i--) {
          const g = this.giftBoxes[i];
          if (distSq(p.x, p.y, g.x, g.y) <= (PLAYER_RADIUS + 20) ** 2) {
            this.applyPowerUp(p, g, now);
            this.giftBoxes.splice(i, 1);
          }
        }

        for (const other of this.players.values()) {
          if (
            other.id !== p.id &&
            other.team === p.team &&
            other.frozenUntil > now &&
            distSq(p.x, p.y, other.x, other.y) <= (PLAYER_RADIUS * 2.3) ** 2
          ) {
            other.frozenUntil = 0;
            other.hp = Math.min(other.maxHp, 2);
            other.invulnerableUntil = now + 1500;
            p.thaws += 1;
            this.addTeamScore(p.team, 1);
            this.callbacks.onEffect?.({
              x: other.x,
              y: other.y,
              kind: 'thaw',
              label: `🔥 ${p.name} đã rã đông ${other.name}!`,
            });
          }
        }
      }
    }

    // Update snowballs
    for (let i = this.snowballs.length - 1; i >= 0; i--) {
      const sb = this.snowballs[i];
      sb.x += sb.vx * dt;
      sb.y += sb.vy * dt;

      if (
        now - sb.createdAt > SNOWBALL_LIFETIME_MS ||
        isPointBlocked(sb.x, sb.y, sb.radius)
      ) {
        this.callbacks.onEffect?.({ x: sb.x, y: sb.y, kind: 'splat' });
        this.snowballs.splice(i, 1);
        continue;
      }

      let hit = false;
      for (const target of this.players.values()) {
        if (target.id === sb.ownerId) continue;
        if (!sb.friendly && target.team === sb.team && sb.team !== 'none') continue;
        if (!sb.friendly && (target.frozenUntil > now || target.invulnerableUntil > now)) {
          continue;
        }

        const hitDist = PLAYER_RADIUS + sb.radius;
        if (distSq(sb.x, sb.y, target.x, target.y) <= hitDist * hitDist) {
          this.handleSnowballHit(sb, target, now);
          hit = true;
          break;
        }
      }

      if (hit) {
        this.snowballs.splice(i, 1);
      }
    }
  }

  public getSnapshot(now = Date.now()): RoomSnapshot {
    const players: PlayerState[] = Array.from(this.players.values()).map((p) => ({
      id: p.id,
      name: p.name,
      skin: p.skin,
      team: p.team,
      isBot: p.isBot,
      inventory: [...p.inventory],
      equipped: { ...p.equipped },
      x: Math.round(p.x * 10) / 10,
      y: Math.round(p.y * 10) / 10,
      vx: Math.round(p.vx),
      vy: Math.round(p.vy),
      angle: Math.round(p.angle * 100) / 100,
      hp: p.hp,
      maxHp: p.maxHp,
      frozenUntil: p.frozenUntil,
      invulnerableUntil: p.invulnerableUntil,
      shiverUntil: p.shiverUntil,
      hasShield: p.hasShield,
      speedBoostUntil: p.speedBoostUntil,
      tripleUntil: p.tripleUntil,
      megaAmmo: p.megaAmmo,
      carryingOrnament: p.carryingOrnament,
      hits: p.hits,
      thaws: p.thaws,
      ornamentsHung: p.ornamentsHung,
      chatText: p.chatText,
      chatUntil: p.chatUntil,
      emote: p.emote,
      emoteUntil: p.emoteUntil,
    }));

    const snowballs: SnowballState[] = this.snowballs.map((s) => ({
      id: s.id,
      ownerId: s.ownerId,
      team: s.team,
      x: Math.round(s.x * 10) / 10,
      y: Math.round(s.y * 10) / 10,
      vx: Math.round(s.vx),
      vy: Math.round(s.vy),
      radius: s.radius,
      damage: s.damage,
      isMega: s.isMega,
      friendly: s.friendly,
    }));

    return {
      roomCode: this.roomCode,
      mode: this.mode,
      hostId: this.hostId,
      timeLeft: Math.ceil(this.timeLeft),
      redScore: this.redScore,
      blueScore: this.blueScore,
      treeProgress: this.treeProgress,
      treeTarget: this.config.treeTargetOrnaments,
      treeLevel: this.treeLevel,
      treeOrnaments: this.treeOrnaments,
      players,
      snowballs,
      giftBoxes: this.giftBoxes,
      plazaGiftBoxes: this.plazaGiftBoxes,
      ornaments: this.ornaments,
      matchResult: this.matchResult,
      arenaRound: this.arenaRound,
      previousArenaWinners: [...this.previousArenaWinners],
      config: { ...this.config },
      realPrizesTotal: this.realPrizesTotal,
      realPrizeWinners: this.realPrizeWinners,
      serverTime: now,
    };
  }

  private triggerOrnamentQuiz(p: InternalPlayer, o: OrnamentState): void {
    const q = CHRISTMAS_QUIZZES[Math.floor(Math.random() * CHRISTMAS_QUIZZES.length)];
    const token = nextId('quiz');
    p.pendingQuiz = {
      token,
      ornamentId: o.id,
      ornamentKind: o.kind,
      correctIndex: q.correctIndex,
    };
    p.vx = 0;
    p.vy = 0;
    this.callbacks.onQuizPrompt?.(p.id, {
      quizToken: token,
      ornamentKind: o.kind,
      question: q.question,
      options: q.options,
    });
  }

  private handleSnowballHit(
    sb: InternalSnowball,
    target: InternalPlayer,
    now: number
  ): void {
    if (sb.friendly) {
      target.shiverUntil = now + SHIVER_DURATION_MS;
      this.callbacks.onEffect?.({ x: target.x, y: target.y, kind: 'splat' });
      return;
    }

    if (target.hasShield) {
      target.hasShield = false;
      this.callbacks.onEffect?.({
        x: target.x,
        y: target.y,
        kind: 'shield',
        label: '🛡️ Khiên Băng đã chặn!',
      });
      return;
    }

    target.hp = Math.max(0, target.hp - sb.damage);
    if (sb.isMega) {
      const len = Math.hypot(sb.vx, sb.vy) || 1;
      target.x += (sb.vx / len) * 26;
      target.y += (sb.vy / len) * 26;
      this.resolvePlayerCollisions(target);
    }

    const attacker = this.players.get(sb.ownerId);
    if (attacker) {
      attacker.hits += 1;
      this.addTeamScore(attacker.team, 1);
    }

    if (target.hp <= 0) {
      target.frozenUntil = now + this.config.freezeDurationSeconds * 1000;
      if (attacker) {
        this.addTeamScore(attacker.team, 2);
      }
      this.callbacks.onEffect?.({
        x: target.x,
        y: target.y,
        kind: 'freeze',
        label: `⛄ ${target.name} đã bị đóng băng!`,
      });
    } else {
      this.callbacks.onEffect?.({ x: target.x, y: target.y, kind: 'splat' });
    }
  }

  private applyPowerUp(p: InternalPlayer, g: GiftBoxState, now: number): void {
    switch (g.type) {
      case 'mega':
        p.megaAmmo = Math.min(5, p.megaAmmo + 3);
        break;
      case 'shield':
        p.hasShield = true;
        break;
      case 'speed':
        p.speedBoostUntil = now + 6000;
        break;
      case 'triple':
        p.tripleUntil = now + 8000;
        break;
    }
    this.callbacks.onEffect?.({
      x: g.x,
      y: g.y,
      kind: 'gift',
      label: POWERUP_LABELS[g.type],
    });
  }

  private hangOrnament(p: InternalPlayer, now: number): void {
    if (!p.carryingOrnament) return;
    const kind = p.carryingOrnament;
    p.carryingOrnament = null;
    p.ornamentsHung += 1;
    this.treeProgress += 1;

    const angle = Math.random() * Math.PI * 2;
    const dist = 16 + Math.random() * 44;
    this.treeOrnaments.push({
      id: nextId('to'),
      kind,
      offsetX: Math.round(Math.cos(angle) * dist),
      offsetY: Math.round(Math.sin(angle) * dist * 0.85 - 6),
      hungBy: p.name,
    });
    if (this.treeOrnaments.length > 48) {
      this.treeOrnaments.shift();
    }

    this.callbacks.onEffect?.({
      x: CENTER_TREE.x,
      y: CENTER_TREE.y - 30,
      kind: 'ornament',
      label: `✨ ${p.name} đã trang trí Cây Thông!`,
    });

    if (this.treeProgress >= this.config.treeTargetOrnaments) {
      this.treeLevel += 1;
      this.treeProgress = 0;
      const nextRatePct = Math.round(this.getRealPrizeDropRate() * 100);
      this.callbacks.onSystemMessage?.(
        `🎄✨ Cây Thông Khổng Lồ đã lên Cấp ${this.treeLevel}! Tỷ lệ rớt Quà Bí Mật BTC tăng lên ${nextRatePct}%! Pháo hoa rực sáng khắp ngôi làng!`
      );
      for (let i = 0; i < 6; i++) {
        this.callbacks.onFirework?.({
          id: nextId('fw'),
          x: CENTER_TREE.x + (Math.random() - 0.5) * 420,
          y: CENTER_TREE.y + (Math.random() - 0.5) * 300,
          color: FIREWORK_COLORS[i % FIREWORK_COLORS.length],
          launchedBy: `Cây Thông Lv.${this.treeLevel}`,
        });
      }
      this.lastOrnamentSpawnAt = now;
    }
  }

  private finishArenaMatch(): void {
    const winner: 'red' | 'blue' | 'draw' =
      this.redScore > this.blueScore
        ? 'red'
        : this.blueScore > this.redScore
        ? 'blue'
        : 'draw';

    const list = Array.from(this.players.values());
    const standings = list
      .map((p) => {
        const key = p.name.trim().toLowerCase();
        return {
          id: p.id,
          name: p.name,
          skin: p.skin,
          team: p.team,
          hits: p.hits,
          thaws: p.thaws,
          ornamentsHung: p.ornamentsHung,
          score: p.hits * 10 + p.thaws * 15,
          isBot: p.isBot,
          alreadyWonPreviously: !p.isBot && this.previousArenaWinnerKeys.has(key),
        };
      })
      .sort((a, b) => b.score - a.score || b.hits - a.hits || b.thaws - a.thaws);

    // Top 5 prize winners prioritize real human players and exclude anyone who already won Top 5 in previous rounds
    const humanStandings = standings.filter((s) => !s.isBot);
    const eligiblePool =
      humanStandings.length > 0
        ? humanStandings.filter((s) => !s.alreadyWonPreviously)
        : standings.filter((s) => !this.previousArenaWinnerKeys.has(s.name.trim().toLowerCase()));
    const top5 = eligiblePool.slice(0, 5);

    // Record this round's Top 5 winners so they are excluded from Top 5 in subsequent rounds
    for (const w of top5) {
      const key = w.name.trim().toLowerCase();
      if (!this.previousArenaWinnerKeys.has(key)) {
        this.previousArenaWinnerKeys.add(key);
        this.previousArenaWinners.push(w.name);
      }
    }

    let mvpHits: { name: string; count: number } | null = null;
    let mvpThaws: { name: string; count: number } | null = null;

    for (const s of standings) {
      if (s.hits > 0 && (!mvpHits || s.hits > mvpHits.count)) {
        mvpHits = { name: s.name, count: s.hits };
      }
      if (s.thaws > 0 && (!mvpThaws || s.thaws > mvpThaws.count)) {
        mvpThaws = { name: s.name, count: s.thaws };
      }
    }

    this.matchResult = {
      winner,
      redScore: this.redScore,
      blueScore: this.blueScore,
      mvpHits,
      mvpThaws,
      top5,
      standings,
      roundNumber: this.arenaRound || 1,
    };

    const winLabel =
      winner === 'red'
        ? '🔴 Đội Đỏ (Santa Squad) chiến thắng!'
        : winner === 'blue'
        ? '🔵 Đội Xanh (Frost Elves) chiến thắng!'
        : '🤝 Hai đội hòa nhau kịch tính!';
    this.callbacks.onSystemMessage?.(`🏆 Hết giờ! ${winLabel}`);
  }

  private updateBot(bot: InternalPlayer, now: number): void {
    if (bot.frozenUntil > now || (this.mode === 'arena' && this.matchResult)) {
      bot.inputDx = 0;
      bot.inputDy = 0;
      return;
    }

    if (this.mode === 'plaza') {
      if (bot.carryingOrnament) {
        bot.botTargetX = CENTER_TREE.x;
        bot.botTargetY = CENTER_TREE.y + CENTER_TREE.r + 16;
      } else if (now >= bot.botNextDecisionAt) {
        bot.botNextDecisionAt = now + 2200 + Math.random() * 2800;
        if (this.ornaments.length > 0 && Math.random() < 0.65) {
          const o = this.ornaments[Math.floor(Math.random() * this.ornaments.length)];
          bot.botTargetX = o.x;
          bot.botTargetY = o.y;
        } else {
          const pt = this.randomOpenPoint();
          bot.botTargetX = pt.x;
          bot.botTargetY = pt.y;
        }
      }
      this.steerBotToward(bot, bot.botTargetX, bot.botTargetY);
      return;
    }

    let frozenMate: InternalPlayer | null = null;
    let bestMateDist = 520 * 520;
    let nearestEnemy: InternalPlayer | null = null;
    let bestEnemyDist = Infinity;

    for (const other of this.players.values()) {
      if (other.id === bot.id) continue;
      const d2 = distSq(bot.x, bot.y, other.x, other.y);
      if (other.team === bot.team && other.frozenUntil > now && d2 < bestMateDist) {
        bestMateDist = d2;
        frozenMate = other;
      } else if (other.team !== bot.team && other.frozenUntil <= now && d2 < bestEnemyDist) {
        bestEnemyDist = d2;
        nearestEnemy = other;
      }
    }

    if (frozenMate) {
      this.steerBotToward(bot, frozenMate.x, frozenMate.y);
      return;
    }

    let nearestGift: GiftBoxState | null = null;
    let bestGiftDist = 340 * 340;
    for (const g of this.giftBoxes) {
      const d2 = distSq(bot.x, bot.y, g.x, g.y);
      if (d2 < bestGiftDist) {
        bestGiftDist = d2;
        nearestGift = g;
      }
    }

    if (nearestGift) {
      this.steerBotToward(bot, nearestGift.x, nearestGift.y);
    } else if (nearestEnemy) {
      const d = Math.sqrt(bestEnemyDist);
      const angleToEnemy = Math.atan2(nearestEnemy.y - bot.y, nearestEnemy.x - bot.x);
      bot.angle = angleToEnemy;

      if (d > 280) {
        this.steerBotToward(bot, nearestEnemy.x, nearestEnemy.y);
      } else if (d < 140) {
        this.steerBotToward(
          bot,
          bot.x - Math.cos(angleToEnemy) * 120,
          bot.y - Math.sin(angleToEnemy) * 120
        );
      } else {
        const strafe = angleToEnemy + (now % 4000 < 2000 ? Math.PI / 2 : -Math.PI / 2);
        bot.inputDx = Math.cos(strafe) * 0.8;
        bot.inputDy = Math.sin(strafe) * 0.8;
      }

      if (d < 480 && now - bot.lastThrowAt > SNOWBALL_COOLDOWN_MS + 420) {
        const inaccuracy = (Math.random() - 0.5) * 0.24;
        this.throwSnowball(bot.id, angleToEnemy + inaccuracy, now);
      }
    } else if (now >= bot.botNextDecisionAt) {
      bot.botNextDecisionAt = now + 2200;
      const pt = this.randomOpenPoint();
      bot.botTargetX = pt.x;
      bot.botTargetY = pt.y;
      this.steerBotToward(bot, bot.botTargetX, bot.botTargetY);
    }
  }

  private steerBotToward(bot: InternalPlayer, tx: number, ty: number): void {
    const dx = tx - bot.x;
    const dy = ty - bot.y;
    const d = Math.hypot(dx, dy);
    if (d < 16) {
      bot.inputDx = 0;
      bot.inputDy = 0;
      return;
    }
    bot.inputDx = (dx / d) * 0.9;
    bot.inputDy = (dy / d) * 0.9;
    bot.angle = Math.atan2(dy, dx);
  }

  private resolvePlayerCollisions(p: InternalPlayer): void {
    p.x = clamp(p.x, PLAYER_RADIUS, MAP_WIDTH - PLAYER_RADIUS);
    p.y = clamp(p.y, PLAYER_RADIUS, MAP_HEIGHT - PLAYER_RADIUS);

    for (const rect of RECT_OBSTACLES) {
      const closestX = clamp(p.x, rect.x, rect.x + rect.w);
      const closestY = clamp(p.y, rect.y, rect.y + rect.h);
      const dx = p.x - closestX;
      const dy = p.y - closestY;
      const d2 = dx * dx + dy * dy;
      if (d2 < PLAYER_RADIUS * PLAYER_RADIUS) {
        const d = Math.sqrt(d2);
        if (d > 0.001) {
          const overlap = PLAYER_RADIUS - d;
          p.x += (dx / d) * overlap;
          p.y += (dy / d) * overlap;
        } else {
          p.y = rect.y - PLAYER_RADIUS;
        }
      }
    }

    for (const c of ALL_CIRCLE_OBSTACLES) {
      const dx = p.x - c.x;
      const dy = p.y - c.y;
      const minDist = PLAYER_RADIUS + c.r;
      const d2 = dx * dx + dy * dy;
      if (d2 < minDist * minDist) {
        const d = Math.sqrt(d2) || 0.001;
        const overlap = minDist - d;
        p.x += (dx / d) * overlap;
        p.y += (dy / d) * overlap;
      }
    }
  }

  private resetPlayerForMode(p: InternalPlayer, now: number): void {
    const spawn = this.getSpawnPoint(p.team);
    p.x = spawn.x;
    p.y = spawn.y;
    p.vx = 0;
    p.vy = 0;
    p.hp = PLAYER_MAX_HP;
    p.frozenUntil = 0;
    p.invulnerableUntil = now + 1500;
    p.shiverUntil = 0;
    p.hasShield = false;
    p.speedBoostUntil = 0;
    p.tripleUntil = 0;
    p.megaAmmo = 0;
    p.carryingOrnament = null;
    p.pendingQuiz = null;
    p.hits = 0;
    p.thaws = 0;
  }

  private pickBalancedTeam(): TeamId {
    let red = 0;
    let blue = 0;
    for (const p of this.players.values()) {
      if (p.team === 'red') red++;
      else if (p.team === 'blue') blue++;
    }
    return red <= blue ? 'red' : 'blue';
  }

  private addTeamScore(team: TeamId, pts: number): void {
    if (team === 'red') this.redScore += pts;
    else if (team === 'blue') this.blueScore += pts;
  }

  private getSpawnPoint(team: TeamId): { x: number; y: number } {
    if (team === 'red') {
      return {
        x: RED_SPAWN.x + (Math.random() - 0.5) * 140,
        y: RED_SPAWN.y + (Math.random() - 0.5) * 500,
      };
    }
    if (team === 'blue') {
      return {
        x: BLUE_SPAWN.x + (Math.random() - 0.5) * 140,
        y: BLUE_SPAWN.y + (Math.random() - 0.5) * 500,
      };
    }
    // Plaza spawn comfortably distributed around central square for 50 players
    const angle = Math.random() * Math.PI * 2;
    const dist = 160 + Math.random() * 160;
    return {
      x: clamp(CENTER_TREE.x + Math.cos(angle) * dist, 150, MAP_WIDTH - 150),
      y: clamp(CENTER_TREE.y + Math.sin(angle) * dist, 150, MAP_HEIGHT - 150),
    };
  }

  private randomOpenPoint(): { x: number; y: number } {
    for (let i = 0; i < 40; i++) {
      const x = 140 + Math.random() * (MAP_WIDTH - 280);
      const y = 140 + Math.random() * (MAP_HEIGHT - 280);
      if (!isPointBlocked(x, y, 40)) {
        return { x, y };
      }
    }
    return { x: 1600, y: 800 };
  }

  private spawnInitialOrnaments(): void {
    this.ornaments = [];
    for (let i = 0; i < 16; i++) {
      this.spawnOrnament();
    }
  }

  private spawnOrnament(): void {
    const pt = this.randomOpenPoint();
    const kind = ORNAMENT_KINDS[Math.floor(Math.random() * ORNAMENT_KINDS.length)];
    this.ornaments.push({ id: nextId('orn'), x: pt.x, y: pt.y, kind });
  }

  private spawnGiftBox(): void {
    const pt = this.randomOpenPoint();
    const type = POWERUP_TYPES[Math.floor(Math.random() * POWERUP_TYPES.length)];
    this.giftBoxes.push({ id: nextId('gift'), x: pt.x, y: pt.y, type });
  }

  private randomOpenPointInZone(zone: NamedZone): { x: number; y: number } {
    const minDist = 48;
    const maxDist = Math.max(minDist + 30, zone.r * 0.85);
    for (let i = 0; i < 35; i++) {
      const a = Math.random() * Math.PI * 2;
      const dist = minDist + Math.random() * (maxDist - minDist);
      const x = clamp(zone.x + Math.cos(a) * dist, 100, MAP_WIDTH - 100);
      const y = clamp(zone.y + Math.sin(a) * dist, 100, MAP_HEIGHT - 100);
      if (isPointBlocked(x, y, 42)) continue;
      const tooClose = this.plazaGiftBoxes.some((b) => distSq(x, y, b.x, b.y) < 80 * 80);
      if (!tooClose) {
        return { x: Math.round(x), y: Math.round(y) };
      }
    }
    return this.randomOpenPoint();
  }

  private spawnPlazaGiftBoxesInRandomZones(now: number): void {
    if (this.plazaGiftBoxes.length >= PLAZA_GIFT_MAX_COUNT) return;
    const shuffledZones = [...MAP_ZONES].sort(() => Math.random() - 0.5);
    const chosen = shuffledZones.slice(0, PLAZA_GIFT_SPAWN_ZONES_PER_TICK);
    for (const zone of chosen) {
      if (this.plazaGiftBoxes.length >= PLAZA_GIFT_MAX_COUNT) break;
      const pt = this.randomOpenPointInZone(zone);
      this.plazaGiftBoxes.push({
        id: nextId('pgift'),
        x: pt.x,
        y: pt.y,
        zoneId: zone.id,
        label: `🎁 Quà ${zone.name}`,
        spawnedAt: now,
      });
    }
  }
}
