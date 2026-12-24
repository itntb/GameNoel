import type { Server } from 'socket.io';
import { SERVER_TICK_MS, SINGLE_ROOM_CODE } from '../shared/constants.js';
import type {
  ChatMessage,
  ClientToServerEvents,
  ServerToClientEvents,
} from '../shared/types.js';
import { GameEngine } from './GameEngine.js';

export class RoomManager {
  public readonly engine: GameEngine;
  private io: Server<ClientToServerEvents, ServerToClientEvents>;
  private interval: ReturnType<typeof setInterval>;
  private lastTick = Date.now();
  private tickCounter = 0;
  private spectatorIds = new Set<string>();
  private splatWindowStart = 0;
  private splatCountInWindow = 0;

  constructor(io: Server<ClientToServerEvents, ServerToClientEvents>) {
    this.io = io;

    this.engine = new GameEngine(SINGLE_ROOM_CODE, {
      onFirework: (event) => {
        this.io.to(SINGLE_ROOM_CODE).volatile.emit('room:firework', event);
      },
      onEffect: (event) => {
        // Always deliver important labeled effects reliably; cap unlabeled snowball splats during 50-player bursts
        if (event.kind === 'splat' && !event.label) {
          const now = Date.now();
          if (now - this.splatWindowStart > 120) {
            this.splatWindowStart = now;
            this.splatCountInWindow = 0;
          }
          if (this.splatCountInWindow >= 8) return;
          this.splatCountInWindow += 1;
          this.io.to(SINGLE_ROOM_CODE).volatile.emit('room:effect', event);
          return;
        }
        this.io.to(SINGLE_ROOM_CODE).emit('room:effect', event);
      },
      onSystemMessage: (text) => {
        this.broadcastSystemMessage(text);
      },
      onQuizPrompt: (playerId, prompt) => {
        this.io.to(playerId).emit('player:quiz', prompt);
      },
    });

    this.interval = setInterval(() => {
      const now = Date.now();
      const dt = (now - this.lastTick) / 1000;
      this.lastTick = now;

      if (this.engine.getPlayerCount(false) > 0 || this.spectatorIds.size > 0) {
        this.engine.step(dt, now);
        this.tickCounter += 1;
        // Simulate physics at 30Hz, broadcast state snapshots at 10Hz via volatile emit
        // so slow mobile clients drop stale frames instead of building up a lag queue
        if (this.tickCounter % 3 === 0) {
          this.io.to(SINGLE_ROOM_CODE).volatile.emit('room:state', this.engine.getSnapshot(now));
        }
      }
    }, SERVER_TICK_MS);
  }

  public addSpectator(socketId: string): void {
    this.spectatorIds.add(socketId);
  }

  public removeSpectator(socketId: string): void {
    this.spectatorIds.delete(socketId);
  }

  public broadcastSystemMessage(text: string, senderName = '🎄 Ngôi Làng Noel'): void {
    const msg: ChatMessage = {
      id: `sys_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      senderId: 'system',
      senderName,
      text,
      timestamp: Date.now(),
      isSystem: true,
    };
    this.io.to(SINGLE_ROOM_CODE).emit('room:chat', msg);
  }

  public shutdown(): void {
    clearInterval(this.interval);
  }
}
