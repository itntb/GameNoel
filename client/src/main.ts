import { io, type Socket } from 'socket.io-client';
import {
  CENTER_TREE,
  COSMETIC_ITEMS,
  COSMETIC_SLOT_LABELS,
  MAP_ZONES,
  PLAZA_GIFT_INTERACT_RADIUS,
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

const socket: Socket<ServerToClientEvents, ClientToServerEvents> = io({
  transports: ['websocket', 'polling'],
  reconnection: true,
  reconnectionAttempts: Infinity,
  reconnectionDelay: 700,
  reconnectionDelayMax: 3000,
});
const audio = new AudioManager();
const canvas = document.getElementById('gameCanvas') as HTMLCanvasElement;
const renderer = new Renderer(canvas);

let localPlayerId = '';
let joinedVillage = false;
let joinedPlayerName = '';
let isSpectatorMode = false;
let selectedSkin: CharacterSkin = 'santa';
let wakeLockSentinel: { release: () => Promise<void> } | null = null;
let rejoiningInFlight = false;

async function requestScreenWakeLock(): Promise<void> {
  try {
    const nav = navigator as Navigator & {
      wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
    };
    if (!nav.wakeLock || document.visibilityState !== 'visible') return;
    wakeLockSentinel = await nav.wakeLock.request('screen');
  } catch {
    // Wake Lock not supported or blocked by battery saver — auto-reconnect still handles sleep cleanly
  }
}
let latestSnapshot: RoomSnapshot | null = null;
let nearSecretChest = false;
let nearPlazaGiftBoxId: string | null = null;
let activeGiftBoxId: string | null = null;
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
const liveTop5Podium = document.getElementById('liveTop5Podium')!;
const liveLeaderboardBody = document.getElementById('liveLeaderboardBody')!;

const matchResultModal = document.getElementById('matchResultModal')!;
const matchWinnerTitle = document.getElementById('matchWinnerTitle')!;
const finalRedScore = document.getElementById('finalRedScore')!;
const finalBlueScore = document.getElementById('finalBlueScore')!;
const matchTop5Title = document.getElementById('matchTop5Title')!;
const matchTop5Podium = document.getElementById('matchTop5Podium')!;
const mvpSection = document.getElementById('mvpSection')!;
const standingsBody = document.getElementById('standingsBody')!;

const toastEl = document.getElementById('toast')!;
let toastTimer: number | null = null;
let chatPinnedOpen = false;
let chatAutoHideTimer: number | null = null;

function openChatPanel(pin: boolean): void {
  chatPanel.classList.remove('chat-collapsed');
  if (pin) {
    chatPinnedOpen = true;
    if (chatAutoHideTimer) {
      window.clearTimeout(chatAutoHideTimer);
      chatAutoHideTimer = null;
    }
  } else if (!chatPinnedOpen) {
    scheduleChatAutoHide();
  }
}

function closeChatPanel(): void {
  chatPinnedOpen = false;
  if (chatAutoHideTimer) {
    window.clearTimeout(chatAutoHideTimer);
    chatAutoHideTimer = null;
  }
  chatPanel.classList.add('chat-collapsed');
}

function scheduleChatAutoHide(): void {
  if (chatAutoHideTimer) window.clearTimeout(chatAutoHideTimer);
  chatAutoHideTimer = window.setTimeout(() => {
    chatAutoHideTimer = null;
    if (!chatPinnedOpen && document.activeElement !== chatInput) {
      chatPanel.classList.add('chat-collapsed');
    }
  }, 10000);
}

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

function showToast(msg: string, durationMs = 2800): void {
  toastEl.textContent = msg;
  toastEl.classList.remove('hidden');
  if (toastTimer) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toastEl.classList.add('hidden'), durationMs);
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
    if (nearSecretChest && nearPlazaGiftBoxId && latestSnapshot?.mode === 'plaza') {
      openGiftDrawModal(nearPlazaGiftBoxId);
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
    openChatPanel(true);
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
    joinedPlayerName = name;
    localStorage.setItem('noel_player_name', name);

    lobbyOverlay.classList.add('hidden');
    hud.classList.remove('hidden');
    audio.playChime(false);
    void requestScreenWakeLock();
    showToast(`🎄 Chào mừng ${name} đến Làng Tuyết Nutribiz!`);
  });
}

document.getElementById('joinVillageBtn')!.addEventListener('click', joinVillage);
playerNameInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') joinVillage();
});

// --- Chat & Emote Toggles ---
document.getElementById('toggleChatMobileBtn')!.addEventListener('click', () => {
  emotePanel.classList.remove('mobile-open');
  if (chatPanel.classList.contains('chat-collapsed')) {
    openChatPanel(true);
  } else {
    closeChatPanel();
  }
});
document.getElementById('toggleEmoteMobileBtn')!.addEventListener('click', () => {
  emotePanel.classList.toggle('mobile-open');
});

// --- HUD Controls ---
const fullscreenBtn = document.getElementById('fullscreenBtn') as HTMLButtonElement | null;
if (fullscreenBtn) {
  let pseudoFullscreen = false;

  const doc = document as Document & {
    webkitFullscreenElement?: Element;
    mozFullScreenElement?: Element;
    msFullscreenElement?: Element;
    webkitExitFullscreen?: () => Promise<void> | void;
    mozCancelFullScreen?: () => Promise<void> | void;
    msExitFullscreen?: () => Promise<void> | void;
  };
  const root = document.documentElement as HTMLElement & {
    webkitRequestFullscreen?: () => Promise<void> | void;
    mozRequestFullScreen?: () => Promise<void> | void;
    msRequestFullscreen?: () => Promise<void> | void;
  };

  const isNativeFullscreen = () =>
    Boolean(
      doc.fullscreenElement ||
        doc.webkitFullscreenElement ||
        doc.mozFullScreenElement ||
        doc.msFullscreenElement
    );

  const syncFullscreenIcon = () => {
    const active = isNativeFullscreen() || pseudoFullscreen;
    fullscreenBtn.textContent = active ? '🗗' : '⛶';
    document.body.classList.toggle('immersive-fullscreen', active);
  };

  const togglePseudoFullscreen = () => {
    pseudoFullscreen = !pseudoFullscreen;
    syncFullscreenIcon();
    if (pseudoFullscreen) {
      closeChatPanel();
      emotePanel.classList.remove('mobile-open');
      // Try scrolling 1px to trigger Safari's toolbar collapse when possible
      window.setTimeout(() => window.scrollTo(0, 1), 60);
      const isIOS = /iPhone|iPad|iPod/i.test(navigator.userAgent);
      if (isIOS) {
        showToast(
          '📱 iPhone Safari: Chạm biểu tượng thanh địa chỉ → chọn "Ẩn thanh công cụ" (Hide Toolbar) để full 100% nhé!',
          5200
        );
      }
    }
    window.dispatchEvent(new Event('resize'));
  };

  fullscreenBtn.addEventListener('click', async () => {
    try {
      if (isNativeFullscreen()) {
        if (doc.exitFullscreen) await doc.exitFullscreen();
        else if (doc.webkitExitFullscreen) await doc.webkitExitFullscreen();
        else if (doc.mozCancelFullScreen) await doc.mozCancelFullScreen();
        else if (doc.msExitFullscreen) await doc.msExitFullscreen();
        pseudoFullscreen = false;
        syncFullscreenIcon();
        return;
      }

      if (pseudoFullscreen) {
        togglePseudoFullscreen();
        return;
      }

      if (root.requestFullscreen) {
        await root.requestFullscreen();
        syncFullscreenIcon();
      } else if (root.webkitRequestFullscreen) {
        await root.webkitRequestFullscreen();
        syncFullscreenIcon();
      } else if (root.mozRequestFullScreen) {
        await root.mozRequestFullScreen();
        syncFullscreenIcon();
      } else if (root.msRequestFullscreen) {
        await root.msRequestFullscreen();
        syncFullscreenIcon();
      } else {
        // Fallback for iOS Safari (which blocks Web Fullscreen API): activate immersive full-viewport mode directly
        togglePseudoFullscreen();
      }
    } catch {
      togglePseudoFullscreen();
    }
  });

  document.addEventListener('fullscreenchange', syncFullscreenIcon);
  document.addEventListener('webkitfullscreenchange', syncFullscreenIcon);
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
  if (nearSecretChest && nearPlazaGiftBoxId && latestSnapshot?.mode === 'plaza') {
    openGiftDrawModal(nearPlazaGiftBoxId);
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
  chatPinnedOpen = false;
  scheduleChatAutoHide();
});

chatInput.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    chatInput.blur();
    closeChatPanel();
  }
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

function closeQuizModal(): void {
  quizModal.classList.add('hidden');
  if (activeQuizToken) {
    activeQuizToken = '';
    socket.emit('player:quiz_cancel');
  }
}

document.getElementById('closeQuizBtn')!.addEventListener('click', closeQuizModal);
quizModal.addEventListener('click', (e) => {
  if (e.target === quizModal) closeQuizModal();
});

// --- Live Leaderboard Modal ---
function renderPodiumHtml(
  topList: { name: string; score: number; hits: number; thaws: number; ornamentsHung: number }[]
): string {
  if (topList.length === 0) {
    return '<div style="grid-column:1/-1;text-align:center;color:#94a3b8;padding:12px">Chưa có người chơi hợp lệ ghi điểm.</div>';
  }
  const medals = ['🥇', '🥈', '🥉', '🏅', '🏅'];
  const labels = ['Hạng 1', 'Hạng 2', 'Hạng 3', 'Hạng 4', 'Hạng 5'];
  // Visual podium order: #2 left, #1 center, #3 right for 3 players; sequential 1..5 otherwise
  const order = topList.length === 3 ? [1, 0, 2] : topList.map((_, i) => i);
  return order
    .map((idx) => {
      const p = topList[idx];
      return `
        <div class="podium-card rank-${idx + 1}">
          <div class="podium-medal">${medals[idx] ?? '🏅'}</div>
          <div style="font-size:11px;color:#cbd5e1;font-weight:700">${labels[idx] ?? `Hạng ${idx + 1}`}</div>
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
  const prevWinnerKeys = new Set(
    (latestSnapshot.previousArenaWinners || []).map((n) => n.trim().toLowerCase())
  );
  const humans = latestSnapshot.players
    .filter((p) => !p.isBot)
    .map((p) => ({
      name: p.name,
      hits: p.hits,
      thaws: p.thaws,
      ornamentsHung: p.ornamentsHung,
      score: p.hits * 10 + p.thaws * 15 + p.ornamentsHung * 10,
      alreadyWonPreviously: prevWinnerKeys.has(p.name.trim().toLowerCase()),
    }))
    .sort((a, b) => b.score - a.score || b.hits - a.hits || b.ornamentsHung - a.ornamentsHung);

  const eligibleTop5 = humans.filter((h) => !h.alreadyWonPreviously).slice(0, 5);
  liveTop5Podium.innerHTML = renderPodiumHtml(eligibleTop5);
  liveLeaderboardBody.innerHTML = humans
    .map(
      (p, i) => `
      <tr>
        <td><strong>${i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `#${i + 1}`}</strong></td>
        <td><strong>${escapeHtml(p.name)}</strong>${p.alreadyWonPreviously ? '<span class="won-badge">✅ Đã thắng lượt trước</span>' : ''}</td>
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
leaderboardModal.addEventListener('click', (e) => {
  if (e.target === leaderboardModal) leaderboardModal.classList.add('hidden');
});

// --- Match Result Actions (Only Return to Plaza, no replay) ---
document.getElementById('backToPlazaBtn')!.addEventListener('click', () => {
  matchResultModal.classList.add('hidden');
  socket.emit('room:return_to_plaza');
});

// --- Christmas Gift Box Modal (Wish + 50% Cosmetic Drop) ---
function openGiftDrawModal(giftBoxId?: string | null): void {
  activeGiftBoxId = giftBoxId ?? nearPlazaGiftBoxId;
  giftDrawError.classList.add('hidden');
  giftDrawChoiceView.classList.remove('hidden');
  giftDrawResultView.classList.add('hidden');
  giftDrawModal.classList.remove('hidden');
}

document.getElementById('closeGiftDrawBtn')!.addEventListener('click', () => {
  giftDrawModal.classList.add('hidden');
});
document.getElementById('drawDoneBtn')!.addEventListener('click', () => {
  giftDrawModal.classList.add('hidden');
});
giftDrawModal.addEventListener('click', (e) => {
  if (e.target === giftDrawModal) giftDrawModal.classList.add('hidden');
});

document.getElementById('openMysteryGiftBtn')!.addEventListener('click', () => {
  giftDrawError.classList.add('hidden');
  socket.emit('player:open_gift', { giftBoxId: activeGiftBoxId ?? undefined }, (res) => {
    if (!res.ok) {
      giftDrawError.textContent = res.error || 'Không thể mở hộp quà.';
      giftDrawError.classList.remove('hidden');
      return;
    }

    giftDrawChoiceView.classList.add('hidden');
    giftDrawResultView.classList.remove('hidden');
    resultWishText.textContent = res.wish || '';

    if (res.realPrize) {
      lastUnlockedCosmeticId = null;
      resultGiftBadge.classList.remove('hidden');
      resultCosmeticSlot.textContent = `🎉 CHÚC MỪNG TRÚNG QUÀ BÍ MẬT BTC (#${res.realPrize.prizeIndex}/${res.realPrize.totalPrizes})`;
      resultGiftNumber.textContent = `🎅 MÃ: ${res.realPrize.claimCode}`;
      resultParticipantTag.textContent =
        '📸 Chụp ảnh màn hình này & liên hệ Ông Già Noel (Ban Tổ Chức) bên ngoài để bốc quà bí mật của bạn nhé!';
      quickEquipBtn.classList.add('hidden');
      audio.playChime(true);
    } else if (res.cosmetic) {
      lastUnlockedCosmeticId = res.cosmetic.id;
      resultGiftBadge.classList.remove('hidden');
      resultCosmeticSlot.textContent = res.isDuplicate
        ? `${COSMETIC_SLOT_LABELS[res.cosmetic.slot]} • ĐÃ CÓ TRONG GIỎ ĐỒ`
        : `✨ PHỤ KIỆN MỚI • ${COSMETIC_SLOT_LABELS[res.cosmetic.slot]}`;
      resultGiftNumber.textContent = `${res.cosmetic.emoji} ${res.cosmetic.name}`;
      resultParticipantTag.textContent = res.cosmetic.desc;
      quickEquipBtn.classList.remove('hidden');
      quickEquipBtn.textContent = '✨ Mặc Lên Ngay!';
      quickEquipBtn.disabled = false;
      audio.playChime(true);
    } else {
      lastUnlockedCosmeticId = null;
      resultGiftBadge.classList.add('hidden');
      quickEquipBtn.classList.add('hidden');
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
wardrobeModal.addEventListener('click', (e) => {
  if (e.target === wardrobeModal) wardrobeModal.classList.add('hidden');
});
document.getElementById('unequipAllBtn')!.addEventListener('click', () => {
  socket.emit('player:unequip_all');
  audio.playSplat();
});

// --- Socket.IO Listeners & Mobile Sleep/Wake Auto-Recovery ---
function attemptAutoRejoin(): void {
  if (rejoiningInFlight || !socket.connected) return;

  if (isSpectatorMode) {
    const pin = sessionStorage.getItem('noel_admin_spectator_pin') || '';
    if (!pin) return;
    rejoiningInFlight = true;
    socket.emit('admin:spectate', { pin }, () => {
      rejoiningInFlight = false;
    });
    return;
  }

  if (joinedVillage && joinedPlayerName && socket.id && socket.id !== localPlayerId) {
    rejoiningInFlight = true;
    socket.emit('room:join', { name: joinedPlayerName, skin: selectedSkin }, (ack) => {
      rejoiningInFlight = false;
      if (ack.ok && ack.playerId) {
        localPlayerId = ack.playerId;
        lastSentDx = 0;
        lastSentDy = 0;
        inputManager.reset();
        renderer.resetClock();
        showToast('🔄 Đã tự động kết nối lại Ngôi Làng!');
      }
    });
  }
}

socket.on('connect', () => {
  attemptAutoRejoin();
});

socket.on('disconnect', () => {
  inputManager.reset();
  if (joinedVillage && document.visibilityState === 'visible') {
    showToast('📡 Mất kết nối tạm thời — Đang tự động kết nối lại...');
  }
});

const handleWakeFromSleep = () => {
  if (document.visibilityState !== 'visible') return;
  inputManager.reset();
  renderer.resetClock();
  window.dispatchEvent(new Event('resize'));
  if (joinedVillage) {
    void requestScreenWakeLock();
  }
  if (!socket.connected) {
    socket.connect();
  } else {
    attemptAutoRejoin();
  }
};

document.addEventListener('visibilitychange', handleWakeFromSleep);
window.addEventListener('pageshow', handleWakeFromSleep);
window.addEventListener('focus', handleWakeFromSleep);
window.addEventListener('online', handleWakeFromSleep);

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

  // Reveal chat panel for 10s whenever a player chats (keep hidden on join/system notices by default)
  if (!msg.isSystem && (joinedVillage || isSpectatorMode)) {
    openChatPanel(false);
  }
});

socket.on('room:firework', (ev) => {
  renderer.spawnFirework(ev);
  const cam = renderer.getCameraPos();
  if (Math.hypot(ev.x - cam.x, ev.y - cam.y) <= 1050) {
    audio.playFirework();
  }
});

socket.on('room:effect', (ev) => {
  renderer.spawnEffect(ev);
  const cam = renderer.getCameraPos();
  const nearCam = Math.hypot(ev.x - cam.x, ev.y - cam.y) <= 950;
  if (!nearCam && ev.kind !== 'secret_draw') return;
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

// Dirty-checking cache to avoid redundant DOM writes 10 times/sec
const hudCache = {
  playerCount: -1,
  mode: '',
  zoneLabel: '',
  treeLevel: -1,
  treeText: '',
  treePct: '',
  carrying: false,
  wardrobeKey: '',
  interactHtml: '',
  redScore: -1,
  blueScore: -1,
  timer: '',
  powerups: '',
  lastLeaderboardRefresh: 0,
};

function updateHud(s: RoomSnapshot): void {
  if (s.config) {
    audio.setGlobalAudio(s.config.audioMuted, s.config.audioVolume);
  }
  if (hudCache.playerCount !== s.players.length) {
    hudCache.playerCount = s.players.length;
    hudPlayerCount.textContent = `👥 ${s.players.length}`;
  }

  const isPlaza = s.mode === 'plaza';
  if (hudCache.mode !== s.mode) {
    hudCache.mode = s.mode;
    hudModeBadge.textContent = isPlaza ? '🎄 Quảng Trường' : '❄️ Đại Chiến';
    hudModeBadge.className = `mode-badge ${isPlaza ? 'mode-plaza' : 'mode-arena'}`;
    plazaBanner.classList.toggle('hidden', !isPlaza);
    arenaBanner.classList.toggle('hidden', isPlaza);
  }

  const me = s.players.find((p) => p.id === localPlayerId);
  if (me) {
    const z = detectCurrentZone(me.x, me.y);
    if (hudCache.zoneLabel !== z.label) {
      hudCache.zoneLabel = z.label;
      hudZoneBadge.textContent = `📍 ${z.label}`;
    }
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
    if (hudCache.treeLevel !== s.treeLevel) {
      hudCache.treeLevel = s.treeLevel;
      hudTreeLevel.textContent = String(s.treeLevel);
    }
    const treeText = `${s.treeProgress}/${s.treeTarget}`;
    if (hudCache.treeText !== treeText) {
      hudCache.treeText = treeText;
      hudTreeText.textContent = treeText;
      const pct = `${Math.min(100, (s.treeProgress / s.treeTarget) * 100)}%`;
      if (hudCache.treePct !== pct) {
        hudCache.treePct = pct;
        hudTreeBar.style.width = pct;
      }
    }
    const carrying = Boolean(me?.carryingOrnament);
    if (hudCache.carrying !== carrying) {
      hudCache.carrying = carrying;
      carryIndicator.classList.toggle('hidden', !carrying);
    }

    if (me) {
      const invLen = me.inventory?.length ?? 0;
      const wKey = `${invLen}|${me.equipped?.eyewear ?? ''}|${me.equipped?.head ?? ''}|${me.equipped?.back ?? ''}|${me.equipped?.aura ?? ''}`;
      if (hudCache.wardrobeKey !== wKey) {
        hudCache.wardrobeKey = wKey;
        hudWardrobeCount.textContent = String(invLen);
        if (!wardrobeModal.classList.contains('hidden')) {
          renderWardrobe();
        }
      }

      const nearbyChest = (s.plazaGiftBoxes || []).find(
        (c) => Math.hypot(me.x - c.x, me.y - c.y) <= PLAZA_GIFT_INTERACT_RADIUS
      );
      nearSecretChest = Boolean(nearbyChest);
      nearPlazaGiftBoxId = nearbyChest ? nearbyChest.id : null;
      nearTreeToHang =
        Boolean(me.carryingOrnament) &&
        Math.hypot(me.x - CENTER_TREE.x, me.y - CENTER_TREE.y) <= CENTER_TREE.r + 80;

      const nextPrompt = nearbyChest
        ? `Nhấn <strong>E</strong> hoặc chạm mở <strong>${escapeHtml(nearbyChest.label || '🎁 Hộp Quà Bí Mật')}</strong>`
        : nearTreeToHang
        ? 'Nhấn <strong>E</strong> để treo đồ lên 🎄 <strong>Cây Thông</strong>'
        : '';
      if (hudCache.interactHtml !== nextPrompt) {
        hudCache.interactHtml = nextPrompt;
        if (nextPrompt) {
          interactPrompt.innerHTML = nextPrompt;
          interactPrompt.classList.remove('hidden');
        } else {
          interactPrompt.classList.add('hidden');
        }
      }
    }
  } else {
    nearSecretChest = false;
    nearPlazaGiftBoxId = null;
    if (hudCache.interactHtml !== '') {
      hudCache.interactHtml = '';
      interactPrompt.classList.add('hidden');
    }
    if (hudCache.redScore !== s.redScore) {
      hudCache.redScore = s.redScore;
      hudRedScore.textContent = String(s.redScore);
    }
    if (hudCache.blueScore !== s.blueScore) {
      hudCache.blueScore = s.blueScore;
      hudBlueScore.textContent = String(s.blueScore);
    }
    const mins = Math.floor(s.timeLeft / 60);
    const secs = s.timeLeft % 60;
    const timerStr = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    if (hudCache.timer !== timerStr) {
      hudCache.timer = timerStr;
      hudTimer.textContent = timerStr;
    }

    const chips: string[] = [];
    if (me) {
      if (me.hasShield) chips.push('🛡️');
      if (me.megaAmmo > 0) chips.push(`❄️x${me.megaAmmo}`);
      if (me.speedBoostUntil > s.serverTime) chips.push('⚡');
      if (me.tripleUntil > s.serverTime) chips.push('🎄3x');
    }
    const powerKey = chips.join('|');
    if (hudCache.powerups !== powerKey) {
      hudCache.powerups = powerKey;
      powerupBar.innerHTML = chips.map((c) => `<span class="powerup-chip">${c}</span>`).join('');
    }
  }

  if (!leaderboardModal.classList.contains('hidden')) {
    const nowPerf = performance.now();
    if (nowPerf - hudCache.lastLeaderboardRefresh >= 500) {
      hudCache.lastLeaderboardRefresh = nowPerf;
      refreshLiveLeaderboard();
    }
  }

  if (s.mode === 'arena' && s.matchResult) {
    const sig = `${s.matchResult.roundNumber}-${s.redScore}-${s.blueScore}-${s.matchResult.winner}`;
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

  matchTop5Title.textContent = `🎁 BỤC VINH QUANG TOP 5 TRAO QUÀ — LƯỢT ${res.roundNumber || 1}`;
  matchTop5Podium.innerHTML = renderPodiumHtml(res.top5);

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
        <td>${escapeHtml(st.name)}${st.isBot ? ' 🤖' : ''}${st.alreadyWonPreviously ? '<span class="won-badge">✅ Đã thắng lượt trước</span>' : ''}</td>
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

    // Mouse/Touch Drag to pan smoothly in Spectator Mode
    let dragging = false;
    let lastX = 0;
    let lastY = 0;

    canvas.addEventListener('mousedown', (e) => {
      if (!isSpectatorMode) return;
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

    showToast('👁️ Đã vào chế độ Chỉ Xem — Kéo màn hình, WASD hoặc bấm 9 khu vực bên dưới để xem!');
  });
}

function loop(): void {
  if (document.visibilityState === 'visible') {
    renderer.render(latestSnapshot, localPlayerId);
  }
  window.requestAnimationFrame(loop);
}
window.requestAnimationFrame(loop);

initSpectatorMode();
