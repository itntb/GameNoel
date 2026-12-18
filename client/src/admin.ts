import { io, type Socket } from 'socket.io-client';
import QRCode from 'qrcode';
import {
  CENTER_TREE,
  ICE_POND,
  MAP_HEIGHT,
  MAP_WIDTH,
  MAP_ZONES,
  RECT_OBSTACLES,
  SECRET_GIFT_CHESTS,
} from '@shared/constants';
import type {
  ChatMessage,
  ClientToServerEvents,
  GameConfig,
  RoomSnapshot,
  ServerToClientEvents,
} from '@shared/types';

const socket: Socket<ServerToClientEvents, ClientToServerEvents> = io();

let adminPin = '';
let latestSnapshot: RoomSnapshot | null = null;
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
const adminTop3 = document.getElementById('adminTop3')!;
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

const spectatorCanvas = document.getElementById('spectatorCanvas') as HTMLCanvasElement;
const sctx = spectatorCanvas.getContext('2d')!;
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

// --- Socket.IO Spectator Listeners ---
socket.on('room:state', (s) => {
  latestSnapshot = s;
  const humans = s.players.filter((p) => !p.isBot);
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

  // Live Top 3 human players
  const ranked = humans
    .map((p) => ({
      name: p.name,
      score: p.hits * 10 + p.thaws * 15 + p.ornamentsHung * 10,
      hits: p.hits,
      thaws: p.thaws,
      orn: p.ornamentsHung,
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);

  const medals = ['🥇', '🥈', '🥉'];
  if (ranked.length === 0) {
    adminTop3.innerHTML = '<div style="grid-column:1/-1;text-align:center;color:#94a3b8;padding:12px">Đang chờ người chơi vào Ngôi Làng...</div>';
  } else {
    adminTop3.innerHTML = ranked
      .map(
        (p, i) => `
      <div class="top3-item ${i === 0 ? 'r1' : ''}">
        <div style="font-size:22px">${medals[i]}</div>
        <div style="font-weight:800;font-size:13.5px">${escapeHtml(p.name)}</div>
        <div style="color:#ffd166;font-weight:700;font-size:12.5px">⭐ ${p.score}đ</div>
        <div style="color:#94a3b8;font-size:11px">🎯${p.hits} 🔥${p.thaws} 🎄${p.orn}</div>
      </div>`
      )
      .join('');
  }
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

// --- Live Spectator Overview Canvas (Shows all 9 zones & 50 players) ---
function drawSpectatorMap(): void {
  const rect = spectatorCanvas.getBoundingClientRect();
  if (rect.width > 0 && rect.height > 0) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.floor(rect.width * dpr);
    const targetH = Math.floor(rect.height * dpr);
    if (spectatorCanvas.width !== targetW || spectatorCanvas.height !== targetH) {
      spectatorCanvas.width = targetW;
      spectatorCanvas.height = targetH;
    }
    sctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const w = rect.width;
    const h = rect.height;
    const sx = w / MAP_WIDTH;
    const sy = h / MAP_HEIGHT;

    sctx.fillStyle = '#d7e8fa';
    sctx.fillRect(0, 0, w, h);

    // 9 zones
    for (const z of MAP_ZONES) {
      sctx.fillStyle = `${z.color}33`;
      sctx.strokeStyle = `${z.color}88`;
      sctx.lineWidth = 1.5;
      sctx.beginPath();
      sctx.arc(z.x * sx, z.y * sy, z.r * sx, 0, Math.PI * 2);
      sctx.fill();
      sctx.stroke();

      sctx.font = 'bold 10px Segoe UI, sans-serif';
      sctx.textAlign = 'center';
      sctx.fillStyle = '#1e293b';
      sctx.fillText(`${z.emoji} ${z.name}`, z.x * sx, (z.y - z.r * 0.45) * sy);
    }

    // Ice pond highlight
    sctx.fillStyle = 'rgba(56, 189, 248, 0.35)';
    sctx.beginPath();
    sctx.arc(ICE_POND.x * sx, ICE_POND.y * sy, ICE_POND.r * sx, 0, Math.PI * 2);
    sctx.fill();

    // Buildings
    sctx.fillStyle = '#7c2d12';
    for (const r of RECT_OBSTACLES) {
      sctx.fillRect(r.x * sx, r.y * sy, r.w * sx, r.h * sy);
    }

    // Center tree
    sctx.fillStyle = '#047857';
    sctx.beginPath();
    sctx.arc(CENTER_TREE.x * sx, CENTER_TREE.y * sy, CENTER_TREE.r * sx, 0, Math.PI * 2);
    sctx.fill();

    // 9 Secret Gift Chests
    if (!latestSnapshot || latestSnapshot.mode === 'plaza') {
      for (const c of SECRET_GIFT_CHESTS) {
        sctx.fillStyle = '#dc2626';
        sctx.strokeStyle = '#ffd166';
        sctx.lineWidth = 1.5;
        sctx.fillRect(c.x * sx - 5, c.y * sy - 4, 10, 8);
        sctx.strokeRect(c.x * sx - 5, c.y * sy - 4, 10, 8);
      }
    }

    // Live players & snowballs
    if (latestSnapshot) {
      for (const sb of latestSnapshot.snowballs) {
        sctx.fillStyle = '#ffffff';
        sctx.beginPath();
        sctx.arc(sb.x * sx, sb.y * sy, 2.5, 0, Math.PI * 2);
        sctx.fill();
      }

      for (const p of latestSnapshot.players) {
        const px = p.x * sx;
        const py = p.y * sy;
        sctx.fillStyle =
          p.team === 'red' ? '#ef4444' : p.team === 'blue' ? '#3b82f6' : p.isBot ? '#94a3b8' : '#f59e0b';
        sctx.strokeStyle = '#0f172a';
        sctx.lineWidth = 1.5;
        sctx.beginPath();
        sctx.arc(px, py, p.isBot ? 4 : 5.5, 0, Math.PI * 2);
        sctx.fill();
        sctx.stroke();

        sctx.font = 'bold 9.5px Segoe UI, sans-serif';
        sctx.textAlign = 'center';
        sctx.fillStyle = '#0f172a';
        sctx.fillText(p.name, px, py - 8);
      }
    }
  }
  window.requestAnimationFrame(drawSpectatorMap);
}
window.requestAnimationFrame(drawSpectatorMap);
