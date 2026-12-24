import { describe, expect, it } from 'vitest';
import {
  CENTER_TREE,
  CHRISTMAS_QUIZZES,
  ICE_POND,
  TREE_TARGET_ORNAMENTS,
} from '../shared/constants.js';
import type { QuizPromptPayload } from '../shared/types.js';
import { GameEngine } from '../server/GameEngine.js';

describe('GameEngine', () => {
  it('moves players smoothly and applies slippery inertia on the Ice Pond', () => {
    const engine = new GameEngine('NOEL');
    const p = engine.addPlayer('p1', 'An', 'santa');
    engine.setMode('arena', 1000);
    p.x = ICE_POND.x;
    p.y = ICE_POND.y;

    const now = 10_000;
    engine.setInput('p1', { dx: 1, dy: 0, angle: 0 });
    engine.step(0.05, now);
    expect(engine.getPlayer('p1')!.vx).toBeGreaterThan(0);

    engine.setInput('p1', { dx: 0, dy: 0, angle: 0 });
    engine.step(0.05, now + 50);
    expect(engine.getPlayer('p1')!.vx).toBeGreaterThan(0);
  });

  it('triggers a Christmas quiz when touching an ornament and grants ornament on correct answer', () => {
    let receivedQuiz: QuizPromptPayload | null = null;
    const engine = new GameEngine('NOEL', {
      onQuizPrompt: (_playerId, prompt) => {
        receivedQuiz = prompt;
      },
    });
    const p = engine.addPlayer('p1', 'Lan', 'elf');
    const firstOrnament = engine.getSnapshot().ornaments[0];
    expect(firstOrnament).toBeDefined();

    // Move player onto the ornament
    p.x = firstOrnament.x;
    p.y = firstOrnament.y;
    engine.step(0.033, 2000);

    expect(receivedQuiz).not.toBeNull();
    const quizData = receivedQuiz!;
    const matching = CHRISTMAS_QUIZZES.find((q) => q.question === quizData.question);
    expect(matching).toBeDefined();

    const ansRes = engine.answerQuiz('p1', quizData.quizToken, matching!.correctIndex, 2500);
    expect(ansRes.ok).toBe(true);
    expect(ansRes.correct).toBe(true);
    expect(engine.getPlayer('p1')!.carryingOrnament).toBe(firstOrnament.kind);
  });

  it('decorates the central Christmas tree and levels up with fireworks', () => {
    let fireworks = 0;
    const engine = new GameEngine('NOEL', {
      onFirework: () => {
        fireworks += 1;
      },
    });
    const p = engine.addPlayer('p1', 'Minh', 'elf');
    p.x = CENTER_TREE.x;
    p.y = CENTER_TREE.y + CENTER_TREE.r + 30;

    for (let i = 0; i < TREE_TARGET_ORNAMENTS; i++) {
      p.carryingOrnament = 'star';
      const hung = engine.interact('p1', 1000 + i * 100);
      expect(hung).toBe(true);
    }

    expect(engine.treeLevel).toBe(2);
    expect(engine.treeProgress).toBe(0);
    expect(fireworks).toBe(6);
  });

  it('handles Arena combat: snowball hits, freeze at 0 HP, and teammate thaw', () => {
    const engine = new GameEngine('NOEL');
    const red = engine.addPlayer('p1', 'Red', 'santa');
    const blue1 = engine.addPlayer('p2', 'Blue1', 'elf');
    const blue2 = engine.addPlayer('p3', 'Blue2', 'reindeer');

    engine.setMode('arena', 1000);
    red.team = 'red';
    blue1.team = 'blue';
    blue2.team = 'blue';
    red.invulnerableUntil = 0;
    blue1.invulnerableUntil = 0;
    blue2.invulnerableUntil = 0;

    red.x = 1200;
    red.y = 800;
    blue1.x = 1320;
    blue1.y = 800;
    blue2.x = 1500;
    blue2.y = 800;

    let t = 5000;
    for (let shot = 0; shot < 3; shot++) {
      expect(engine.throwSnowball('p1', 0, t)).toBe(true);
      for (let f = 0; f < 10; f++) {
        t += 33;
        engine.step(0.033, t);
      }
      t += 500;
    }

    expect(blue1.hp).toBe(0);
    expect(blue1.frozenUntil).toBeGreaterThan(t);
    expect(engine.redScore).toBeGreaterThanOrEqual(5);

    blue2.x = blue1.x + 10;
    blue2.y = blue1.y;
    engine.step(0.033, t + 33);

    expect(blue1.frozenUntil).toBe(0);
    expect(blue1.hp).toBeGreaterThan(0);
    expect(blue2.thaws).toBe(1);
  });

  it('spawns Plaza gift boxes randomly in 2 zones every 5s and removes them once opened', () => {
    const engine = new GameEngine('NOEL');
    const p1 = engine.addPlayer('p1', 'Minh', 'santa');
    const p2 = engine.addPlayer('p2', 'Lan', 'elf');

    // Initial spawn creates 2 boxes in 2 distinct zones
    const initialSnap = engine.getSnapshot();
    expect(initialSnap.plazaGiftBoxes).toHaveLength(2);
    expect(initialSnap.plazaGiftBoxes[0].zoneId).not.toBe(initialSnap.plazaGiftBoxes[1].zoneId);

    // After 5 seconds in plaza mode, 2 more boxes drop in 2 random zones
    const t0 = Date.now() + 5100;
    engine.step(0.033, t0);
    const after5s = engine.getSnapshot(t0);
    expect(after5s.plazaGiftBoxes).toHaveLength(4);

    // Move p1 onto the first gift box and open it (Tree Lv.1 -> 10% drop rate, roll 0.08 wins #1)
    const box1 = after5s.plazaGiftBoxes[0];
    p1.x = box1.x;
    p1.y = box1.y;
    expect(engine.getRealPrizeDropRate()).toBeCloseTo(0.1);
    const realWin = engine.openGiftChest('p1', t0 + 100, 0.08, 0.9, box1.id);
    expect(realWin.ok).toBe(true);
    expect(realWin.realPrize).toBeDefined();
    expect(realWin.realPrize!.prizeIndex).toBe(1);
    expect(engine.realPrizeWinners).toHaveLength(1);

    // Box1 is removed from the map immediately after opening
    expect(engine.getSnapshot(t0 + 100).plazaGiftBoxes.some((b) => b.id === box1.id)).toBe(false);
    expect(engine.getSnapshot(t0 + 100).plazaGiftBoxes).toHaveLength(3);

    // Another player cannot open the already-opened box
    p2.x = box1.x;
    p2.y = box1.y;
    const alreadyGone = engine.openGiftChest('p2', t0 + 200, 0.5, 0.2, box1.id);
    expect(alreadyGone.ok).toBe(false);

    // Must wait 30s cooldown before p1 can open another box
    const box2 = engine.getSnapshot(t0 + 200).plazaGiftBoxes[0];
    p1.x = box2.x;
    p1.y = box2.y;
    const tooSoon = engine.openGiftChest('p1', t0 + 20_000, 0.5, 0.2, box2.id);
    expect(tooSoon.ok).toBe(false);
    // Box2 must still exist when cooldown blocks opening
    expect(engine.getSnapshot(t0 + 20_000).plazaGiftBoxes.some((b) => b.id === box2.id)).toBe(true);

    // After 30s: same player cannot win a second real prize even with roll < 0.1, falls through to cosmetic
    const secondOpen = engine.openGiftChest('p1', t0 + 32_000, 0.01, 0.2, box2.id);
    expect(secondOpen.ok).toBe(true);
    expect(secondOpen.realPrize).toBeUndefined();
    expect(secondOpen.cosmetic).toBeDefined();
    expect(engine.realPrizeWinners).toHaveLength(1);
    expect(engine.getSnapshot(t0 + 32_000).plazaGiftBoxes.some((b) => b.id === box2.id)).toBe(false);

    const item = secondOpen.cosmetic!;
    expect(engine.getPlayer('p1')!.inventory).toContain(item.id);
    expect(engine.toggleCosmetic('p1', item.id)).toBe(true);
    expect(engine.getPlayer('p1')!.equipped[item.slot]).toBe(item.id);
    expect(engine.toggleCosmetic('p1', item.id)).toBe(true);
    expect(engine.getPlayer('p1')!.equipped[item.slot]).toBeUndefined();

    // Unlucky roll (>= 0.1 real, >= 0.5 cosmetic) returns wish only and removes box
    const box3 = engine.getSnapshot(t0 + 32_000).plazaGiftBoxes[0];
    p2.x = box3.x;
    p2.y = box3.y;
    const unlucky = engine.openGiftChest('p2', t0 + 40_000, 0.5, 0.8, box3.id);
    expect(unlucky.ok).toBe(true);
    expect(unlucky.wish).toBeTruthy();
    expect(unlucky.realPrize).toBeUndefined();
    expect(unlucky.cosmetic).toBeUndefined();
    expect(engine.getSnapshot(t0 + 40_000).plazaGiftBoxes.some((b) => b.id === box3.id)).toBe(false);
  });

  it('awards Top 5 winners in Arena and excludes previous Top 5 winners in subsequent rounds', () => {
    const engine = new GameEngine('NOEL');
    const players = Array.from({ length: 12 }, (_, i) =>
      engine.addPlayer(`p${i + 1}`, `Player${i + 1}`, 'santa')
    );

    // Round 1: Player1..Player5 have the highest hits
    engine.setMode('arena', 1000);
    players.forEach((p, idx) => {
      p.hits = 12 - idx; // Player1=12, Player2=11, ..., Player12=1
    });
    engine.timeLeft = 0.01;
    engine.step(0.05, 2000);

    const r1 = engine.matchResult!;
    expect(r1).not.toBeNull();
    expect(r1.roundNumber).toBe(1);
    expect(r1.top5.map((w) => w.name)).toEqual([
      'Player1',
      'Player2',
      'Player3',
      'Player4',
      'Player5',
    ]);
    expect(engine.previousArenaWinners).toHaveLength(5);

    // Round 2: Even if Player1..Player5 score highest again, they are excluded from Round 2 Top 5
    engine.setMode('arena', 5000);
    players.forEach((p, idx) => {
      p.hits = 20 - idx; // Player1..Player5 still top scorers overall
    });
    engine.timeLeft = 0.01;
    engine.step(0.05, 6000);

    const r2 = engine.matchResult!;
    expect(r2.roundNumber).toBe(2);
    expect(r2.top5.map((w) => w.name)).toEqual([
      'Player6',
      'Player7',
      'Player8',
      'Player9',
      'Player10',
    ]);
    expect(engine.previousArenaWinners).toHaveLength(10);

    // Round 3: Only Player11 and Player12 remain eligible
    engine.setMode('arena', 9000);
    players.forEach((p, idx) => {
      p.hits = 30 - idx;
    });
    engine.timeLeft = 0.01;
    engine.step(0.05, 10000);

    const r3 = engine.matchResult!;
    expect(r3.roundNumber).toBe(3);
    expect(r3.top5.map((w) => w.name)).toEqual(['Player11', 'Player12']);
    expect(engine.previousArenaWinners).toHaveLength(12);
  });

  it('scales real prize drop rate by tree level (Lv.1=10%, Lv.2=20%, +10%/level) with no 10-prize cap', () => {
    const engine = new GameEngine('NOEL');
    expect(engine.getRealPrizeDropRate()).toBeCloseTo(0.1);
    engine.treeLevel = 2;
    expect(engine.getRealPrizeDropRate()).toBeCloseTo(0.2);
    engine.treeLevel = 3;
    expect(engine.getRealPrizeDropRate()).toBeCloseTo(0.3);
    engine.treeLevel = 10;
    expect(engine.getRealPrizeDropRate()).toBeCloseTo(1.0);

    // 12 distinct players can all win real prizes (no 10-prize limit)
    let t = Date.now() + 6000;
    for (let i = 1; i <= 12; i++) {
      const p = engine.addPlayer(`w${i}`, `Winner_${i}`, 'santa');
      if (engine.getSnapshot(t).plazaGiftBoxes.length === 0) {
        t += 5500;
        engine.step(0.033, t);
      }
      const box = engine.getSnapshot(t).plazaGiftBoxes[0];
      p.x = box.x;
      p.y = box.y;
      const res = engine.openGiftChest(`w${i}`, t + 10, 0.95, 0.9, box.id);
      expect(res.ok).toBe(true);
      expect(res.realPrize).toBeDefined();
      expect(res.realPrize!.prizeIndex).toBe(i);
    }
    expect(engine.realPrizeWinners).toHaveLength(12);
  });

  it('supports adding and removing AI Snow Bots', () => {
    const engine = new GameEngine('NOEL');
    engine.addPlayer('p1', 'Host', 'santa');
    const bot = engine.addBot();
    expect(bot).not.toBeNull();
    expect(bot?.isBot).toBe(true);
    expect(engine.getPlayerCount(true)).toBe(2);
    expect(engine.getPlayerCount(false)).toBe(1);

    expect(engine.removeBot()).toBe(true);
    expect(engine.getPlayerCount(true)).toBe(1);
  });

  it('handles 50 concurrent players in Arena combat well within the 33ms tick budget', () => {
    const engine = new GameEngine('NOEL');
    for (let i = 0; i < 50; i++) {
      engine.addPlayer(`p${i}`, `Player_${i}`, 'santa');
    }
    engine.setMode('arena', 1000);

    // Every player moves and throws a snowball
    let t = 5000;
    for (let i = 0; i < 50; i++) {
      engine.setInput(`p${i}`, { dx: 1, dy: 0.5, angle: (i * 0.2) % (Math.PI * 2) });
      engine.throwSnowball(`p${i}`, (i * 0.2) % (Math.PI * 2), t);
    }

    const start = performance.now();
    for (let tick = 0; tick < 30; tick++) {
      t += 33;
      engine.step(0.033, t);
      if (tick % 3 === 0) {
        engine.getSnapshot(t);
      }
    }
    const elapsedMs = performance.now() - start;
    // 30 ticks (1 full second of 50-player simulation + 10 snapshots) should take well under 100ms
    expect(elapsedMs).toBeLessThan(100);
  });
});
