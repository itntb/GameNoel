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

  constructor(io: Server<ClientToServerEvents, ServerToClientEvents>) {
    this.io = io;

    this.engine = new GameEngine(SINGLE_ROOM_CODE, {
      onFirework: (event) => {
        this.io.to(SINGLE_ROOM_CODE).emit('room:firework', event);
      },
      onEffect: (event) => {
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
        // Simulate physics at 30Hz, broadcast state snapshots at 10Hz (every 3 ticks) for ultra-low CPU & mobile lag
        if (this.tickCounter % 3 === 0) {
          this.io.to(SINGLE_ROOM_CODE).emit('room:state', this.engine.getSnapshot(now));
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
