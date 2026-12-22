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

  it('opens a Plaza gift box with 30s cooldown, 10% real-life organizer prize (max 10), and 50% cosmetic drop', () => {
    const engine = new GameEngine('NOEL');
    engine.addPlayer('p1', 'Minh', 'santa');
    engine.addPlayer('p2', 'Lan', 'elf');

    // Lucky 10% roll (< 0.1) wins 1 of 10 real-life organizer prizes
    const realWin = engine.openGiftChest('p1', 10_000, 0.05, 0.9);
    expect(realWin.ok).toBe(true);
    expect(realWin.realPrize).toBeDefined();
    expect(realWin.realPrize!.prizeIndex).toBe(1);
    expect(engine.realPrizeWinners).toHaveLength(1);

    // Must wait 30s cooldown before opening again
    const tooSoon = engine.openGiftChest('p1', 35_000, 0.5, 0.2);
    expect(tooSoon.ok).toBe(false);

    // After 30s: same player cannot win a second real prize even with roll < 0.1, falls through to cosmetic
    const secondOpen = engine.openGiftChest('p1', 42_000, 0.01, 0.2);
    expect(secondOpen.ok).toBe(true);
    expect(secondOpen.realPrize).toBeUndefined();
    expect(secondOpen.cosmetic).toBeDefined();
    expect(engine.realPrizeWinners).toHaveLength(1);

    const item = secondOpen.cosmetic!;
    expect(engine.getPlayer('p1')!.inventory).toContain(item.id);
    expect(engine.toggleCosmetic('p1', item.id)).toBe(true);
    expect(engine.getPlayer('p1')!.equipped[item.slot]).toBe(item.id);
    expect(engine.toggleCosmetic('p1', item.id)).toBe(true);
    expect(engine.getPlayer('p1')!.equipped[item.slot]).toBeUndefined();

    // Unlucky roll (>= 0.1 real, >= 0.5 cosmetic) returns wish only
    const unlucky = engine.openGiftChest('p2', 50_000, 0.5, 0.8);
    expect(unlucky.ok).toBe(true);
    expect(unlucky.wish).toBeTruthy();
    expect(unlucky.realPrize).toBeUndefined();
    expect(unlucky.cosmetic).toBeUndefined();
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
});
