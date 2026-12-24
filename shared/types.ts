export type CharacterSkin = 'santa' | 'elf' | 'reindeer' | 'snowman';
export type TeamId = 'red' | 'blue' | 'none';
export type GameMode = 'plaza' | 'arena';
export type PowerUpType = 'mega' | 'shield' | 'speed' | 'triple';
export type OrnamentKind = 'bauble_red' | 'bauble_gold' | 'candy_cane' | 'bell' | 'star';

export type CosmeticSlot = 'eyewear' | 'head' | 'back' | 'aura';
export type CosmeticId =
  | 'sunglasses'
  | 'star_glasses'
  | 'heart_glasses'
  | 'crown'
  | 'halo'
  | 'bow'
  | 'angel_wings'
  | 'cape'
  | 'gift_pack'
  | 'aura_snow'
  | 'aura_gold'
  | 'aura_rainbow';

export type EquippedCosmetics = Partial<Record<CosmeticSlot, CosmeticId>>;

export interface CosmeticItemDef {
  id: CosmeticId;
  slot: CosmeticSlot;
  name: string;
  emoji: string;
  desc: string;
}

export interface PlayerState {
  id: string;
  name: string;
  skin: CharacterSkin;
  team: TeamId;
  isBot: boolean;
  inventory: CosmeticId[];
  equipped: EquippedCosmetics;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  hp: number;
  maxHp: number;
  frozenUntil: number;
  invulnerableUntil: number;
  shiverUntil: number;
  hasShield: boolean;
  speedBoostUntil: number;
  tripleUntil: number;
  megaAmmo: number;
  carryingOrnament: OrnamentKind | null;
  hits: number;
  thaws: number;
  ornamentsHung: number;
  chatText: string;
  chatUntil: number;
  emote: string;
  emoteUntil: number;
}

export interface SnowballState {
  id: string;
  ownerId: string;
  team: TeamId;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  isMega: boolean;
  friendly: boolean;
}

export interface GiftBoxState {
  id: string;
  x: number;
  y: number;
  type: PowerUpType;
}

export interface PlazaGiftBox {
  id: string;
  x: number;
  y: number;
  zoneId: string;
  label: string;
  spawnedAt: number;
}

export interface OrnamentState {
  id: string;
  x: number;
  y: number;
  kind: OrnamentKind;
}

export interface TreeOrnament {
  id: string;
  kind: OrnamentKind;
  offsetX: number;
  offsetY: number;
  hungBy: string;
}

export interface FireworkEvent {
  id: string;
  x: number;
  y: number;
  color: string;
  launchedBy: string;
}

export interface HitEffectEvent {
  x: number;
  y: number;
  kind: 'splat' | 'freeze' | 'thaw' | 'shield' | 'gift' | 'ornament' | 'secret_draw';
  label?: string;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  timestamp: number;
  isSystem?: boolean;
}

export interface MatchStanding {
  id: string;
  name: string;
  skin: CharacterSkin;
  team: TeamId;
  hits: number;
  thaws: number;
  ornamentsHung: number;
  score: number;
  isBot: boolean;
  alreadyWonPreviously?: boolean;
}

export interface MatchResult {
  winner: 'red' | 'blue' | 'draw';
  redScore: number;
  blueScore: number;
  mvpHits: { name: string; count: number } | null;
  mvpThaws: { name: string; count: number } | null;
  top5: MatchStanding[];
  standings: MatchStanding[];
  roundNumber: number;
}

export interface QuizQuestion {
  id: number;
  question: string;
  options: [string, string, string, string];
  correctIndex: number;
}

export interface QuizPromptPayload {
  quizToken: string;
  ornamentKind: OrnamentKind;
  question: string;
  options: [string, string, string, string];
}

export interface QuizAnswerResult {
  ok: boolean;
  correct: boolean;
  message: string;
}

export interface GameConfig {
  arenaDurationSeconds: number;
  freezeDurationSeconds: number;
  treeTargetOrnaments: number;
  audioMuted: boolean;
  audioVolume: number; // 0..1
}

export interface RealPrizeWin {
  prizeIndex: number;
  totalPrizes: number;
  winnerName: string;
  claimCode: string;
  wonAt: string;
}

export interface RoomSnapshot {
  roomCode: string;
  mode: GameMode;
  hostId: string;
  timeLeft: number;
  redScore: number;
  blueScore: number;
  treeProgress: number;
  treeTarget: number;
  treeLevel: number;
  treeOrnaments: TreeOrnament[];
  players: PlayerState[];
  snowballs: SnowballState[];
  giftBoxes: GiftBoxState[];
  plazaGiftBoxes: PlazaGiftBox[];
  ornaments: OrnamentState[];
  matchResult: MatchResult | null;
  arenaRound: number;
  previousArenaWinners: string[];
  config: GameConfig;
  realPrizesTotal: number;
  realPrizeWinners: RealPrizeWin[];
  serverTime: number;
}

export interface PlayerInputPayload {
  dx: number;
  dy: number;
  angle: number;
}

export interface JoinRoomPayload {
  name: string;
  skin: CharacterSkin;
}

export interface JoinRoomAck {
  ok: boolean;
  roomCode?: string;
  playerId?: string;
  error?: string;
}

export interface OpenGiftResult {
  ok: boolean;
  wish?: string;
  cosmetic?: CosmeticItemDef;
  isDuplicate?: boolean;
  realPrize?: RealPrizeWin;
  error?: string;
}

export interface ClientToServerEvents {
  'room:join': (payload: JoinRoomPayload, cb: (ack: JoinRoomAck) => void) => void;
  'admin:spectate': (payload: { pin: string }, cb: (ack: { ok: boolean; error?: string }) => void) => void;
  'player:input': (payload: PlayerInputPayload) => void;
  'player:throw': (payload: { angle: number }) => void;
  'player:interact': () => void;
  'player:firework': () => void;
  'player:emote': (payload: { emote: string }) => void;
  'player:chat': (payload: { text: string }) => void;
  'player:quiz_answer': (
    payload: { quizToken: string; answerIndex: number },
    cb: (res: QuizAnswerResult) => void
  ) => void;
  'player:quiz_cancel': () => void;
  'player:open_gift': (
    payload: { giftBoxId?: string },
    cb: (res: OpenGiftResult) => void
  ) => void;
  'player:toggle_cosmetic': (payload: { cosmeticId: CosmeticId }) => void;
  'player:unequip_all': () => void;
  'room:return_to_plaza': () => void;
}

export interface ServerToClientEvents {
  'room:state': (snapshot: RoomSnapshot) => void;
  'room:chat': (message: ChatMessage) => void;
  'room:firework': (event: FireworkEvent) => void;
  'room:effect': (event: HitEffectEvent) => void;
  'player:quiz': (prompt: QuizPromptPayload) => void;
}

// --- Secret Gift Number Draw Types (Self-Registration Flow) ---

export interface GiftDrawPublicStatus {
  isLocked: boolean;
  totalParticipants: number;
  drawnCount: number;
  remainingCount: number;
}

export interface GiftDrawClaimRequest {
  mode: 'gift' | 'wish_only';
  ownGiftNumber?: string;
  playerName?: string;
}

export interface GiftDrawClaimResponse {
  ok: boolean;
  mode: 'gift' | 'wish_only';
  giftNumber?: string;
  wish: string;
  participantName?: string;
  alreadyDrawn?: boolean;
  error?: string;
}

export interface GiftDrawAdminParticipantView {
  giftNumber: string;
  name: string;
  hasDrawn: boolean;
  drawnAt?: string;
  assignedGiftNumber?: string;
}

export interface GiftDrawAdminStateResponse {
  ok: boolean;
  isLocked: boolean;
  participants: GiftDrawAdminParticipantView[];
  error?: string;
}
