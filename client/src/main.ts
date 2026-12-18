import { io, type Socket } from 'socket.io-client';
import {
  CENTER_TREE,
  COSMETIC_ITEMS,
  COSMETIC_SLOT_LABELS,
  MAP_HEIGHT,
  MAP_WIDTH,
  MAP_ZONES,
  SECRET_GIFT_CHESTS,
} from '@shared/constants';
import type {
  CharacterSkin,
  ChatMessage,
  ClientToServerEvents,
  CosmeticId,
  MatchResult,
  QuizPromptPayload,
  RoomSnapshot,
  ServerToClientEvents,
} from '@shared/types';
import { AudioManager } from './AudioManager';
import { InputManager } from './InputManager';
import { Renderer } from './Renderer';

const socket: Socket<ServerToClientEvents, ClientToServerEvents> = io();
const audio = new AudioManager();
const canvas = document.getElementById('gameCanvas') as HTMLCanvasElement;
const renderer = new Renderer(canvas);

let localPlayerId = '';
let joinedVillage = false;
let isSpectatorMode = false;
let selectedSkin: CharacterSkin = 'santa';
let latestSnapshot: RoomSnapshot | null = null;
let nearSecretChest = false;
let nearTreeToHang = false;
let lastResultSignature = '';
let activeQuizToken = '';

// --- DOM Elements ---
const lobbyOverlay = document.getElementById('lobbyOverlay')!;
const hud = document.getElementById('hud')!;
const playerNameInput = document.getElementById('playerNameInput') as HTMLInputElement;
const lobbyError = document.getElementById('lobbyError')!;

const hudModeBadge = document.getElementById('hudModeBadge')!;
const hudPlayerCount = document.getElementById('hudPlayerCount')!;
const hudZoneBadge = document.getElementById('hudZoneBadge')!;
const plazaBanner = document.getElementById('plazaBanner')!;
const arenaBanner = document.getElementById('arenaBanner')!;
const hudTreeLevel = document.getElementById('hudTreeLevel')!;
const hudTreeBar = document.getElementById('hudTreeBar')!;
const hudTreeText = document.getElementById('hudTreeText')!;
const carryIndicator = document.getElementById('carryIndicator')!;
const hudRedScore = document.getElementById('hudRedScore')!;
const hudBlueScore = document.getElementById('hudBlueScore')!;
const hudTimer = document.getElementById('hudTimer')!;
const powerupBar = document.getElementById('powerupBar')!;
const hudWardrobeCount = document.getElementById('hudWardrobeCount')!;
const interactPrompt = document.getElementById('interactPrompt')!;

const chatPanel = document.getElementById('chatPanel')!;
const emotePanel = document.getElementById('emotePanel')!;
const chatMessages = document.getElementById('chatMessages')!;
const chatForm = document.getElementById('chatForm') as HTMLFormElement;
const chatInput = document.getElementById('chatInput') as HTMLInputElement;

// Quiz Modal
const quizModal = document.getElementById('quizModal')!;
const quizQuestionText = document.getElementById('quizQuestionText')!;
const quizOptionsGrid = document.getElementById('quizOptionsGrid')!;
const quizFeedback = document.getElementById('quizFeedback')!;

// Gift Draw Modal
const giftDrawModal = document.getElementById('giftDrawModal')!;
const giftDrawChoiceView = document.getElementById('giftDrawChoiceView')!;
const giftDrawResultView = document.getElementById('giftDrawResultView')!;
const giftDrawError = document.getElementById('giftDrawError')!;
const resultGiftBadge = document.getElementById('resultGiftBadge')!;
const resultCosmeticSlot = document.getElementById('resultCosmeticSlot')!;
const resultGiftNumber = document.getElementById('resultGiftNumber')!;
const resultParticipantTag = document.getElementById('resultParticipantTag')!;
const resultWishText = document.getElementById('resultWishText')!;
const quickEquipBtn = document.getElementById('quickEquipBtn') as HTMLButtonElement;

// Wardrobe Modal
const wardrobeModal = document.getElementById('wardrobeModal')!;
const wardrobeSubtitle = document.getElementById('wardrobeSubtitle')!;
const wardrobeGrid = document.getElementById('wardrobeGrid')!;
let lastUnlockedCosmeticId: CosmeticId | null = null;

// Leaderboard & Match Result Modals
const leaderboardModal = document.getElementById('leaderboardModal')!;
const liveTop3Podium = document.getElementById('liveTop3Podium')!;
const liveLeaderboardBody = document.getElementById('liveLeaderboardBody')!;

const matchResultModal = document.getElementById('matchResultModal')!;
const matchWinnerTitle = document.getElementById('matchWinnerTitle')!;
const finalRedScore = document.getElementById('finalRedScore')!;
const finalBlueScore = document.getElementById('finalBlueScore')!;
const matchTop3Podium = document.getElementById('matchTop3Podium')!;
const mvpSection = document.getElementById('mvpSection')!;
const standingsBody = document.getElementById('standingsBody')!;

const toastEl = document.getElementById('toast')!;
let toastTimer: number | null = null;

const zoneEntryBanner = document.getElementById('zoneEntryBanner')!;
const zoneEntryEmoji = document.getElementById('zoneEntryEmoji')!;
const zoneEntryTitle = document.getElementById('zoneEntryTitle')!;
const zoneEntrySub = document.getElementById('zoneEntrySub')!;
let currentZoneId: string | null = null;
let zoneBannerTimer: number | null = null;

const ZONE_SUBTITLES: Record<string, string> = {
  plaza: 'Cây thông lung linh & Rương Quà Bí Mật!',
  campfire_zone: 'Sưởi ấm cùng bạn bè giữa đêm đông!',
  ice_zone: 'Mặt băng siêu trơn — Trượt băng thỏa thích nào!',
  workshop_zone: 'Nơi các yêu tinh gói quà Giáng Sinh rộn ràng!',
  reindeer_zone: 'Xe trượt tuyết & đàn tuần lộc sẵn sàng cất cánh!',
  snowman_zone: 'Không khí băng giá cùng những người tuyết khổng lồ!',
  candy_zone: 'Ngọt ngào hương kẹo bạc hà Giáng Sinh!',
  cocoa_zone: 'Hương cacao nóng & bánh gừng thơm lừng ấm áp!',
  firework_zone: 'Khu vực đặc biệt — Bắn pháo hoa x2 tốc độ!',
};

function showToast(msg: string): void {
  toastEl.textContent = msg;
  toastEl.classList.remove('hidden');
  if (toastTimer) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toastEl.classList.add('hidden'), 2800);
}

function isTypingOrModalOpen(): boolean {
  const active = document.activeElement;
  if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA')) {
    return true;
  }
  return (
    !lobbyOverlay.classList.contains('hidden') ||
    !giftDrawModal.classList.contains('hidden') ||
    !wardrobeModal.classList.contains('hidden') ||
    !quizModal.classList.contains('hidden') ||
    !leaderboardModal.classList.contains('hidden') ||
    !matchResultModal.classList.contains('hidden')
  );
}

// --- Input Manager ---
const inputManager = new InputManager(canvas, {
  onThrow: (angle) => {
    if (!joinedVillage || isSpectatorMode) return;
    audio.playThrow();
    socket.emit('player:throw', { angle });
  },
  onInteract: () => {
    if (!joinedVillage || isSpectatorMode) return;
    if (nearSecretChest && latestSnapshot?.mode === 'plaza') {
      openGiftDrawModal();
      return;
    }
    socket.emit('player:interact');
  },
  onFirework: () => {
    if (!joinedVillage || isSpectatorMode) return;
    socket.emit('player:firework');
  },
  onEmote: (emote) => {
    if (!joinedVillage || isSpectatorMode) return;
    socket.emit('player:emote', { emote });
  },
  onFocusChat: () => {
    if (!joinedVillage || isSpectatorMode) return;
    chatPanel.classList.remove('mobile-collapsed');
    chatInput.focus();
  },
  isTypingOrModalOpen,
});

let lastSentDx = 0;
let lastSentDy = 0;
let lastSentAngle = 0;
window.setInterval(() => {
  if (!joinedVillage || isSpectatorMode) return;
  const move = inputManager.getMovement();
  const angleRounded = Math.round(move.angle * 50) / 50;
  const dxRounded = Math.round(move.dx * 20) / 20;
  const dyRounded = Math.round(move.dy * 20) / 20;
  if (
    dxRounded !== lastSentDx ||
    dyRounded !== lastSentDy ||
    angleRounded !== lastSentAngle
  ) {
    lastSentDx = dxRounded;
    lastSentDy = dyRounded;
    lastSentAngle = angleRounded;
    socket.emit('player:input', { dx: dxRounded, dy: dyRounded, angle: angleRounded });
  }
}, 50);

// --- Lobby Flow ---
const savedName = localStorage.getItem('noel_player_name');
if (savedName) playerNameInput.value = savedName;

document.querySelectorAll<HTMLButtonElement>('.skin-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.skin-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    selectedSkin = (btn.dataset.skin as CharacterSkin) || 'santa';
  });
});

function joinVillage(): void {
  const name = playerNameInput.value.trim();
  if (!name) {
    lobbyError.textContent = 'Vui lòng nhập nickname của bạn để vào Ngôi Làng Giáng Sinh!';
    lobbyError.classList.remove('hidden');
    playerNameInput.focus();
    return;
  }
  lobbyError.classList.add('hidden');

  socket.emit('room:join', { name, skin: selectedSkin }, (ack) => {
    if (!ack.ok || !ack.playerId) {
      lobbyError.textContent = ack.error || 'Không thể tham gia Ngôi Làng.';
      lobbyError.classList.remove('hidden');
      return;
    }

    localPlayerId = ack.playerId;
    joinedVillage = true;
    localStorage.setItem('noel_player_name', name);

    lobbyOverlay.classList.add('hidden');
    hud.classList.remove('hidden');
    audio.playChime(false);
    showToast(`🎄 Chào mừng ${name} đến Làng Tuyết Nutribiz!`);
  });
}

document.getElementById('joinVillageBtn')!.addEventListener('click', joinVillage);
playerNameInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') joinVillage();
});

// --- Mobile Chat & Emote Toggles ---
document.getElementById('toggleChatMobileBtn')!.addEventListener('click', () => {
  emotePanel.classList.remove('mobile-open');
  chatPanel.classList.toggle('mobile-collapsed');
});
document.getElementById('toggleEmoteMobileBtn')!.addEventListener('click', () => {
  emotePanel.classList.toggle('mobile-open');
});

// --- HUD Controls ---
const fullscreenBtn = document.getElementById('fullscreenBtn') as HTMLButtonElement | null;
if (fullscreenBtn) {
  fullscreenBtn.addEventListener('click', async () => {
    const doc = document as Document & {
      webkitFullscreenElement?: Element;
      webkitExitFullscreen?: () => Promise<void>;
    };
    const root = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void>;
    };
    try {
      if (doc.fullscreenElement || doc.webkitFullscreenElement) {
        if (doc.exitFullscreen) await doc.exitFullscreen();
        else if (doc.webkitExitFullscreen) await doc.webkitExitFullscreen();
      } else if (root.requestFullscreen) {
        await root.requestFullscreen();
      } else if (root.webkitRequestFullscreen) {
        await root.webkitRequestFullscreen();
      } else {
        showToast('📱 Trên iPhone, chọn Chia sẻ → Thêm vào MH chính để chơi toàn màn hình!');
      }
    } catch {
      showToast('📱 Trình duyệt chưa hỗ trợ toàn màn hình trực tiếp.');
    }
  });

  document.addEventListener('fullscreenchange', () => {
    fullscreenBtn.textContent = document.fullscreenElement ? '🗗' : '⛶';
  });
}

document.getElementById('muteBtn')!.addEventListener('click', (e) => {
  const muted = audio.toggleMute();
  (e.currentTarget as HTMLButtonElement).textContent = muted ? '🔇' : '🔊';
});

document.querySelectorAll<HTMLButtonElement>('.emote-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const emote = btn.dataset.emote;
    if (emote) {
      socket.emit('player:emote', { emote });
      emotePanel.classList.remove('mobile-open');
    }
  });
});

document.getElementById('fireworkBtn')!.addEventListener('click', () => {
  socket.emit('player:firework');
  emotePanel.classList.remove('mobile-open');
});

interactPrompt.addEventListener('click', () => {
  if (nearSecretChest && latestSnapshot?.mode === 'plaza') {
    openGiftDrawModal();
  } else {
    socket.emit('player:interact');
  }
});

chatForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const text = chatInput.value.trim();
  if (text) {
    socket.emit('player:chat', { text });
    chatInput.value = '';
  }
  chatInput.blur();
});

chatInput.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') chatInput.blur();
});

// --- Christmas Quiz Modal ---
function openQuizModal(prompt: QuizPromptPayload): void {
  activeQuizToken = prompt.quizToken;
  quizQuestionText.textContent = prompt.question;
  quizFeedback.classList.add('hidden');
  quizOptionsGrid.innerHTML = '';

  const letters = ['A', 'B', 'C', 'D'];
  prompt.options.forEach((opt, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'quiz-opt-btn';
    btn.textContent = `${letters[idx]}. ${opt}`;
    btn.addEventListener('click', () => {
      if (!activeQuizToken) return;
      const tokenToSend = activeQuizToken;
      activeQuizToken = '';
      quizOptionsGrid.querySelectorAll('button').forEach((b) => (b.disabled = true));

      socket.emit('player:quiz_answer', { quizToken: tokenToSend, answerIndex: idx }, (res) => {
        btn.classList.add(res.correct ? 'correct' : 'wrong');
        quizFeedback.textContent = res.message;
        quizFeedback.className = res.correct ? 'info-banner' : 'error-banner';
        quizFeedback.classList.remove('hidden');
        if (res.correct) audio.playChime(true);
        else audio.playSplat();

        window.setTimeout(() => {
          quizModal.classList.add('hidden');
        }, 1250);
      });
    });
    quizOptionsGrid.appendChild(btn);
  });

  quizModal.classList.remove('hidden');
}

document.getElementById('closeQuizBtn')!.addEventListener('click', () => {
  quizModal.classList.add('hidden');
  if (activeQuizToken) {
    activeQuizToken = '';
    socket.emit('player:quiz_cancel');
  }
});

// --- Live Leaderboard Modal ---
function renderPodiumHtml(
  top3: { name: string; score: number; hits: number; thaws: number; ornamentsHung: number }[]
): string {
  if (top3.length === 0) {
    return '<div style="grid-column:1/-1;text-align:center;color:#94a3b8;padding:12px">Chưa có người chơi ghi điểm.</div>';
  }
  const medals = ['🥇', '🥈', '🥉'];
  const labels = ['Hạng 1', 'Hạng 2', 'Hạng 3'];
  // Visual podium order: #2 left, #1 center (tallest), #3 right when 3 players exist
  const order = top3.length === 3 ? [1, 0, 2] : top3.map((_, i) => i);
  return order
    .map((idx) => {
      const p = top3[idx];
      return `
        <div class="podium-card rank-${idx + 1}">
          <div class="podium-medal">${medals[idx]}</div>
          <div style="font-size:11px;color:#cbd5e1;font-weight:700">${labels[idx]}</div>
          <div class="podium-name">${escapeHtml(p.name)}</div>
          <div class="podium-score">⭐ ${p.score} điểm</div>
          <div class="podium-stats">🎯 ${p.hits} • 🔥 ${p.thaws} • 🎄 ${p.ornamentsHung}</div>
        </div>
      `;
    })
    .join('');
}

function refreshLiveLeaderboard(): void {
  if (!latestSnapshot) return;
  const humans = latestSnapshot.players
    .filter((p) => !p.isBot)
    .map((p) => ({
      name: p.name,
      hits: p.hits,
      thaws: p.thaws,
      ornamentsHung: p.ornamentsHung,
      score: p.hits * 10 + p.thaws * 15 + p.ornamentsHung * 10,
    }))
    .sort((a, b) => b.score - a.score || b.hits - a.hits || b.ornamentsHung - a.ornamentsHung);

  liveTop3Podium.innerHTML = renderPodiumHtml(humans.slice(0, 3));
  liveLeaderboardBody.innerHTML = humans
    .map(
      (p, i) => `
      <tr>
        <td><strong>${i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `#${i + 1}`}</strong></td>
        <td><strong>${escapeHtml(p.name)}</strong></td>
        <td style="color:#ffd166;font-weight:700">${p.score}</td>
        <td>${p.hits}</td>
        <td>${p.thaws}</td>
        <td>${p.ornamentsHung}</td>
      </tr>`
    )
    .join('');
}

document.getElementById('openLeaderboardBtn')!.addEventListener('click', () => {
  refreshLiveLeaderboard();
  leaderboardModal.classList.remove('hidden');
});
document.getElementById('closeLeaderboardBtn')!.addEventListener('click', () => {
  leaderboardModal.classList.add('hidden');
});

// --- Match Result Actions (Only Return to Plaza, no replay) ---
document.getElementById('backToPlazaBtn')!.addEventListener('click', () => {
  matchResultModal.classList.add('hidden');
  socket.emit('room:return_to_plaza');
});

// --- Christmas Gift Box Modal (Wish + 50% Cosmetic Drop) ---
function openGiftDrawModal(): void {
  giftDrawError.classList.add('hidden');
  giftDrawChoiceView.classList.remove('hidden');
  giftDrawResultView.classList.add('hidden');
  giftDrawModal.classList.remove('hidden');
}

document.getElementById('openGiftDrawBtn')!.addEventListener('click', openGiftDrawModal);
document.getElementById('closeGiftDrawBtn')!.addEventListener('click', () => {
  giftDrawModal.classList.add('hidden');
});
document.getElementById('drawDoneBtn')!.addEventListener('click', () => {
  giftDrawModal.classList.add('hidden');
});

document.getElementById('openMysteryGiftBtn')!.addEventListener('click', () => {
  giftDrawError.classList.add('hidden');
  socket.emit('player:open_gift', (res) => {
    if (!res.ok) {
      giftDrawError.textContent = res.error || 'Không thể mở hộp quà.';
      giftDrawError.classList.remove('hidden');
      return;
    }

    giftDrawChoiceView.classList.add('hidden');
    giftDrawResultView.classList.remove('hidden');
    resultWishText.textContent = res.wish || '';

    if (res.cosmetic) {
      lastUnlockedCosmeticId = res.cosmetic.id;
      resultGiftBadge.classList.remove('hidden');
      resultCosmeticSlot.textContent = res.isDuplicate
        ? `${COSMETIC_SLOT_LABELS[res.cosmetic.slot]} • ĐÃ CÓ TRONG GIỎ ĐỒ`
        : `✨ PHỤ KIỆN MỚI • ${COSMETIC_SLOT_LABELS[res.cosmetic.slot]}`;
      resultGiftNumber.textContent = `${res.cosmetic.emoji} ${res.cosmetic.name}`;
      resultParticipantTag.textContent = res.cosmetic.desc;
      quickEquipBtn.textContent = '✨ Mặc Lên Ngay!';
      quickEquipBtn.disabled = false;
      audio.playChime(true);
    } else {
      lastUnlockedCosmeticId = null;
      resultGiftBadge.classList.add('hidden');
      audio.playChime(false);
    }
  });
});

quickEquipBtn.addEventListener('click', () => {
  if (!lastUnlockedCosmeticId) return;
  socket.emit('player:toggle_cosmetic', { cosmeticId: lastUnlockedCosmeticId });
  quickEquipBtn.textContent = '✅ Đã Mặc Lên Nhân Vật!';
  quickEquipBtn.disabled = true;
  audio.playChime(false);
});

// --- Wardrobe / Giỏ Đồ Modal ---
function renderWardrobe(): void {
  const me = latestSnapshot?.players.find((p) => p.id === localPlayerId);
  const owned = new Set<CosmeticId>(me?.inventory ?? []);
  const equipped = me?.equipped ?? {};

  wardrobeSubtitle.textContent = `Đã sưu tầm ${owned.size}/${COSMETIC_ITEMS.length} phụ kiện — Nhấn vào món đã mở để mặc hoặc tháo!`;
  wardrobeGrid.innerHTML = '';

  for (const item of COSMETIC_ITEMS) {
    const isOwned = owned.has(item.id);
    const isEquipped = equipped[item.slot] === item.id;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `wardrobe-item${isEquipped ? ' equipped' : ''}${!isOwned ? ' locked' : ''}`;
    btn.disabled = !isOwned;
    btn.innerHTML = `
      <span class="wardrobe-emoji">${isOwned ? item.emoji : '🔒'}</span>
      <span class="wardrobe-name">${isOwned ? escapeHtml(item.name) : 'Chưa mở khóa'}</span>
      <span class="wardrobe-tag">${isEquipped ? '✅ Đang mặc' : COSMETIC_SLOT_LABELS[item.slot]}</span>
    `;
    if (isOwned) {
      btn.addEventListener('click', () => {
        socket.emit('player:toggle_cosmetic', { cosmeticId: item.id });
        audio.playChime(false);
      });
    }
    wardrobeGrid.appendChild(btn);
  }
}

function openWardrobeModal(): void {
  giftDrawModal.classList.add('hidden');
  renderWardrobe();
  wardrobeModal.classList.remove('hidden');
}

document.getElementById('openWardrobeBtn')!.addEventListener('click', openWardrobeModal);
document.getElementById('openWardrobeFromGiftBtn')!.addEventListener('click', openWardrobeModal);
document.getElementById('closeWardrobeBtn')!.addEventListener('click', () => {
  wardrobeModal.classList.add('hidden');
});
document.getElementById('closeWardrobeDoneBtn')!.addEventListener('click', () => {
  wardrobeModal.classList.add('hidden');
});
document.getElementById('unequipAllBtn')!.addEventListener('click', () => {
  socket.emit('player:unequip_all');
  audio.playSplat();
});

// --- Socket.IO Listeners ---
socket.on('room:state', (snapshot) => {
  latestSnapshot = snapshot;
  updateHud(snapshot);
});

socket.on('player:quiz', (prompt) => {
  openQuizModal(prompt);
});

socket.on('room:chat', (msg: ChatMessage) => {
  const div = document.createElement('div');
  div.className = `chat-line${msg.isSystem ? ' system' : ''}`;
  div.innerHTML = msg.isSystem
    ? escapeHtml(msg.text)
    : `<strong>${escapeHtml(msg.senderName)}:</strong> ${escapeHtml(msg.text)}`;
  chatMessages.appendChild(div);
  while (chatMessages.children.length > 50) {
    chatMessages.removeChild(chatMessages.firstChild!);
  }
  chatMessages.scrollTop = chatMessages.scrollHeight;
});

socket.on('room:firework', (ev) => {
  renderer.spawnFirework(ev);
  audio.playFirework();
});

socket.on('room:effect', (ev) => {
  renderer.spawnEffect(ev);
  if (ev.kind === 'splat') audio.playSplat();
  else if (ev.kind === 'freeze') audio.playFreeze();
  else if (ev.kind === 'gift' || ev.kind === 'ornament' || ev.kind === 'secret_draw') {
    audio.playChime(ev.kind === 'secret_draw');
  }
});

function detectCurrentZone(x: number, y: number): { id: string | null; label: string; emoji: string; name: string; color: string } {
  for (const z of MAP_ZONES) {
    if (Math.hypot(x - z.x, y - z.y) <= z.r) {
      return { id: z.id, label: `${z.emoji} ${z.name}`, emoji: z.emoji, name: z.name, color: z.color };
    }
  }
  return { id: null, label: '❄️ Cánh Đồng Tuyết', emoji: '❄️', name: 'Cánh Đồng Tuyết', color: '#94a3b8' };
}

function showZoneEntryBanner(emoji: string, name: string, subtitle: string, color: string): void {
  zoneEntryEmoji.textContent = emoji;
  zoneEntryTitle.textContent = name;
  zoneEntrySub.textContent = subtitle;
  zoneEntryBanner.style.borderColor = color;
  zoneEntryBanner.classList.remove('hidden');
  if (zoneBannerTimer) window.clearTimeout(zoneBannerTimer);
  zoneBannerTimer = window.setTimeout(() => {
    zoneEntryBanner.classList.add('hidden');
  }, 2600);
}

function updateHud(s: RoomSnapshot): void {
  if (s.config) {
    audio.setGlobalAudio(s.config.audioMuted, s.config.audioVolume);
  }
  hudPlayerCount.textContent = `👥 ${s.players.length}`;

  const isPlaza = s.mode === 'plaza';
  hudModeBadge.textContent = isPlaza ? '🎄 Quảng Trường' : '❄️ Đại Chiến';
  hudModeBadge.className = `mode-badge ${isPlaza ? 'mode-plaza' : 'mode-arena'}`;
  plazaBanner.classList.toggle('hidden', !isPlaza);
  arenaBanner.classList.toggle('hidden', isPlaza);

  const me = s.players.find((p) => p.id === localPlayerId);
  if (me) {
    const z = detectCurrentZone(me.x, me.y);
    hudZoneBadge.textContent = `📍 ${z.label}`;
    if (z.id !== currentZoneId) {
      currentZoneId = z.id;
      renderer.triggerZoneEntry(me.x, me.y, z.id, z.color);
      if (z.id) {
        audio.playChime(false);
        showZoneEntryBanner(
          z.emoji,
          z.name,
          ZONE_SUBTITLES[z.id] || 'Chúc bạn Giáng Sinh vui vẻ!',
          z.color
        );
      }
    }
  }

  if (isPlaza) {
    hudTreeLevel.textContent = String(s.treeLevel);
    hudTreeText.textContent = `${s.treeProgress}/${s.treeTarget}`;
    hudTreeBar.style.width = `${Math.min(100, (s.treeProgress / s.treeTarget) * 100)}%`;
    carryIndicator.classList.toggle('hidden', !me?.carryingOrnament);

    if (me) {
      hudWardrobeCount.textContent = String(me.inventory?.length ?? 0);
      if (!wardrobeModal.classList.contains('hidden')) {
        renderWardrobe();
      }

      const nearbyChest = SECRET_GIFT_CHESTS.find(
        (c) => Math.hypot(me.x - c.x, me.y - c.y) <= c.r + 62
      );
      nearSecretChest = Boolean(nearbyChest);
      nearTreeToHang =
        Boolean(me.carryingOrnament) &&
        Math.hypot(me.x - CENTER_TREE.x, me.y - CENTER_TREE.y) <= CENTER_TREE.r + 80;

      if (nearbyChest) {
        interactPrompt.innerHTML = `Nhấn <strong>E</strong> hoặc chạm mở <strong>${nearbyChest.label || '🎁 Rương Quà Bí Mật'}</strong>`;
        interactPrompt.classList.remove('hidden');
      } else if (nearTreeToHang) {
        interactPrompt.innerHTML = 'Nhấn <strong>E</strong> để treo đồ lên 🎄 <strong>Cây Thông</strong>';
        interactPrompt.classList.remove('hidden');
      } else {
        interactPrompt.classList.add('hidden');
      }
    }
  } else {
    nearSecretChest = false;
    interactPrompt.classList.add('hidden');
    hudRedScore.textContent = String(s.redScore);
    hudBlueScore.textContent = String(s.blueScore);
    const mins = Math.floor(s.timeLeft / 60);
    const secs = s.timeLeft % 60;
    hudTimer.textContent = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

    const chips: string[] = [];
    if (me) {
      if (me.hasShield) chips.push('🛡️');
      if (me.megaAmmo > 0) chips.push(`❄️x${me.megaAmmo}`);
      if (me.speedBoostUntil > s.serverTime) chips.push('⚡');
      if (me.tripleUntil > s.serverTime) chips.push('🎄3x');
    }
    powerupBar.innerHTML = chips.map((c) => `<span class="powerup-chip">${c}</span>`).join('');
  }

  if (!leaderboardModal.classList.contains('hidden')) {
    refreshLiveLeaderboard();
  }

  if (s.mode === 'arena' && s.matchResult) {
    const sig = `${s.redScore}-${s.blueScore}-${s.matchResult.winner}`;
    if (sig !== lastResultSignature) {
      lastResultSignature = sig;
      renderMatchResult(s.matchResult);
      matchResultModal.classList.remove('hidden');
      audio.playChime(true);
    }
  } else {
    lastResultSignature = '';
    matchResultModal.classList.add('hidden');
  }
}

function renderMatchResult(res: MatchResult): void {
  matchWinnerTitle.textContent =
    res.winner === 'red'
      ? '🏆 ĐỘI ĐỎ (SANTA SQUAD) CHIẾN THẮNG!'
      : res.winner === 'blue'
      ? '🏆 ĐỘI XANH (FROST ELVES) CHIẾN THẮNG!'
      : '🤝 HAI ĐỘI HÒA NHAU KỊCH TÍNH!';
  finalRedScore.textContent = String(res.redScore);
  finalBlueScore.textContent = String(res.blueScore);

  matchTop3Podium.innerHTML = renderPodiumHtml(res.top3);

  const mvps: string[] = [];
  if (res.mvpHits) {
    mvps.push(`<div class="mvp-card">🎯 <strong>Xạ Thủ Tuyết:</strong><br/>${escapeHtml(res.mvpHits.name)} (${res.mvpHits.count} trúng)</div>`);
  }
  if (res.mvpThaws) {
    mvps.push(`<div class="mvp-card">🔥 <strong>Anh Hùng Rã Đông:</strong><br/>${escapeHtml(res.mvpThaws.name)} (${res.mvpThaws.count} cứu)</div>`);
  }
  mvpSection.innerHTML = mvps.join('');

  standingsBody.innerHTML = res.standings
    .map(
      (st, i) => `
      <tr>
        <td><strong>${i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `#${i + 1}`}</strong></td>
        <td>${escapeHtml(st.name)}${st.isBot ? ' 🤖' : ''}</td>
        <td>${st.team === 'red' ? '🔴' : '🔵'}</td>
        <td style="color:#ffd166;font-weight:700">${st.score}</td>
        <td>${st.hits}</td>
        <td>${st.thaws}</td>
      </tr>`
    )
    .join('');
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// --- Admin Free-Camera Spectator Mode (`/?spectator=1`) ---
function initSpectatorMode(): void {
  const params = new URLSearchParams(window.location.search);
  if (params.get('spectator') !== '1') return;

  const pin =
    sessionStorage.getItem('noel_admin_spectator_pin') ||
    window.prompt('👑 Nhập mã PIN Quản Trị để vào chế độ Chỉ Xem:') ||
    '';
  if (!pin.trim()) {
    window.location.href = '/admin';
    return;
  }

  socket.emit('admin:spectate', { pin: pin.trim() }, (ack) => {
    if (!ack.ok) {
      alert(ack.error || 'Sai mã PIN quản trị.');
      window.location.href = '/admin';
      return;
    }

    sessionStorage.setItem('noel_admin_spectator_pin', pin.trim());
    isSpectatorMode = true;
    renderer.spectatorMode = true;
    document.body.classList.add('spectator-active');

    lobbyOverlay.classList.add('hidden');
    hud.classList.remove('hidden');
    document.getElementById('spectatorBar')!.classList.remove('hidden');
    document.getElementById('openWardrobeBtn')!.classList.add('hidden');
    document.getElementById('openGiftDrawBtn')!.classList.add('hidden');
    document.getElementById('toggleEmoteMobileBtn')!.classList.add('hidden');
    document.getElementById('mobileControls')!.classList.add('hidden');
    emotePanel.classList.add('hidden');
    chatForm.classList.add('hidden');
    hudZoneBadge.textContent = '👁️ Chế độ Chỉ Xem (Admin)';

    // Quick jump buttons for all 9 festive zones
    const specZones = document.getElementById('specZoneBtns')!;
    specZones.innerHTML = '';
    for (const z of MAP_ZONES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-icon btn-secondary';
      btn.textContent = z.emoji;
      btn.title = z.name;
      btn.addEventListener('click', () => {
        renderer.setCamera(z.x, z.y);
        showToast(`👁️ Đang xem: ${z.emoji} ${z.name}`);
      });
      specZones.appendChild(btn);
    }

    const zoomResetBtn = document.getElementById('specZoomResetBtn')!;
    const updateZoomLabel = () => {
      zoomResetBtn.textContent = `${Math.round(renderer.zoom * 100)}%`;
    };
    document.getElementById('specZoomOutBtn')!.addEventListener('click', () => {
      renderer.setZoom(renderer.zoom - 0.15);
      updateZoomLabel();
    });
    document.getElementById('specZoomInBtn')!.addEventListener('click', () => {
      renderer.setZoom(renderer.zoom + 0.15);
      updateZoomLabel();
    });
    zoomResetBtn.addEventListener('click', () => {
      renderer.setZoom(1);
      updateZoomLabel();
    });

    // Click on Mini-map to jump camera anywhere, or Mouse/Touch Drag to pan smoothly
    let dragging = false;
    let lastX = 0;
    let lastY = 0;

    const tryMiniMapJump = (clientX: number, clientY: number): boolean => {
      const mm = renderer.getMiniMapRect(window.innerWidth);
      if (
        clientX >= mm.mx &&
        clientX <= mm.mx + mm.mw &&
        clientY >= mm.my &&
        clientY <= mm.my + mm.mh
      ) {
        const wx = ((clientX - mm.mx) / mm.mw) * MAP_WIDTH;
        const wy = ((clientY - mm.my) / mm.mh) * MAP_HEIGHT;
        renderer.setCamera(wx, wy);
        return true;
      }
      return false;
    };

    canvas.addEventListener('mousedown', (e) => {
      if (!isSpectatorMode) return;
      if (tryMiniMapJump(e.clientX, e.clientY)) return;
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
    });
    window.addEventListener('mousemove', (e) => {
      if (!isSpectatorMode || !dragging) return;
      renderer.panCamera(lastX - e.clientX, lastY - e.clientY);
      lastX = e.clientX;
      lastY = e.clientY;
    });
    window.addEventListener('mouseup', () => {
      dragging = false;
    });

    canvas.addEventListener(
      'wheel',
      (e) => {
        if (!isSpectatorMode) return;
        e.preventDefault();
        renderer.setZoom(renderer.zoom + (e.deltaY < 0 ? 0.1 : -0.1));
        updateZoomLabel();
      },
      { passive: false }
    );

    // Touch drag pan on mobile/tablet
    canvas.addEventListener('touchstart', (e) => {
      if (!isSpectatorMode || e.touches.length !== 1) return;
      const t = e.touches[0];
      if (tryMiniMapJump(t.clientX, t.clientY)) return;
      dragging = true;
      lastX = t.clientX;
      lastY = t.clientY;
    });
    canvas.addEventListener(
      'touchmove',
      (e) => {
        if (!isSpectatorMode || !dragging || e.touches.length !== 1) return;
        e.preventDefault();
        const t = e.touches[0];
        renderer.panCamera(lastX - t.clientX, lastY - t.clientY);
        lastX = t.clientX;
        lastY = t.clientY;
      },
      { passive: false }
    );
    canvas.addEventListener('touchend', () => {
      dragging = false;
    });

    // Smooth WASD / Arrow keys panning in Spectator Mode
    const specKeys = new Set<string>();
    window.addEventListener('keydown', (e) => {
      if (isSpectatorMode) specKeys.add(e.code);
    });
    window.addEventListener('keyup', (e) => {
      specKeys.delete(e.code);
    });
    window.setInterval(() => {
      if (!isSpectatorMode || isTypingOrModalOpen()) return;
      let dx = 0;
      let dy = 0;
      if (specKeys.has('KeyW') || specKeys.has('ArrowUp')) dy -= 1;
      if (specKeys.has('KeyS') || specKeys.has('ArrowDown')) dy += 1;
      if (specKeys.has('KeyA') || specKeys.has('ArrowLeft')) dx -= 1;
      if (specKeys.has('KeyD') || specKeys.has('ArrowRight')) dx += 1;
      if (dx !== 0 || dy !== 0) {
        renderer.panCamera(dx * 16, dy * 16);
      }
    }, 16);

    showToast('👁️ Đã vào chế độ Chỉ Xem — Kéo màn hình, WASD hoặc bấm Mini-map để di chuyển!');
  });
}

function loop(): void {
  renderer.render(latestSnapshot, localPlayerId);
  window.requestAnimationFrame(loop);
}
window.requestAnimationFrame(loop);

initSpectatorMode();
