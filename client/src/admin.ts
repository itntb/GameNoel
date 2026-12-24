import { io, type Socket } from 'socket.io-client';
import QRCode from 'qrcode';
import type {
  ChatMessage,
  ClientToServerEvents,
  GameConfig,
  ServerToClientEvents,
} from '@shared/types';

const socket: Socket<ServerToClientEvents, ClientToServerEvents> = io({
  transports: ['websocket', 'polling'],
  reconnection: true,
  reconnectionAttempts: Infinity,
  reconnectionDelay: 700,
  reconnectionDelayMax: 3000,
});

let adminPin = '';
let configLoaded = false;

const adminGate = document.getElementById('adminGate')!;
const adminApp = document.getElementById('adminApp')!;
const gatePinInput = document.getElementById('gatePinInput') as HTMLInputElement;
const gateError = document.getElementById('gateError')!;

const statMode = document.getElementById('statMode')!;
const statPlayers = document.getElementById('statPlayers')!;
const statBots = document.getElementById('statBots')!;
const statArena = document.getElementById('statArena')!;
const treeStatLabel = document.getElementById('treeStatLabel')!;
const adminTop5 = document.getElementById('adminTop5')!;
const prevWinnersBar = document.getElementById('prevWinnersBar')!;
const realPrizeCount = document.getElementById('realPrizeCount')!;
const realPrizeList = document.getElementById('realPrizeList')!;
const adminChatLog = document.getElementById('adminChatLog')!;
const announceForm = document.getElementById('announceForm') as HTMLFormElement;
const announceInput = document.getElementById('announceInput') as HTMLInputElement;

const cfgArenaSec = document.getElementById('cfgArenaSec') as HTMLInputElement;
const cfgFreezeSec = document.getElementById('cfgFreezeSec') as HTMLInputElement;
const cfgTreeTarget = document.getElementById('cfgTreeTarget') as HTMLInputElement;
const cfgAudioMuted = document.getElementById('cfgAudioMuted') as HTMLInputElement;
const cfgAudioVol = document.getElementById('cfgAudioVol') as HTMLInputElement;
const cfgVolText = document.getElementById('cfgVolText')!;

const qrUrlInput = document.getElementById('qrUrlInput') as HTMLInputElement;
const adminQrCanvas = document.getElementById('adminQrCanvas') as HTMLCanvasElement;
const bigQrModal = document.getElementById('bigQrModal')!;
const bigQrCanvas = document.getElementById('bigQrCanvas') as HTMLCanvasElement;
const bigQrUrlLabel = document.getElementById('bigQrUrlLabel')!;

const adminToast = document.getElementById('adminToast')!;
let toastTimer: number | null = null;

function showToast(msg: string): void {
  adminToast.textContent = msg;
  adminToast.classList.remove('hidden');
  if (toastTimer) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => adminToast.classList.add('hidden'), 2600);
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// --- QR Code Helpers ---
async function renderQrCodes(): Promise<void> {
  const url = qrUrlInput.value.trim() || window.location.origin;
  bigQrUrlLabel.textContent = url;
  try {
    await QRCode.toCanvas(adminQrCanvas, url, { width: 96, margin: 1 });
    await QRCode.toCanvas(bigQrCanvas, url, { width: 290, margin: 1 });
  } catch {
    showToast('Không thể tạo mã QR.');
  }
}

qrUrlInput.value = window.location.origin;

// --- Admin Login & Spectate ---
async function loginAdmin(): Promise<void> {
  const pin = gatePinInput.value.trim();
  gateError.classList.add('hidden');
  if (!pin) {
    gateError.textContent = 'Vui lòng nhập mã PIN quản trị.';
    gateError.classList.remove('hidden');
    return;
  }

  socket.emit('admin:spectate', { pin }, async (ack) => {
    if (!ack.ok) {
      gateError.textContent = ack.error || 'Sai mã PIN quản trị.';
      gateError.classList.remove('hidden');
      return;
    }

    adminPin = pin;
    adminGate.classList.add('hidden');
    adminApp.classList.remove('hidden');
    await Promise.all([loadConfig(), renderQrCodes()]);
    showToast('👑 Đã kết nối màn hình Quản Trị Viên!');
  });
}

document.getElementById('gateUnlockBtn')!.addEventListener('click', loginAdmin);
gatePinInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') loginAdmin();
});

// --- Mode & Bot Controls ---
async function adminPost(url: string, body?: unknown): Promise<{ ok: boolean; error?: string; config?: GameConfig }> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-admin-pin': adminPin },
    body: body ? JSON.stringify(body) : undefined,
  });
  return (await res.json()) as { ok: boolean; error?: string; config?: GameConfig };
}

document.getElementById('btnModePlaza')!.addEventListener('click', async () => {
  const r = await adminPost('/api/admin/mode', { mode: 'plaza' });
  if (r.ok) showToast('🎄 Đã chuyển toàn phòng sang Quảng Trường Noel!');
});

document.getElementById('btnModeArena')!.addEventListener('click', async () => {
  const r = await adminPost('/api/admin/mode', { mode: 'arena' });
  if (r.ok) showToast('❄️ Đã bắt đầu Đại Chiến Ném Tuyết!');
});

document.getElementById('btnAddBot')!.addEventListener('click', async () => {
  const r = await adminPost('/api/admin/bot', { action: 'add' });
  showToast(r.ok ? '🤖 Đã thêm 1 Bot Tuyết!' : r.error || 'Không thể thêm Bot.');
});

document.getElementById('btnRemoveBot')!.addEventListener('click', async () => {
  const r = await adminPost('/api/admin/bot', { action: 'remove' });
  showToast(r.ok ? '🤖 Đã xóa 1 Bot Tuyết.' : r.error || 'Không có Bot nào.');
});

// --- Config & Audio ---
async function loadConfig(): Promise<void> {
  const res = await fetch('/api/admin/config', { headers: { 'x-admin-pin': adminPin } });
  const data = (await res.json()) as { ok: boolean; config?: GameConfig };
  if (data.ok && data.config) {
    cfgArenaSec.value = String(data.config.arenaDurationSeconds);
    cfgFreezeSec.value = String(data.config.freezeDurationSeconds);
    cfgTreeTarget.value = String(data.config.treeTargetOrnaments);
    cfgAudioMuted.checked = data.config.audioMuted;
    const volPct = Math.round(data.config.audioVolume * 100);
    cfgAudioVol.value = String(volPct);
    cfgVolText.textContent = `${volPct}%`;
    configLoaded = true;
  }
}

cfgAudioVol.addEventListener('input', () => {
  cfgVolText.textContent = `${cfgAudioVol.value}%`;
});

document.getElementById('btnSaveConfig')!.addEventListener('click', async () => {
  const payload: Partial<GameConfig> = {
    arenaDurationSeconds: Number(cfgArenaSec.value) || 150,
    freezeDurationSeconds: Number(cfgFreezeSec.value) || 15,
    treeTargetOrnaments: Number(cfgTreeTarget.value) || 25,
    audioMuted: cfgAudioMuted.checked,
    audioVolume: (Number(cfgAudioVol.value) || 0) / 100,
  };
  const r = await adminPost('/api/admin/config', payload);
  if (r.ok) showToast('💾 Đã áp dụng cấu hình game & âm thanh toàn phòng!');
});

// --- Announcements ---
announceForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const text = announceInput.value.trim();
  if (!text) return;
  const r = await adminPost('/api/admin/announce', { text });
  if (r.ok) {
    announceInput.value = '';
    showToast('📢 Đã phát thông báo tới toàn bộ người chơi!');
  }
});

// --- QR Code Buttons ---
document.getElementById('btnUpdateQr')!.addEventListener('click', () => {
  renderQrCodes();
  showToast('📱 Đã cập nhật mã QR!');
});
document.getElementById('btnCopyQr')!.addEventListener('click', () => {
  navigator.clipboard?.writeText(qrUrlInput.value.trim()).catch(() => {});
  showToast('📋 Đã copy đường dẫn game!');
});
document.getElementById('openSpectatorViewBtn')!.addEventListener('click', () => {
  sessionStorage.setItem('noel_admin_spectator_pin', adminPin);
  window.open('/?spectator=1', '_blank');
});

document.getElementById('openBigQrBtn')!.addEventListener('click', () => {
  renderQrCodes();
  bigQrModal.classList.remove('hidden');
});
document.getElementById('closeBigQrBtn')!.addEventListener('click', () => {
  bigQrModal.classList.add('hidden');
});

document.getElementById('btnResetRealPrizes')!.addEventListener('click', async () => {
  if (!window.confirm('Reset lại danh sách trúng quà bí mật thực tế về 0?')) return;
  const r = await adminPost('/api/admin/reset-real-prizes');
  if (r.ok) showToast('🔄 Đã reset danh sách trúng quà bí mật thực tế về 0!');
});

document.getElementById('btnResetArenaWinners')!.addEventListener('click', async () => {
  if (!window.confirm('Xóa danh sách người chơi đã thắng Top 5 ở các lượt Đại Chiến trước?')) return;
  const r = await adminPost('/api/admin/reset-arena-winners');
  if (r.ok) showToast('🔄 Đã reset danh sách người thắng Top 5 các lượt trước!');
});

// --- Socket.IO Spectator Listeners (throttled DOM updates for 50-player rooms) ---
socket.on('connect', () => {
  if (adminPin) {
    socket.emit('admin:spectate', { pin: adminPin }, () => {});
  }
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && adminPin && !socket.connected) {
    socket.connect();
  }
});

let lastAdminUiUpdate = 0;
socket.on('room:state', (s) => {
  const nowPerf = performance.now();
  if (nowPerf - lastAdminUiUpdate < 350) return;
  lastAdminUiUpdate = nowPerf;
  const humans = s.players.filter((p) => !p.isBot);

  // Update unlimited real-life organizer prizes list + dynamic drop rate by treeLevel
  const winners = s.realPrizeWinners || [];
  const dropPct = Math.min(100, 10 + Math.max(0, (s.treeLevel || 1) - 1) * 20);
  realPrizeCount.textContent = `${winners.length} suất • Tỷ lệ ${dropPct}%`;
  if (winners.length === 0) {
    realPrizeList.innerHTML = `<div style="color:#94a3b8;font-style:italic">Chưa có ai trúng quà bí mật thực tế (Cây Thông Lv.${s.treeLevel || 1} — tỷ lệ hiện tại ${dropPct}%, không giới hạn số lượng).</div>`;
  } else {
    realPrizeList.innerHTML = winners
      .map(
        (w) =>
          `<div>🎉 <strong>#${String(w.prizeIndex).padStart(2, '0')}</strong> — <strong style="color:#ffd166">${escapeHtml(w.winnerName)}</strong> • Mã: <code>${escapeHtml(w.claimCode)}</code> <span style="color:#94a3b8">(${escapeHtml(w.wonAt)})</span></div>`
      )
      .join('');
  }
  const bots = s.players.filter((p) => p.isBot);

  statMode.textContent = s.mode === 'plaza' ? '🎄 Quảng Trường' : '❄️ Đại Chiến';
  statMode.className = `pill ${s.mode === 'plaza' ? 'pill-green' : 'pill-red'}`;
  statPlayers.textContent = `👥 ${humans.length} người chơi`;
  statBots.textContent = `🤖 ${bots.length} Bot`;
  treeStatLabel.textContent = `🎄 Cây Thông Lv.${s.treeLevel} (${s.treeProgress}/${s.treeTarget})`;

  if (s.mode === 'arena') {
    const mins = Math.floor(s.timeLeft / 60);
    const secs = s.timeLeft % 60;
    statArena.textContent = `🔴 ${s.redScore} — ${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')} — ${s.blueScore} 🔵`;
    statArena.classList.remove('hidden');
  } else {
    statArena.classList.add('hidden');
  }

  if (!configLoaded && s.config) {
    cfgArenaSec.value = String(s.config.arenaDurationSeconds);
    cfgFreezeSec.value = String(s.config.freezeDurationSeconds);
    cfgTreeTarget.value = String(s.config.treeTargetOrnaments);
    cfgAudioMuted.checked = s.config.audioMuted;
    cfgAudioVol.value = String(Math.round(s.config.audioVolume * 100));
    cfgVolText.textContent = `${cfgAudioVol.value}%`;
    configLoaded = true;
  }

  // Live Top 5 human players (excluding previous arena Top 5 winners)
  const prevWinners = s.previousArenaWinners || [];
  const prevKeys = new Set(prevWinners.map((n) => n.trim().toLowerCase()));
  const ranked = humans
    .filter((p) => !prevKeys.has(p.name.trim().toLowerCase()))
    .map((p) => ({
      name: p.name,
      score: p.hits * 10 + p.thaws * 15 + p.ornamentsHung * 10,
      hits: p.hits,
      thaws: p.thaws,
      orn: p.ornamentsHung,
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);

  const medals = ['🥇', '🥈', '🥉', '🏅', '🏅'];
  if (ranked.length === 0) {
    adminTop5.innerHTML = '<div style="grid-column:1/-1;text-align:center;color:#94a3b8;padding:12px">Đang chờ người chơi hợp lệ vào Ngôi Làng...</div>';
  } else {
    adminTop5.innerHTML = ranked
      .map(
        (p, i) => `
      <div class="top3-item ${i === 0 ? 'r1' : ''}">
        <div style="font-size:20px">${medals[i]}</div>
        <div style="font-weight:800;font-size:12.5px;word-break:break-word">${escapeHtml(p.name)}</div>
        <div style="color:#ffd166;font-weight:700;font-size:12px">⭐ ${p.score}đ</div>
        <div style="color:#94a3b8;font-size:10.5px">🎯${p.hits} 🔥${p.thaws} 🎄${p.orn}</div>
      </div>`
      )
      .join('');
  }

  prevWinnersBar.innerHTML =
    prevWinners.length > 0
      ? `✅ Đã thắng Top 5 lượt trước (tự loại khỏi lượt mới): <strong style="color:#6ee7b7">${prevWinners.map(escapeHtml).join(', ')}</strong>`
      : 'Chưa có người chơi nào thắng Top 5 ở các lượt Đại Chiến trước.';
});

socket.on('room:chat', (msg: ChatMessage) => {
  const div = document.createElement('div');
  div.innerHTML = msg.isSystem
    ? `<span style="color:#ffd166;font-style:italic">${escapeHtml(msg.text)}</span>`
    : `<strong>${escapeHtml(msg.senderName)}:</strong> ${escapeHtml(msg.text)}`;
  adminChatLog.appendChild(div);
  while (adminChatLog.children.length > 40) adminChatLog.removeChild(adminChatLog.firstChild!);
  adminChatLog.scrollTop = adminChatLog.scrollHeight;
});
