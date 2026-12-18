import fs from 'node:fs';
import path from 'node:path';
import { CHRISTMAS_WISHES, GIFT_NUMBER_WISHES } from '../shared/constants.js';
import type {
  GiftDrawAdminParticipantView,
  GiftDrawAdminStateResponse,
  GiftDrawClaimRequest,
  GiftDrawClaimResponse,
  GiftDrawPublicStatus,
} from '../shared/types.js';

interface StoredParticipant {
  giftNumber: string;
  name: string;
  assignedGiftNumber: string | null;
  assignedWish: string | null;
  hasDrawn: boolean;
  drawnAt?: string;
}

interface StoredGiftDrawState {
  isLocked: boolean;
  participants: StoredParticipant[];
}

/**
 * Generates a uniformly random derangement of `items` so that
 * result[i] !== items[i] for every index i.
 */
export function generateDerangement<T>(items: T[]): T[] {
  const n = items.length;
  if (n < 2) {
    throw new Error('Cần ít nhất 2 người có chuẩn bị quà để bốc thăm không trùng chính mình.');
  }

  for (let attempt = 0; attempt < 100; attempt++) {
    const arr = [...items];
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    let valid = true;
    for (let i = 0; i < n; i++) {
      if (arr[i] === items[i]) {
        valid = false;
        break;
      }
    }
    if (valid) return arr;
  }

  // Guaranteed O(n) fallback: Sattolo's algorithm
  const arr = [...items];
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * i);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function randomWish(): string {
  return CHRISTMAS_WISHES[Math.floor(Math.random() * CHRISTMAS_WISHES.length)];
}

function normalizeGiftNumber(raw: string): string {
  const cleaned = raw.trim().replace(/^#/, '');
  if (!cleaned) return '';
  if (!/^\d+$/.test(cleaned)) return cleaned.toUpperCase();
  return String(Number(cleaned));
}

function isValidGiftNumber(num: string): boolean {
  return Object.prototype.hasOwnProperty.call(GIFT_NUMBER_WISHES, num);
}

export class GiftDrawService {
  private readonly filePath: string;
  private readonly adminPin: string;
  private state: StoredGiftDrawState;

  constructor(options?: { filePath?: string; adminPin?: string }) {
    this.filePath =
      options?.filePath ?? path.resolve(process.cwd(), 'data', 'gift-draw.json');
    this.adminPin = (options?.adminPin ?? process.env.ADMIN_PIN ?? '2026').trim();
    this.state = this.loadFromDisk();
  }

  private loadFromDisk(): StoredGiftDrawState {
    try {
      if (fs.existsSync(this.filePath)) {
        const raw = fs.readFileSync(this.filePath, 'utf-8');
        const parsed = JSON.parse(raw) as StoredGiftDrawState;
        if (parsed && Array.isArray(parsed.participants)) {
          return {
            isLocked: Boolean(parsed.isLocked),
            participants: parsed.participants,
          };
        }
      }
    } catch (err) {
      console.error('[GiftDrawService] Failed to load state from disk:', err);
    }
    return { isLocked: false, participants: [] };
  }

  private saveToDisk(): void {
    try {
      const dir = path.dirname(this.filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.writeFileSync(this.filePath, JSON.stringify(this.state, null, 2), 'utf-8');
    } catch (err) {
      console.error('[GiftDrawService] Failed to persist state:', err);
    }
  }

  public verifyAdminPin(pin: string): boolean {
    return typeof pin === 'string' && pin.trim() === this.adminPin;
  }

  public getPublicStatus(): GiftDrawPublicStatus {
    const totalParticipants = this.state.participants.length;
    const drawnCount = this.state.participants.filter((p) => p.hasDrawn).length;
    return {
      isLocked: this.state.isLocked,
      totalParticipants,
      drawnCount,
      remainingCount: Math.max(0, totalParticipants - drawnCount),
    };
  }

  public getAdminState(revealAssignments = false): GiftDrawAdminStateResponse {
    const participants: GiftDrawAdminParticipantView[] = this.state.participants.map((p) => {
      const view: GiftDrawAdminParticipantView = {
        giftNumber: p.giftNumber,
        name: p.name,
        hasDrawn: p.hasDrawn,
        drawnAt: p.drawnAt,
      };
      if (revealAssignments && p.assignedGiftNumber) {
        view.assignedGiftNumber = p.assignedGiftNumber;
      }
      return view;
    });

    return {
      ok: true,
      isLocked: this.state.isLocked,
      participants,
    };
  }

  /**
   * Called automatically when a player joins the game and fills in their own gift box number.
   */
  public registerPlayerGift(
    playerName: string,
    rawGiftNumber: string
  ): { ok: boolean; normalizedNumber?: string; error?: string } {
    const giftNumber = normalizeGiftNumber(rawGiftNumber);
    const cleanName = playerName.trim().slice(0, 18);
    if (!giftNumber) {
      return { ok: true };
    }
    if (!isValidGiftNumber(giftNumber)) {
      return {
        ok: false,
        error: 'Số hộp quà không hợp lệ. Vui lòng chọn đúng số thứ tự quà từ 1 đến 40!',
      };
    }
    if (!cleanName) {
      return { ok: false, error: 'Vui lòng nhập nickname của bạn.' };
    }

    const existing = this.state.participants.find(
      (p) => p.giftNumber.toUpperCase() === giftNumber
    );
    if (existing) {
      // Allow the same player to reconnect / rejoin cleanly
      if (existing.name.toLowerCase() === cleanName.toLowerCase()) {
        return { ok: true, normalizedNumber: existing.giftNumber };
      }
      return {
        ok: false,
        error: `Số hộp quà #${giftNumber} đã được "${existing.name}" đăng ký rồi. Hãy kiểm tra lại số trên hộp quà của bạn nhé!`,
      };
    }

    if (this.state.isLocked) {
      return {
        ok: false,
        error:
          'Đợt bốc thăm quà bí mật đã khóa danh sách! Nếu bạn chưa kịp đăng ký số quà, hãy để trống ô số quà để vào chơi & nhận lời chúc nhé.',
      };
    }

    this.state.participants.push({
      giftNumber,
      name: cleanName,
      assignedGiftNumber: null,
      assignedWish: null,
      hasDrawn: false,
    });
    this.saveToDisk();
    return { ok: true, normalizedNumber: giftNumber };
  }

  public removeParticipant(rawGiftNumber: string): { ok: boolean; error?: string } {
    if (this.state.isLocked) {
      return { ok: false, error: 'Hãy bấm Mở khóa / Reset trước khi xóa người khỏi danh sách.' };
    }
    const num = normalizeGiftNumber(rawGiftNumber);
    const before = this.state.participants.length;
    this.state.participants = this.state.participants.filter(
      (p) => p.giftNumber.toUpperCase() !== num
    );
    if (this.state.participants.length === before) {
      return { ok: false, error: 'Không tìm thấy số quà cần xóa.' };
    }
    this.saveToDisk();
    return { ok: true };
  }

  public lockAndShuffle(): { ok: boolean; error?: string } {
    if (this.state.participants.length < 2) {
      return {
        ok: false,
        error: 'Cần ít nhất 2 người đã khai báo số quà khi vào game để bắt đầu xáo trộn.',
      };
    }

    const giftNumbers = this.state.participants.map((p) => p.giftNumber);
    const deranged = generateDerangement(giftNumbers);

    this.state.participants = this.state.participants.map((p, idx) => ({
      ...p,
      assignedGiftNumber: deranged[idx],
      assignedWish: null,
      hasDrawn: false,
      drawnAt: undefined,
    }));
    this.state.isLocked = true;
    this.saveToDisk();
    return { ok: true };
  }

  public resetDraw(clearParticipants = false): { ok: boolean } {
    this.state.isLocked = false;
    if (clearParticipants) {
      this.state.participants = [];
    } else {
      this.state.participants = this.state.participants.map((p) => ({
        ...p,
        assignedGiftNumber: null,
        assignedWish: null,
        hasDrawn: false,
        drawnAt: undefined,
      }));
    }
    this.saveToDisk();
    return { ok: true };
  }

  public claim(req: GiftDrawClaimRequest): GiftDrawClaimResponse {
    if (req.mode === 'wish_only') {
      return {
        ok: true,
        mode: 'wish_only',
        wish: randomWish(),
      };
    }

    if (!this.state.isLocked) {
      return {
        ok: false,
        mode: 'gift',
        wish: '',
        error: `⏳ Đợt bốc thăm số quà chưa mở (hiện có ${this.state.participants.length} người đã đăng ký). Hãy đợi ban tổ chức thông báo rồi bấm Mở Hộp Quà nhé!`,
      };
    }

    const ownNum = normalizeGiftNumber(String(req.ownGiftNumber ?? ''));
    if (!ownNum) {
      return {
        ok: false,
        mode: 'gift',
        wish: '',
        error: 'Bạn chưa khai báo số hộp quà của mình lúc vào game. Hãy chọn "Chỉ bốc lời chúc" nhé!',
      };
    }

    const participant = this.state.participants.find(
      (p) => p.giftNumber.toUpperCase() === ownNum
    );
    if (!participant || !participant.assignedGiftNumber) {
      return {
        ok: false,
        mode: 'gift',
        wish: '',
        error: `Số hộp quà #${ownNum} chưa nằm trong danh sách đợt bốc thăm này.`,
      };
    }

    // Optional name check so someone can't casually type another person's gift number
    if (
      req.playerName &&
      req.playerName.trim() &&
      participant.name.toLowerCase() !== req.playerName.trim().toLowerCase()
    ) {
      return {
        ok: false,
        mode: 'gift',
        wish: '',
        error: `Số hộp quà #${ownNum} đã đăng ký với nickname khác. Hãy dùng đúng nickname lúc bạn đăng ký!`,
      };
    }

    if (participant.hasDrawn) {
      return {
        ok: true,
        mode: 'gift',
        giftNumber: participant.assignedGiftNumber,
        wish:
          participant.assignedWish ??
          GIFT_NUMBER_WISHES[participant.assignedGiftNumber] ??
          randomWish(),
        participantName: participant.name,
        alreadyDrawn: true,
      };
    }

    const wish = GIFT_NUMBER_WISHES[participant.assignedGiftNumber] ?? randomWish();
    participant.hasDrawn = true;
    participant.assignedWish = wish;
    participant.drawnAt = new Date().toISOString();
    this.saveToDisk();

    return {
      ok: true,
      mode: 'gift',
      giftNumber: participant.assignedGiftNumber,
      wish,
      participantName: participant.name,
      alreadyDrawn: false,
    };
  }
}
