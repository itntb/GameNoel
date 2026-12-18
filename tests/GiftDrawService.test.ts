import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { CHRISTMAS_WISHES, GIFT_NUMBER_WISHES } from '../shared/constants.js';
import { GiftDrawService, generateDerangement } from '../server/GiftDrawService.js';

const tempFiles: string[] = [];

function createTempFile(): string {
  const f = path.join(
    os.tmpdir(),
    `gift-draw-test-${Date.now()}-${Math.random().toString(36).slice(2)}.json`
  );
  tempFiles.push(f);
  return f;
}

afterEach(() => {
  while (tempFiles.length > 0) {
    const f = tempFiles.pop()!;
    if (fs.existsSync(f)) {
      fs.unlinkSync(f);
    }
  }
});

describe('generateDerangement', () => {
  it('never assigns any item to its own index across 1000 runs for N=2, 3, 10, 50', () => {
    for (const n of [2, 3, 10, 50]) {
      const items = Array.from({ length: n }, (_, i) => String(i + 1).padStart(2, '0'));
      for (let run = 0; run < 250; run++) {
        const result = generateDerangement(items);
        expect(result).toHaveLength(n);
        expect(new Set(result).size).toBe(n);
        for (let i = 0; i < n; i++) {
          expect(result[i]).not.toBe(items[i]);
        }
      }
    }
  });

  it('throws when fewer than 2 items', () => {
    expect(() => generateDerangement(['01'])).toThrow();
  });
});

describe('GiftDrawService (Self-Registration Flow)', () => {
  it('allows players to self-register own gift numbers, prevents duplicate numbers, and hides assignments by default', () => {
    const file = createTempFile();
    const svc = new GiftDrawService({ filePath: file, adminPin: '9999' });

    expect(svc.verifyAdminPin('9999')).toBe(true);
    expect(svc.verifyAdminPin('2026')).toBe(false);

    // Rejects invalid gift numbers outside 1..40
    expect(svc.registerPlayerGift('Test0', '0').ok).toBe(false);
    expect(svc.registerPlayerGift('Test41', '41').ok).toBe(false);
    expect(svc.registerPlayerGift('TestABC', 'ABC').ok).toBe(false);

    expect(svc.registerPlayerGift('An', '01').ok).toBe(true);
    expect(svc.registerPlayerGift('Bình', '2').ok).toBe(true);
    expect(svc.registerPlayerGift('Chi', '3').ok).toBe(true);

    // Different player cannot steal an already-registered gift number
    expect(svc.registerPlayerGift('Dũng', '1').ok).toBe(false);
    // Same player reconnecting with same gift number is allowed
    expect(svc.registerPlayerGift('An', '1').ok).toBe(true);

    expect(svc.lockAndShuffle().ok).toBe(true);

    // Hidden by default
    const hiddenState = svc.getAdminState(false);
    expect(hiddenState.participants.every((p) => p.assignedGiftNumber === undefined)).toBe(true);

    // Revealed only when explicitly requested
    const revealedState = svc.getAdminState(true);
    for (const p of revealedState.participants) {
      expect(p.assignedGiftNumber).toBeDefined();
      expect(p.assignedGiftNumber).not.toBe(p.giftNumber);
    }
  });

  it('gives gift number + wish only to self-registered contributors, never own number, and persists across restarts', () => {
    const file = createTempFile();
    const svc = new GiftDrawService({ filePath: file, adminPin: '2026' });

    svc.registerPlayerGift('Minh', '10');
    svc.registerPlayerGift('Lan', '20');
    svc.registerPlayerGift('Hùng', '30');
    svc.registerPlayerGift('Trang', '40');
    svc.lockAndShuffle();

    // Guest without gift chooses wish_only — uses the exact 40 Christmas wishes
    const guestRes = svc.claim({ mode: 'wish_only' });
    expect(guestRes.ok).toBe(true);
    expect(guestRes.mode).toBe('wish_only');
    expect(guestRes.giftNumber).toBeUndefined();
    expect(CHRISTMAS_WISHES).toContain(guestRes.wish);

    // Unregistered gift number rejected
    const badRes = svc.claim({ mode: 'gift', ownGiftNumber: '39', playerName: 'AiDo' });
    expect(badRes.ok).toBe(false);

    // Wrong nickname for existing gift number rejected
    const wrongName = svc.claim({ mode: 'gift', ownGiftNumber: '10', playerName: 'Fake' });
    expect(wrongName.ok).toBe(false);

    // All 4 contributors draw and receive the exact wish mapped to their drawn gift number
    const drawnNumbers = new Set<string>();
    const pairs = [
      { name: 'Minh', own: '10' },
      { name: 'Lan', own: '20' },
      { name: 'Hùng', own: '30' },
      { name: 'Trang', own: '40' },
    ];
    const firstMinh = svc.claim({ mode: 'gift', ownGiftNumber: '10', playerName: 'Minh' });
    expect(firstMinh.ok).toBe(true);
    expect(firstMinh.alreadyDrawn).toBe(false);
    expect(firstMinh.giftNumber).not.toBe('10');
    expect(firstMinh.wish).toBe(GIFT_NUMBER_WISHES[firstMinh.giftNumber!]);
    drawnNumbers.add(firstMinh.giftNumber!);

    // Re-claiming returns exact same number without re-rolling
    const secondMinh = svc.claim({ mode: 'gift', ownGiftNumber: '10', playerName: 'Minh' });
    expect(secondMinh.ok).toBe(true);
    expect(secondMinh.alreadyDrawn).toBe(true);
    expect(secondMinh.giftNumber).toBe(firstMinh.giftNumber);

    for (const item of pairs.slice(1)) {
      const r = svc.claim({ mode: 'gift', ownGiftNumber: item.own, playerName: item.name });
      expect(r.ok).toBe(true);
      expect(r.giftNumber).not.toBe(item.own);
      drawnNumbers.add(r.giftNumber!);
    }

    expect(drawnNumbers.size).toBe(4);
    expect(svc.getPublicStatus()).toEqual({
      isLocked: true,
      totalParticipants: 4,
      drawnCount: 4,
      remainingCount: 0,
    });

    // Reload from disk (Docker restart persistence)
    const reloaded = new GiftDrawService({ filePath: file, adminPin: '2026' });
    expect(reloaded.getPublicStatus().drawnCount).toBe(4);
    const afterRestart = reloaded.claim({ mode: 'gift', ownGiftNumber: '10', playerName: 'Minh' });
    expect(afterRestart.giftNumber).toBe(firstMinh.giftNumber);
    expect(afterRestart.alreadyDrawn).toBe(true);
  });
});
