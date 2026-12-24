import {
  BLUE_SPAWN,
  CAMPFIRE,
  CANDY_CANES,
  CENTER_TREE,
  FIREWORK_HILL,
  GIANT_SNOWMEN,
  ICE_POND,
  MAP_HEIGHT,
  MAP_WIDTH,
  MAP_ZONES,
  PINE_TREES,
  PLAYER_RADIUS,
  RECT_OBSTACLES,
  RED_SPAWN,
} from '@shared/constants';
import type {
  FireworkEvent,
  GiftBoxState,
  HitEffectEvent,
  OrnamentKind,
  OrnamentState,
  PlayerState,
  RoomSnapshot,
  SnowballState,
} from '@shared/types';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  gravity?: number;
}

interface FloatingLabel {
  x: number;
  y: number;
  text: string;
  life: number;
  maxLife: number;
  color: string;
}

interface Snowflake {
  x: number;
  y: number;
  r: number;
  speedY: number;
  drift: number;
  phase: number;
}

export class Renderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private cameraX = CENTER_TREE.x;
  private cameraY = CENTER_TREE.y;
  public spectatorMode = false;
  public zoom = 1;
  private smoothPlayers = new Map<string, { x: number; y: number }>();
  private particles: Particle[] = [];
  private labels: FloatingLabel[] = [];
  private snowflakes: Snowflake[] = [];
  private lastFrameTime = performance.now();
  private activeZoneId: string | null = null;
  private activeZoneColor = '#fde047';
  private zoneAuraAlpha = 0;
  private viewW = window.innerWidth;
  private viewH = window.innerHeight;
  private lowPowerMobile = false;
  private nameWidthCache = new Map<string, number>();
  private chatWidthCache = new Map<string, number>();

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    this.ctx = ctx;
    this.resize();
    this.initSnowflakes();
    window.addEventListener('resize', () => this.resize());
  }

  private isLowPowerMobile(): boolean {
    return this.lowPowerMobile;
  }

  private resize(): void {
    this.viewW = window.innerWidth;
    this.viewH = window.innerHeight;
    this.lowPowerMobile = this.viewW <= 960 || this.viewH <= 520;
    const dpr = this.lowPowerMobile ? 1 : Math.min(window.devicePixelRatio || 1, 1.5);
    this.canvas.width = Math.floor(this.viewW * dpr);
    this.canvas.height = Math.floor(this.viewH * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  public getCameraPos(): { x: number; y: number } {
    return { x: this.cameraX, y: this.cameraY };
  }

  public resetClock(): void {
    this.lastFrameTime = performance.now();
  }

  private measureCached(cache: Map<string, number>, text: string): number {
    let w = cache.get(text);
    if (w !== undefined) return w;
    if (cache.size > 300) cache.clear();
    w = this.ctx.measureText(text).width;
    cache.set(text, w);
    return w;
  }

  private initSnowflakes(): void {
    this.snowflakes = [];
    const count = this.isLowPowerMobile() ? 28 : 60;
    for (let i = 0; i < count; i++) {
      this.snowflakes.push({
        x: Math.random() * window.innerWidth,
        y: Math.random() * window.innerHeight,
        r: 1.2 + Math.random() * 2.4,
        speedY: 22 + Math.random() * 40,
        drift: 12 + Math.random() * 18,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  private pushParticle(p: Particle): void {
    const cap = this.lowPowerMobile ? 110 : 220;
    if (this.particles.length >= cap) return;
    this.particles.push(p);
  }

  private pushLabel(lb: FloatingLabel): void {
    if (this.labels.length >= 24) {
      this.labels.shift();
    }
    this.labels.push(lb);
  }

  public setCamera(x: number, y: number): void {
    this.cameraX = Math.max(0, Math.min(MAP_WIDTH, x));
    this.cameraY = Math.max(0, Math.min(MAP_HEIGHT, y));
  }

  public panCamera(dxScreen: number, dyScreen: number): void {
    this.setCamera(this.cameraX + dxScreen / this.zoom, this.cameraY + dyScreen / this.zoom);
  }

  public setZoom(z: number): void {
    this.zoom = Math.max(0.45, Math.min(1.5, z));
  }

  public getMiniMapRect(w: number): { mx: number; my: number; mw: number; mh: number } {
    const isSmall = w < 820 || window.innerHeight <= 520;
    const mw = isSmall ? 96 : 156;
    const mh = Math.round((mw * MAP_HEIGHT) / MAP_WIDTH);
    const mx = w - mw - 10;
    const my = isSmall ? 54 : 66;
    return { mx, my, mw, mh };
  }

  public triggerZoneEntry(x: number, y: number, zoneId: string | null, color: string): void {
    this.activeZoneId = zoneId;
    this.activeZoneColor = color;
    if (!zoneId) return;

    this.zoneAuraAlpha = 0.85;
    // Celebratory ring burst around the player upon entering a new festive zone
    for (let i = 0; i < 16; i++) {
      const a = (Math.PI * 2 * i) / 16;
      const spd = 55 + Math.random() * 75;
      this.pushParticle({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        life: 0.65 + Math.random() * 0.3,
        maxLife: 0.95,
        size: 2.5 + Math.random() * 2.5,
        color: i % 3 === 0 ? '#ffffff' : color,
        gravity: -18,
      });
    }
  }

  public spawnFirework(ev: FireworkEvent): void {
    const count = this.isLowPowerMobile() ? 24 : 38;
    for (let i = 0; i < count; i++) {
      const a = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.15;
      const spd = 70 + Math.random() * 190;
      this.pushParticle({
        x: ev.x,
        y: ev.y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        life: 0.9 + Math.random() * 0.5,
        maxLife: 1.4,
        size: 2.5 + Math.random() * 2.5,
        color: i % 3 === 0 ? '#ffffff' : ev.color,
        gravity: 95,
      });
    }
    this.pushLabel({
      x: ev.x,
      y: ev.y - 16,
      text: `🎆 ${ev.launchedBy}`,
      life: 1.6,
      maxLife: 1.6,
      color: '#ffd166',
    });
  }

  public spawnEffect(ev: HitEffectEvent): void {
    const colorMap: Record<HitEffectEvent['kind'], string> = {
      splat: '#ffffff',
      freeze: '#7dd3fc',
      thaw: '#fb923c',
      shield: '#38bdf8',
      gift: '#ffd166',
      ornament: '#34d399',
      secret_draw: '#ffd166',
    };
    // Ignore far-away off-screen visual particles to keep 60fps with 50 players
    if (!this.inView(ev.x, ev.y, 180, this.viewW, this.viewH)) return;
    const count = ev.kind === 'secret_draw' || ev.kind === 'freeze' ? 18 : 9;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 40 + Math.random() * 120;
      this.pushParticle({
        x: ev.x,
        y: ev.y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        life: 0.45 + Math.random() * 0.35,
        maxLife: 0.8,
        size: 2 + Math.random() * 3,
        color: colorMap[ev.kind],
        gravity: ev.kind === 'secret_draw' ? -30 : 40,
      });
    }
    if (ev.label) {
      this.pushLabel({
        x: ev.x,
        y: ev.y - 20,
        text: ev.label,
        life: 1.8,
        maxLife: 1.8,
        color: colorMap[ev.kind],
      });
    }
  }

  private inView(x: number, y: number, pad: number, w: number, h: number): boolean {
    const halfW = w / (2 * this.zoom) + pad;
    const halfH = h / (2 * this.zoom) + pad;
    return Math.abs(x - this.cameraX) <= halfW && Math.abs(y - this.cameraY) <= halfH;
  }

  public render(snapshot: RoomSnapshot | null, localPlayerId: string): void {
    const nowPerf = performance.now();
    const dt = Math.min((nowPerf - this.lastFrameTime) / 1000, 0.05);
    this.lastFrameTime = nowPerf;
    const now = Date.now();
    const w = this.viewW;
    const h = this.viewH;
    const ctx = this.ctx;

    // Update smooth positions (with gentle velocity prediction for silky 60fps between 10Hz server updates)
    if (snapshot) {
      const activeIds = new Set<string>();
      for (const p of snapshot.players) {
        activeIds.add(p.id);
        const cur = this.smoothPlayers.get(p.id);
        if (!cur || Math.hypot(p.x - cur.x, p.y - cur.y) > 220) {
          this.smoothPlayers.set(p.id, { x: p.x, y: p.y });
        } else {
          // Extrapolate slightly with server velocity then blend smoothly toward authoritative pos
          cur.x += p.vx * dt * 0.55;
          cur.y += p.vy * dt * 0.55;
          const lerp = Math.min(1, dt * 12);
          cur.x += (p.x - cur.x) * lerp;
          cur.y += (p.y - cur.y) * lerp;
        }
      }
      for (const id of this.smoothPlayers.keys()) {
        if (!activeIds.has(id)) this.smoothPlayers.delete(id);
      }

      if (!this.spectatorMode) {
        const me = this.smoothPlayers.get(localPlayerId);
        if (me) {
          this.cameraX += (me.x - this.cameraX) * Math.min(1, dt * 8);
          this.cameraY += (me.y - this.cameraY) * Math.min(1, dt * 8);
        }
      }
    } else if (!this.spectatorMode) {
      this.cameraX = CENTER_TREE.x + Math.cos(now * 0.00025) * 140;
      this.cameraY = CENTER_TREE.y + 40 + Math.sin(now * 0.0002) * 70;
    }

    // Campfire embers (only when campfire is in view)
    if (this.inView(CAMPFIRE.x, CAMPFIRE.y, 120, w, h) && Math.random() < dt * 10) {
      this.pushParticle({
        x: CAMPFIRE.x + (Math.random() - 0.5) * 20,
        y: CAMPFIRE.y + (Math.random() - 0.5) * 12,
        vx: (Math.random() - 0.5) * 18,
        vy: -25 - Math.random() * 32,
        life: 0.9,
        maxLife: 0.9,
        size: 2.4,
        color: Math.random() < 0.5 ? '#fb923c' : '#fde047',
      });
    }

    // Outer winter night background
    ctx.fillStyle = '#0c1b33';
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.scale(this.zoom, this.zoom);
    ctx.translate(-Math.round(this.cameraX), -Math.round(this.cameraY));

    this.drawWorldGround(ctx, snapshot, now);
    this.drawThemedZones(ctx, now);
    this.drawIcePond(ctx, now);
    this.drawFireworkHill(ctx, now);
    this.drawCampfire(ctx, now);
    this.drawReindeerSleigh(ctx, now);
    this.drawObstacles(ctx, now, w, h);
    this.drawPineTrees(ctx, w, h);
    this.drawGiantSnowmen(ctx, w, h);
    this.drawCandyCanes(ctx, w, h);

    if (snapshot) {
      for (const o of snapshot.ornaments) {
        if (this.inView(o.x, o.y, 40, w, h)) {
          this.drawGroundOrnament(ctx, o, now);
        }
      }
      for (const g of snapshot.giftBoxes) {
        if (this.inView(g.x, g.y, 40, w, h)) {
          this.drawGiftBox(ctx, g, now);
        }
      }
    }

    if (this.inView(CENTER_TREE.x, CENTER_TREE.y, 260, w, h)) {
      this.drawCenterTree(ctx, snapshot, now);
    }
    if (snapshot && snapshot.mode === 'plaza') {
      for (const chest of snapshot.plazaGiftBoxes || []) {
        if (this.inView(chest.x, chest.y, 110, w, h)) {
          this.drawSecretGiftChest(
            ctx,
            chest.x,
            chest.y,
            chest.label || '🎁 Hộp Quà Bí Mật',
            now,
            chest.spawnedAt
          );
        }
      }
    }

    if (snapshot) {
      const visiblePlayers = snapshot.players
        .filter((p) => {
          const pos = this.smoothPlayers.get(p.id) ?? { x: p.x, y: p.y };
          return this.inView(pos.x, pos.y, 120, w, h);
        })
        .sort((a, b) => a.y - b.y);

      const crowdScale = visiblePlayers.length > 18 ? 0.35 : visiblePlayers.length > 10 ? 0.65 : 1;
      for (const p of visiblePlayers) {
        const pos = this.smoothPlayers.get(p.id) ?? { x: p.x, y: p.y };
        this.emitZoneMovementParticles(p, pos.x, pos.y, dt * crowdScale);
        this.drawPlayer(ctx, p, pos.x, pos.y, p.id === localPlayerId, now);
      }

      for (const sb of snapshot.snowballs) {
        if (this.inView(sb.x, sb.y, 40, w, h)) {
          this.drawSnowball(ctx, sb);
        }
      }
    }

    this.updateAndDrawParticles(ctx, dt);
    this.updateAndDrawLabels(ctx, dt);

    ctx.restore();

    // Screen-space falling snow
    this.updateAndDrawSnowfall(ctx, w, h, dt, now);

    // Subtle atmospheric screen-edge tint matching the player's current festive zone
    this.drawZoneScreenAtmosphere(ctx, w, h, dt);
  }

  private emitZoneMovementParticles(
    p: PlayerState,
    x: number,
    y: number,
    dt: number
  ): void {
    const moving = Math.hypot(p.vx, p.vy) > 25;
    // Find which zone this player is currently inside
    let zoneId: string | null = null;
    for (const z of MAP_ZONES) {
      const dx = x - z.x;
      const dy = y - z.y;
      if (dx * dx + dy * dy <= z.r * z.r) {
        zoneId = z.id;
        break;
      }
    }
    if (!zoneId) return;

    const rate = this.lowPowerMobile ? (moving ? 5 : 1) : moving ? 9 : 2;
    if (this.particles.length >= (this.lowPowerMobile ? 95 : 180)) return;
    if (Math.random() >= dt * rate) return;

    switch (zoneId) {
      case 'ice_zone':
        // Sparkling ice skate spray
        this.particles.push({
          x: x + (Math.random() - 0.5) * 14,
          y: y + PLAYER_RADIUS - 2,
          vx: -p.vx * 0.18 + (Math.random() - 0.5) * 24,
          vy: -p.vy * 0.18 + (Math.random() - 0.5) * 24,
          life: 0.55,
          maxLife: 0.55,
          size: 2.5 + Math.random() * 2,
          color: Math.random() < 0.5 ? '#e0f2fe' : '#38bdf8',
        });
        break;
      case 'campfire_zone':
        // Warm rising embers around players near the campfire
        this.particles.push({
          x: x + (Math.random() - 0.5) * 24,
          y: y + (Math.random() - 0.5) * 16,
          vx: (Math.random() - 0.5) * 16,
          vy: -28 - Math.random() * 28,
          life: 0.75,
          maxLife: 0.75,
          size: 2.4,
          color: Math.random() < 0.5 ? '#fb923c' : '#fde047',
        });
        break;
      case 'cocoa_zone':
        // Cozy rising hot cocoa steam wisps
        this.particles.push({
          x: x + (Math.random() - 0.5) * 22,
          y: y - 4,
          vx: (Math.random() - 0.5) * 10,
          vy: -22 - Math.random() * 18,
          life: 0.9,
          maxLife: 0.9,
          size: 3.5 + Math.random() * 2,
          color: Math.random() < 0.6 ? 'rgba(255, 247, 237, 0.7)' : '#fcd34d',
        });
        break;
      case 'candy_zone':
        // Sweet peppermint red/pink/white sparkles
        this.particles.push({
          x: x + (Math.random() - 0.5) * 22,
          y: y + PLAYER_RADIUS - 4,
          vx: (Math.random() - 0.5) * 35,
          vy: -18 - Math.random() * 25,
          life: 0.65,
          maxLife: 0.65,
          size: 2.8,
          color: ['#f472b6', '#fb7185', '#ffffff'][Math.floor(Math.random() * 3)],
        });
        break;
      case 'snowman_zone':
        // Chilly swirling frost flakes
        this.particles.push({
          x: x + (Math.random() - 0.5) * 28,
          y: y + (Math.random() - 0.5) * 24,
          vx: (Math.random() - 0.5) * 32,
          vy: 10 + Math.random() * 20,
          life: 0.7,
          maxLife: 0.7,
          size: 2.6,
          color: Math.random() < 0.5 ? '#ffffff' : '#bae6fd',
        });
        break;
      case 'workshop_zone':
        // Festive gift confetti
        this.particles.push({
          x: x + (Math.random() - 0.5) * 20,
          y: y - 6,
          vx: (Math.random() - 0.5) * 40,
          vy: -25 - Math.random() * 20,
          life: 0.7,
          maxLife: 0.7,
          size: 2.6,
          color: ['#ef4444', '#10b981', '#ffd166'][Math.floor(Math.random() * 3)],
          gravity: 55,
        });
        break;
      case 'reindeer_zone':
        // Golden sleigh-bell stardust trail
        this.particles.push({
          x: x + (Math.random() - 0.5) * 18,
          y: y + PLAYER_RADIUS - 4,
          vx: -p.vx * 0.12 + (Math.random() - 0.5) * 18,
          vy: -12 - Math.random() * 18,
          life: 0.65,
          maxLife: 0.65,
          size: 2.8,
          color: Math.random() < 0.5 ? '#ffd166' : '#fbbf24',
        });
        break;
      case 'firework_zone':
        // Twinkling purple & gold magic stars
        this.particles.push({
          x: x + (Math.random() - 0.5) * 30,
          y: y + (Math.random() - 0.5) * 26,
          vx: (Math.random() - 0.5) * 22,
          vy: -24 - Math.random() * 24,
          life: 0.8,
          maxLife: 0.8,
          size: 2.8,
          color: ['#c084fc', '#f472b6', '#fde047'][Math.floor(Math.random() * 3)],
        });
        break;
      case 'plaza':
        // Soft golden Christmas tree fairy dust
        if (moving) {
          this.particles.push({
            x: x + (Math.random() - 0.5) * 20,
            y: y + PLAYER_RADIUS - 4,
            vx: (Math.random() - 0.5) * 16,
            vy: -14 - Math.random() * 16,
            life: 0.6,
            maxLife: 0.6,
            size: 2.2,
            color: Math.random() < 0.5 ? '#fde047' : '#ffffff',
          });
        }
        break;
    }
  }

  private drawZoneScreenAtmosphere(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    dt: number
  ): void {
    const targetAlpha = this.activeZoneId ? 0.14 : 0;
    this.zoneAuraAlpha += (targetAlpha - this.zoneAuraAlpha) * Math.min(1, dt * 3.5);
    if (this.zoneAuraAlpha < 0.01) return;

    // Fast inset border glow (zero radialGradient allocation per frame)
    ctx.save();
    ctx.strokeStyle = this.activeZoneColor;
    ctx.globalAlpha = this.zoneAuraAlpha;
    ctx.lineWidth = 22;
    ctx.strokeRect(0, 0, w, h);
    ctx.restore();
  }

  private drawWorldGround(
    ctx: CanvasRenderingContext2D,
    snapshot: RoomSnapshot | null,
    now: number
  ): void {
    // Fast flat snowy ground (zero giant 3200x2400 radialGradient allocation per frame)
    ctx.fillStyle = '#dcebfa';
    ctx.fillRect(0, 0, MAP_WIDTH, MAP_HEIGHT);

    // Connecting snowy village roads from center to cardinal zones
    ctx.strokeStyle = 'rgba(255, 248, 225, 0.58)';
    ctx.lineWidth = 64;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(460, 1200);
    ctx.lineTo(2740, 1200);
    ctx.moveTo(1600, 440);
    ctx.lineTo(1600, 1960);
    ctx.stroke();

    // Central plaza ring
    ctx.beginPath();
    ctx.arc(CENTER_TREE.x, CENTER_TREE.y + 40, 240, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 248, 220, 0.45)';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(217, 179, 108, 0.5)';
    ctx.stroke();

    // Arena team bases
    if (snapshot?.mode === 'arena') {
      ctx.fillStyle = 'rgba(239, 68, 68, 0.16)';
      ctx.beginPath();
      ctx.arc(RED_SPAWN.x, RED_SPAWN.y, 150, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.5)';
      ctx.stroke();

      ctx.fillStyle = 'rgba(59, 130, 246, 0.16)';
      ctx.beginPath();
      ctx.arc(BLUE_SPAWN.x, BLUE_SPAWN.y, 150, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(59, 130, 246, 0.5)';
      ctx.stroke();
    }

    // Map border fence
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, MAP_WIDTH - 10, MAP_HEIGHT - 10);

    // Fast flat festive glow around center tree
    const pulse = 0.12 + Math.sin(now * 0.003) * 0.04;
    ctx.fillStyle = `rgba(255, 215, 102, ${pulse})`;
    ctx.beginPath();
    ctx.arc(CENTER_TREE.x, CENTER_TREE.y, 210, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawThemedZones(ctx: CanvasRenderingContext2D, _now: number): void {
    // Keep clean subtle zone title labels without visible boundary circles
    const subtleZones = MAP_ZONES.filter(
      (z) => z.id !== 'plaza' && z.id !== 'ice_zone' && z.id !== 'firework_zone'
    );
    for (const z of subtleZones) {
      ctx.save();
      ctx.font = 'bold 14px Segoe UI, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(30, 41, 59, 0.78)';
      ctx.fillText(`${z.emoji} ${z.name}`, z.x, z.y + z.r * 0.88);
      ctx.restore();
    }
  }

  private drawFireworkHill(ctx: CanvasRenderingContext2D, now: number): void {
    const { x, y, r } = FIREWORK_HILL;
    ctx.save();
    ctx.fillStyle = 'rgba(168, 85, 247, 0.14)';
    ctx.beginPath();
    ctx.arc(x, y, r * 0.85, 0, Math.PI * 2);
    ctx.fill();

    // Fast geometric twinkling stars (no emoji fillText)
    ctx.fillStyle = '#fde047';
    for (let i = 0; i < 5; i++) {
      const a = (Math.PI * 2 * i) / 5 + now * 0.0003;
      ctx.beginPath();
      ctx.arc(x + Math.cos(a) * 90, y + Math.sin(a) * 90, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.font = 'bold 14px Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#581c87';
    ctx.fillText('🎆 Đồi Pháo Hoa (Bắn Pháo Hoa x2!)', x, y + 6);
    ctx.restore();
  }

  private drawReindeerSleigh(ctx: CanvasRenderingContext2D, _now: number): void {
    const sx = 2560;
    const sy = 1290;
    ctx.save();
    // Sleigh runners
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(sx - 55, sy + 24);
    ctx.lineTo(sx + 55, sy + 24);
    ctx.stroke();

    // Red sleigh body
    ctx.fillStyle = '#b91c1c';
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(sx - 46, sy - 16, 92, 36, 10);
    ctx.fill();
    ctx.stroke();

    ctx.font = '20px Segoe UI Emoji, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('🛷 🦌 🦌', sx, sy + 8);
    ctx.restore();
  }

  private drawIcePond(ctx: CanvasRenderingContext2D, now: number): void {
    ctx.save();
    ctx.beginPath();
    ctx.arc(ICE_POND.x, ICE_POND.y, ICE_POND.r, 0, Math.PI * 2);
    ctx.fillStyle = '#7dd3fc';
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#e0f2fe';
    ctx.stroke();

    ctx.strokeStyle = `rgba(255, 255, 255, ${0.42 + Math.sin(now * 0.004) * 0.15})`;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(ICE_POND.x - 110, ICE_POND.y - 60);
    ctx.lineTo(ICE_POND.x - 20, ICE_POND.y - 120);
    ctx.moveTo(ICE_POND.x + 30, ICE_POND.y + 80);
    ctx.lineTo(ICE_POND.x + 120, ICE_POND.y + 20);
    ctx.stroke();

    ctx.fillStyle = 'rgba(12, 74, 110, 0.65)';
    ctx.font = 'bold 16px Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('⛸️ Hồ Băng Trượt Khổng Lồ', ICE_POND.x, ICE_POND.y + 6);
    ctx.restore();
  }

  private drawCampfire(ctx: CanvasRenderingContext2D, now: number): void {
    const flicker = Math.sin(now * 0.015) * 4;
    ctx.fillStyle = 'rgba(251, 146, 60, 0.22)';
    ctx.beginPath();
    ctx.arc(CAMPFIRE.x, CAMPFIRE.y, 95 + flicker, 0, Math.PI * 2);
    ctx.fill();

    // Cozy log benches around campfire
    ctx.fillStyle = '#92400e';
    ctx.fillRect(CAMPFIRE.x - 95, CAMPFIRE.y - 24, 18, 48);
    ctx.fillRect(CAMPFIRE.x + 77, CAMPFIRE.y - 24, 18, 48);

    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(CAMPFIRE.x - 22, CAMPFIRE.y - 12);
    ctx.lineTo(CAMPFIRE.x + 22, CAMPFIRE.y + 12);
    ctx.moveTo(CAMPFIRE.x + 22, CAMPFIRE.y - 12);
    ctx.lineTo(CAMPFIRE.x - 22, CAMPFIRE.y + 12);
    ctx.stroke();

    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.arc(CAMPFIRE.x, CAMPFIRE.y, 16 + flicker * 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(CAMPFIRE.x, CAMPFIRE.y - 2, 8.5, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawObstacles(
    ctx: CanvasRenderingContext2D,
    now: number,
    w: number,
    h: number
  ): void {
    for (const r of RECT_OBSTACLES) {
      if (!this.inView(r.x + r.w / 2, r.y + r.h / 2, Math.max(r.w, r.h), w, h)) continue;

      if (r.kind === 'snow_wall') {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.16)';
        ctx.fillRect(r.x + 5, r.y + 6, r.w, r.h);
        ctx.fillStyle = '#f1f5f9';
        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(r.x, r.y, r.w, r.h, 10);
        ctx.fill();
        ctx.stroke();
        continue;
      }

      // Buildings: cabin / workshop / cafe
      ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
      ctx.fillRect(r.x + 8, r.y + 10, r.w, r.h);

      const wallColor =
        r.kind === 'workshop' ? '#991b1b' : r.kind === 'cafe' ? '#78350f' : '#7c2d12';
      ctx.fillStyle = wallColor;
      ctx.fillRect(r.x, r.y, r.w, r.h);

      // Snowy roof
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(r.x - 5, r.y - 6, r.w + 10, r.h * 0.54);
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 2;
      ctx.strokeRect(r.x - 5, r.y - 6, r.w + 10, r.h * 0.54);

      const winGlow = 0.85 + Math.sin(now * 0.003 + r.x) * 0.1;
      ctx.fillStyle = `rgba(254, 240, 138, ${winGlow})`;
      ctx.fillRect(r.x + 22, r.y + r.h - 36, 28, 22);
      ctx.fillRect(r.x + r.w - 50, r.y + r.h - 36, 28, 22);

      ctx.fillStyle = '#451a03';
      ctx.fillRect(r.x + r.w / 2 - 14, r.y + r.h - 40, 28, 40);

      if (r.label) {
        ctx.font = 'bold 13px Segoe UI, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#1e293b';
        ctx.fillText(r.label, r.x + r.w / 2, r.y + r.h * 0.28);
      }
    }
  }

  private drawPineTrees(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    for (const t of PINE_TREES) {
      if (!this.inView(t.x, t.y, t.r + 20, w, h)) continue;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.18)';
      ctx.beginPath();
      ctx.arc(t.x + 6, t.y + 8, t.r, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#14532d';
      ctx.beginPath();
      ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#166534';
      ctx.beginPath();
      ctx.arc(t.x - 3, t.y - 3, t.r * 0.72, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.arc(t.x - 5, t.y - 5, t.r * 0.34, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawGiantSnowmen(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    for (const s of GIANT_SNOWMEN) {
      if (!this.inView(s.x, s.y, s.r + 20, w, h)) continue;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.18)';
      ctx.beginPath();
      ctx.arc(s.x + 5, s.y + 7, s.r, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Scarf & Top hat
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r * 0.65, 0.2, Math.PI - 0.2);
      ctx.stroke();

      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.arc(s.x, s.y - 4, s.r * 0.42, 0, Math.PI * 2);
      ctx.fill();

      // Carrot nose
      ctx.fillStyle = '#f97316';
      ctx.beginPath();
      ctx.arc(s.x, s.y + 8, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawCandyCanes(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    for (const c of CANDY_CANES) {
      if (!this.inView(c.x, c.y, c.r + 20, w, h)) continue;
      ctx.fillStyle = 'rgba(236, 72, 153, 0.22)';
      ctx.beginPath();
      ctx.arc(c.x, c.y, c.r + 10, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#e11d48';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(c.x, c.y, c.r * 0.78, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.font = '18px Segoe UI Emoji, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('🍬', c.x, c.y);
    }
  }

  private drawCenterTree(
    ctx: CanvasRenderingContext2D,
    snapshot: RoomSnapshot | null,
    now: number
  ): void {
    const { x, y, r } = CENTER_TREE;

    ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
    ctx.beginPath();
    ctx.arc(x + 10, y + 14, r + 6, 0, Math.PI * 2);
    ctx.fill();

    const layers = [
      { rad: r + 5, col: '#064e3b' },
      { rad: r * 0.78, col: '#047857' },
      { rad: r * 0.52, col: '#10b981' },
    ];
    for (const l of layers) {
      ctx.fillStyle = l.col;
      ctx.beginPath();
      ctx.arc(x, y, l.rad, 0, Math.PI * 2);
      ctx.fill();
    }

    const lightColors = ['#fde047', '#f43f5e', '#38bdf8', '#a855f7'];
    for (let i = 0; i < 16; i++) {
      const a = (Math.PI * 2 * i) / 16 + now * 0.0004;
      const lx = x + Math.cos(a) * (r * 0.74);
      const ly = y + Math.sin(a) * (r * 0.74);
      const blink = 0.55 + Math.sin(now * 0.008 + i * 1.3) * 0.45;
      ctx.fillStyle = lightColors[i % lightColors.length];
      ctx.globalAlpha = blink;
      ctx.beginPath();
      ctx.arc(lx, ly, 4.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    if (snapshot) {
      for (const o of snapshot.treeOrnaments) {
        this.drawOrnamentIcon(ctx, x + o.offsetX, y + o.offsetY, o.kind, 8.5);
      }
    }

    ctx.fillStyle = '#ffd166';
    ctx.font = '32px Segoe UI Emoji, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('⭐', x, y);
  }

  private drawSecretGiftChest(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    label: string,
    now: number,
    spawnedAt = 0
  ): void {
    // Smooth sky-drop bounce when a gift box spawns randomly on the map
    const age = spawnedAt > 0 ? Math.max(0, now - spawnedAt) : 1000;
    let dropOffset = 0;
    let shadowScale = 1;
    if (age < 550) {
      const t = age / 550;
      const bounce =
        t < 0.65
          ? 1 - Math.pow(t / 0.65, 2)
          : Math.sin(((t - 0.65) / 0.35) * Math.PI) * 0.22;
      dropOffset = -bounce * 95;
      shadowScale = Math.max(0.35, 1 - bounce * 0.6);
    }

    const bob = Math.sin(now * 0.005 + x * 0.01) * 3;
    const pulse = 0.22 + Math.sin(now * 0.006 + y * 0.01) * 0.08;
    const drawY = y + bob + dropOffset;

    // Ground shadow
    ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
    ctx.beginPath();
    ctx.ellipse(x, y + 20, 22 * shadowScale, 8 * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();

    // Fast flat translucent aura (zero radialGradient allocation per frame)
    ctx.fillStyle = `rgba(255, 209, 102, ${pulse})`;
    ctx.beginPath();
    ctx.arc(x, drawY, 40, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#dc2626';
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(x - 22, drawY - 18, 44, 36, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffd166';
    ctx.fillRect(x - 4, drawY - 18, 8, 36);
    ctx.fillRect(x - 22, drawY - 4, 44, 8);

    // Ribbon bow on top of the gift box
    ctx.fillStyle = '#fde047';
    ctx.strokeStyle = '#b45309';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(x - 7, drawY - 21, 7, 4.5, -0.35, 0, Math.PI * 2);
    ctx.ellipse(x + 7, drawY - 21, 7, 4.5, 0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, drawY - 19, 3.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.font = 'bold 12px Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#0f172a';
    ctx.fillText(label, x + 1, y + 34);
    ctx.fillStyle = '#b45309';
    ctx.fillText(label, x, y + 33);
  }

  private drawGroundOrnament(
    ctx: CanvasRenderingContext2D,
    o: OrnamentState,
    now: number
  ): void {
    const bob = Math.sin(now * 0.0055 + o.x * 0.03) * 3.5;
    const drawY = o.y + bob;

    // Soft ground shadow so the Christmas decoration floats nicely above the snow
    ctx.fillStyle = 'rgba(15, 23, 42, 0.2)';
    ctx.beginPath();
    ctx.ellipse(o.x, o.y + 15, 13, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Subtle festive sparkle halo
    const sparkleAlpha = 0.22 + Math.sin(now * 0.008 + o.y) * 0.1;
    ctx.strokeStyle = `rgba(255, 224, 102, ${sparkleAlpha + 0.25})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(o.x, drawY, 18, 0, Math.PI * 2);
    ctx.stroke();

    // Detailed Christmas decoration icon
    this.drawOrnamentIcon(ctx, o.x, drawY, o.kind, 14);

    // Fast vector quiz badge above ornament (avoids expensive color emoji fillText)
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(o.x, drawY - 22, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.font = 'bold 10px Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffd166';
    ctx.fillText('?', o.x, drawY - 21.5);
    ctx.textBaseline = 'alphabetic';
  }

  private drawOrnamentIcon(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    kind: OrnamentKind,
    r: number
  ): void {
    ctx.save();
    ctx.translate(x, y);

    switch (kind) {
      case 'bauble_red': {
        // Gold hanging ring & cap
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = Math.max(1.2, r * 0.13);
        ctx.beginPath();
        ctx.arc(0, -r * 1.02, r * 0.22, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(-r * 0.28, -r * 0.92, r * 0.56, r * 0.28);

        // Glossy crimson bauble sphere
        ctx.fillStyle = '#dc2626';
        ctx.strokeStyle = '#7f1d1d';
        ctx.lineWidth = Math.max(1.2, r * 0.12);
        ctx.beginPath();
        ctx.arc(0, r * 0.08, r * 0.85, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Gold decorative zigzag band
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = Math.max(1.2, r * 0.14);
        ctx.beginPath();
        ctx.moveTo(-r * 0.72, r * 0.12);
        ctx.lineTo(-r * 0.36, -r * 0.12);
        ctx.lineTo(0, r * 0.16);
        ctx.lineTo(r * 0.36, -r * 0.12);
        ctx.lineTo(r * 0.72, r * 0.12);
        ctx.stroke();

        // White specular gloss highlight
        ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
        ctx.beginPath();
        ctx.ellipse(-r * 0.32, -r * 0.26, r * 0.22, r * 0.13, -0.6, 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case 'bauble_gold': {
        // Festive green Christmas wreath with red bow & berries!
        const outerR = r * 0.88;
        ctx.strokeStyle = '#15803d';
        ctx.lineWidth = Math.max(3, r * 0.44);
        ctx.beginPath();
        ctx.arc(0, 0, outerR * 0.72, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = '#22c55e';
        ctx.lineWidth = Math.max(1.5, r * 0.2);
        ctx.setLineDash([r * 0.35, r * 0.25]);
        ctx.beginPath();
        ctx.arc(0, 0, outerR * 0.72, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        // Tiny red holly berries around wreath
        ctx.fillStyle = '#ef4444';
        for (let i = 0; i < 4; i++) {
          const a = (Math.PI * 2 * i) / 4 + Math.PI / 4;
          ctx.beginPath();
          ctx.arc(Math.cos(a) * outerR * 0.72, Math.sin(a) * outerR * 0.72, r * 0.16, 0, Math.PI * 2);
          ctx.fill();
        }

        // Red ribbon bow at bottom/top of wreath
        ctx.fillStyle = '#dc2626';
        ctx.strokeStyle = '#7f1d1d';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(-r * 0.28, -outerR * 0.72, r * 0.3, r * 0.18, -0.3, 0, Math.PI * 2);
        ctx.ellipse(r * 0.28, -outerR * 0.72, r * 0.3, r * 0.18, 0.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.arc(0, -outerR * 0.72, r * 0.15, 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case 'candy_cane': {
        // Classic J-shaped red & white peppermint Candy Cane
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        // Dark outline for crisp contrast on snow
        ctx.strokeStyle = '#9f1239';
        ctx.lineWidth = Math.max(4, r * 0.52);
        ctx.beginPath();
        ctx.moveTo(-r * 0.18, r * 0.9);
        ctx.lineTo(-r * 0.18, -r * 0.35);
        ctx.arc(r * 0.22, -r * 0.35, r * 0.4, Math.PI, 0, false);
        ctx.stroke();

        // White cane body
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = Math.max(2.6, r * 0.36);
        ctx.beginPath();
        ctx.moveTo(-r * 0.18, r * 0.9);
        ctx.lineTo(-r * 0.18, -r * 0.35);
        ctx.arc(r * 0.22, -r * 0.35, r * 0.4, Math.PI, 0, false);
        ctx.stroke();

        // Red peppermint stripes
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = Math.max(2.4, r * 0.34);
        ctx.setLineDash([r * 0.28, r * 0.28]);
        ctx.beginPath();
        ctx.moveTo(-r * 0.18, r * 0.85);
        ctx.lineTo(-r * 0.18, -r * 0.35);
        ctx.arc(r * 0.22, -r * 0.35, r * 0.4, Math.PI, 0, false);
        ctx.stroke();
        ctx.setLineDash([]);

        // Cute green bow on stem
        ctx.fillStyle = '#16a34a';
        ctx.beginPath();
        ctx.ellipse(-r * 0.42, r * 0.15, r * 0.26, r * 0.15, -0.35, 0, Math.PI * 2);
        ctx.ellipse(r * 0.06, r * 0.15, r * 0.26, r * 0.15, 0.35, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.arc(-r * 0.18, r * 0.15, r * 0.13, 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case 'bell': {
        // Golden Christmas Jingle Bell with red ribbon bow
        ctx.fillStyle = '#facc15';
        ctx.strokeStyle = '#a16207';
        ctx.lineWidth = Math.max(1.2, r * 0.12);
        ctx.beginPath();
        ctx.moveTo(0, -r * 0.72);
        ctx.bezierCurveTo(r * 0.65, -r * 0.65, r * 0.68, r * 0.18, r * 0.92, r * 0.56);
        ctx.quadraticCurveTo(0, r * 0.78, -r * 0.92, r * 0.56);
        ctx.bezierCurveTo(-r * 0.68, r * 0.18, -r * 0.65, -r * 0.65, 0, -r * 0.72);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Clapper ball at bottom
        ctx.fillStyle = '#ca8a04';
        ctx.beginPath();
        ctx.arc(0, r * 0.74, r * 0.22, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Glossy highlight on bell
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
        ctx.lineWidth = Math.max(1.2, r * 0.14);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-r * 0.35, -r * 0.25);
        ctx.quadraticCurveTo(-r * 0.45, r * 0.1, -r * 0.55, r * 0.32);
        ctx.stroke();

        // Red ribbon bow & green holly on top
        ctx.fillStyle = '#16a34a';
        ctx.beginPath();
        ctx.ellipse(-r * 0.42, -r * 0.62, r * 0.28, r * 0.13, -0.5, 0, Math.PI * 2);
        ctx.ellipse(r * 0.42, -r * 0.62, r * 0.28, r * 0.13, 0.5, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.ellipse(-r * 0.28, -r * 0.78, r * 0.28, r * 0.18, -0.25, 0, Math.PI * 2);
        ctx.ellipse(r * 0.28, -r * 0.78, r * 0.28, r * 0.18, 0.25, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#991b1b';
        ctx.beginPath();
        ctx.arc(0, -r * 0.76, r * 0.14, 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case 'star': {
        // Crisp 5-pointed Golden Christmas Star
        const spikes = 5;
        const outer = r * 1.05;
        const inner = r * 0.46;
        ctx.beginPath();
        for (let i = 0; i < spikes * 2; i++) {
          const rad = i % 2 === 0 ? outer : inner;
          const angle = -Math.PI / 2 + (i * Math.PI) / spikes;
          const px = Math.cos(angle) * rad;
          const py = Math.sin(angle) * rad;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fillStyle = '#fde047';
        ctx.strokeStyle = '#d97706';
        ctx.lineWidth = Math.max(1.3, r * 0.13);
        ctx.fill();
        ctx.stroke();

        // Inner warm gold shine
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.22, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
    }

    ctx.restore();
  }

  private drawGiftBox(ctx: CanvasRenderingContext2D, g: GiftBoxState, now: number): void {
    const bob = Math.sin(now * 0.006 + g.x) * 3;
    const colors: Record<GiftBoxState['type'], string> = {
      mega: '#0ea5e9',
      shield: '#6366f1',
      speed: '#f59e0b',
      triple: '#10b981',
    };
    const emojis: Record<GiftBoxState['type'], string> = {
      mega: '❄️',
      shield: '🛡️',
      speed: '⚡',
      triple: '🎄',
    };

    ctx.fillStyle = colors[g.type];
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(g.x - 16, g.y - 16 + bob, 32, 32, 7);
    ctx.fill();
    ctx.stroke();

    ctx.font = '16px Segoe UI Emoji, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(emojis[g.type], g.x, g.y + bob);
  }

  private drawPlayer(
    ctx: CanvasRenderingContext2D,
    p: PlayerState,
    x: number,
    y: number,
    isLocal: boolean,
    now: number
  ): void {
    const speed = Math.hypot(p.vx, p.vy);
    const isMoving = speed > 15;
    const walkPhase = now * 0.016 + x * 0.01;
    const walkBob = isMoving ? Math.abs(Math.sin(walkPhase)) * 5 : Math.sin(now * 0.004 + y) * 1.2;
    const tilt = isMoving ? Math.sin(walkPhase) * 0.1 : 0;
    const shiverX = p.shiverUntil > now ? Math.sin(now * 0.06) * 4.5 : 0;
    const drawX = x + shiverX;
    const drawY = y - walkBob;
    const footSwing = isMoving ? Math.sin(walkPhase) * 5.5 : 0;

    // Periodic cute blink (unique phase per player id)
    const blinkSeed = (p.id.charCodeAt(p.id.length - 1) || 7) * 317;
    const isBlinking = (now + blinkSeed) % 3600 < 130;

    ctx.save();

    if (p.invulnerableUntil > now && Math.floor(now / 100) % 2 === 0) {
      ctx.globalAlpha = 0.55;
    }

    // Soft ground shadow
    ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
    ctx.beginPath();
    ctx.ellipse(x, y + PLAYER_RADIUS + 1, PLAYER_RADIUS * 0.92, 7.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Team ring or local golden ring + subtle aim direction arrow for local player
    if (p.team !== 'none') {
      ctx.strokeStyle = p.team === 'red' ? '#ef4444' : '#3b82f6';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(x, y + 3, PLAYER_RADIUS + 6, 0, Math.PI * 2);
      ctx.stroke();
    } else if (isLocal) {
      ctx.strokeStyle = 'rgba(255, 209, 102, 0.9)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(x, y + 3, PLAYER_RADIUS + 6, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (isLocal) {
      const ax = x + Math.cos(p.angle) * (PLAYER_RADIUS + 14);
      const ay = y + 3 + Math.sin(p.angle) * (PLAYER_RADIUS + 14);
      ctx.fillStyle = p.team === 'red' ? '#ef4444' : p.team === 'blue' ? '#3b82f6' : '#ffd166';
      ctx.beginPath();
      ctx.arc(ax, ay, 4.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Apply subtle chibi bounce tilt
    ctx.translate(drawX, drawY);
    ctx.rotate(tilt);

    const lookX = Math.cos(p.angle) * 4.2;
    const lookY = Math.sin(p.angle) * 2.6;
    const eq = p.equipped || {};

    // 0a. Equipped Aura (orbiting behind & around character)
    if (eq.aura) {
      this.drawCosmeticAura(ctx, eq.aura, now);
    }

    // 0b. Equipped Back accessory (wings / royal cape / gift sack)
    if (eq.back) {
      this.drawCosmeticBack(ctx, eq.back, now, walkPhase);
    }

    // 1. Cute kicking boots / feet
    const bootColor =
      p.skin === 'snowman' ? '#bae6fd' : p.skin === 'reindeer' ? '#451a03' : '#1e293b';
    ctx.fillStyle = bootColor;
    ctx.beginPath();
    ctx.ellipse(-7, 16 + footSwing * 0.5, 5.5, 4, 0, 0, Math.PI * 2);
    ctx.ellipse(7, 16 - footSwing * 0.5, 5.5, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    // 2. Chibi torso / body by skin
    if (p.skin === 'santa') {
      // Plump red Santa coat
      ctx.fillStyle = '#dc2626';
      ctx.strokeStyle = '#7f1d1d';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(0, 6, 17, 14, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // White fluffy coat hem
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.roundRect(-14, 12, 28, 5.5, 3);
      ctx.fill();

      // Black belt + gold buckle
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(-15.5, 7, 31, 4.5);
      ctx.fillStyle = '#ffd166';
      ctx.strokeStyle = '#b45309';
      ctx.lineWidth = 1.2;
      ctx.fillRect(-4, 6.2, 8, 6);
      ctx.strokeRect(-4, 6.2, 8, 6);
    } else if (p.skin === 'elf') {
      // Emerald green Elf tunic
      ctx.fillStyle = '#16a34a';
      ctx.strokeStyle = '#14532d';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(0, 6, 15.5, 13.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Festive red jagged collar + golden bell button
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.moveTo(-12, 0);
      ctx.lineTo(-6, 7);
      ctx.lineTo(0, 2);
      ctx.lineTo(6, 7);
      ctx.lineTo(12, 0);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(0, 8, 2.8, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.skin === 'reindeer') {
      // Cozy warm caramel Reindeer body + creamy belly
      ctx.fillStyle = '#a16207';
      ctx.strokeStyle = '#713f12';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(0, 6, 16, 13.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#fef3c7';
      ctx.beginPath();
      ctx.ellipse(0, 8, 9, 8.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Festive red scarf
      ctx.fillStyle = '#e11d48';
      ctx.beginPath();
      ctx.roundRect(-13, -2, 26, 5.5, 3);
      ctx.fill();
      ctx.fillStyle = '#fde047';
      ctx.fillRect(-5, -2, 3, 5.5);
      ctx.fillRect(4, -2, 3, 5.5);
    } else {
      // Fluffy Snowman lower snowball + coal buttons + scarf
      ctx.fillStyle = '#f8fafc';
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(0, 7, 17, 14, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Coal buttons
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.arc(0, 6, 2.2, 0, Math.PI * 2);
      ctx.arc(0, 12, 2.2, 0, Math.PI * 2);
      ctx.fill();

      // Fluttering red-green knit scarf
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.roundRect(-13, -3, 26, 5.5, 3);
      ctx.fill();
      ctx.fillStyle = '#dc2626';
      ctx.beginPath();
      ctx.roundRect(7, 0, 5.5, 11 + Math.sin(walkPhase) * 2, 2.5);
      ctx.fill();
    }

    // 3. Tiny swinging mittens / twig arms
    if (p.skin === 'snowman') {
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-15, 4);
      ctx.lineTo(-22, -1 - footSwing * 0.4);
      ctx.moveTo(15, 4);
      ctx.lineTo(22, -1 + footSwing * 0.4);
      ctx.stroke();
    } else {
      const mittenColor =
        p.skin === 'santa' ? '#ffffff' : p.skin === 'elf' ? '#ef4444' : '#78350f';
      ctx.fillStyle = mittenColor;
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(-16, 5 - footSwing * 0.4, 4.4, 0, Math.PI * 2);
      ctx.arc(16, 5 + footSwing * 0.4, 4.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // 4. Big adorable chibi head
    const headY = -7;
    if (p.skin === 'elf') {
      // Cute pointy elf ears sticking out
      ctx.fillStyle = '#fde68a';
      ctx.strokeStyle = '#92400e';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-12, headY - 2);
      ctx.lineTo(-20, headY - 6);
      ctx.lineTo(-13, headY + 3);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(12, headY - 2);
      ctx.lineTo(20, headY - 6);
      ctx.lineTo(13, headY + 3);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (p.skin === 'reindeer') {
      // Cute floppy reindeer ears
      ctx.fillStyle = '#a16207';
      ctx.beginPath();
      ctx.ellipse(-14, headY - 4, 5.5, 3, -0.4, 0, Math.PI * 2);
      ctx.ellipse(14, headY - 4, 5.5, 3, 0.4, 0, Math.PI * 2);
      ctx.fill();
    }

    const headColor =
      p.skin === 'snowman' ? '#ffffff' : p.skin === 'reindeer' ? '#b45309' : '#ffedd5';
    const headStroke =
      p.skin === 'snowman' ? '#94a3b8' : p.skin === 'reindeer' ? '#713f12' : '#d97706';

    ctx.fillStyle = headColor;
    ctx.strokeStyle = headStroke;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, headY, 13.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Reindeer cream muzzle
    if (p.skin === 'reindeer') {
      ctx.fillStyle = '#fef3c7';
      ctx.beginPath();
      ctx.ellipse(lookX * 0.55, headY + 4.5, 7.5, 5.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Santa fluffy cloud beard!
    if (p.skin === 'santa') {
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(-6 + lookX * 0.3, headY + 7, 5.5, 0, Math.PI * 2);
      ctx.arc(6 + lookX * 0.3, headY + 7, 5.5, 0, Math.PI * 2);
      ctx.arc(lookX * 0.35, headY + 9.5, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Rosy kawaii cheeks
    ctx.fillStyle = 'rgba(251, 113, 133, 0.52)';
    ctx.beginPath();
    ctx.ellipse(-7 + lookX * 0.5, headY + 2 + lookY * 0.3, 3.2, 2, 0, 0, Math.PI * 2);
    ctx.ellipse(7 + lookX * 0.5, headY + 2 + lookY * 0.3, 3.2, 2, 0, 0, Math.PI * 2);
    ctx.fill();

    // Glossy blinking kawaii eyes
    const eyeY = headY - 1.5 + lookY * 0.45;
    const eyeLeftX = -4.5 + lookX * 0.6;
    const eyeRightX = 4.5 + lookX * 0.6;
    if (isBlinking) {
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(eyeLeftX, eyeY + 1, 2.6, Math.PI, 0);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(eyeRightX, eyeY + 1, 2.6, Math.PI, 0);
      ctx.stroke();
    } else {
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(eyeLeftX, eyeY, 2.7, 0, Math.PI * 2);
      ctx.arc(eyeRightX, eyeY, 2.7, 0, Math.PI * 2);
      ctx.fill();
      // White sparkle dots in eyes
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(eyeLeftX - 0.9, eyeY - 0.9, 1, 0, Math.PI * 2);
      ctx.arc(eyeRightX - 0.9, eyeY - 0.9, 1, 0, Math.PI * 2);
      ctx.fill();
    }

    // Nose & happy smile
    if (p.skin === 'reindeer') {
      // Glowing glossy Rudolph red nose!
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(lookX * 0.75, headY + 2.5 + lookY * 0.4, 3.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fecaca';
      ctx.beginPath();
      ctx.arc(lookX * 0.75 - 1.1, headY + 1.4 + lookY * 0.4, 1.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.skin === 'snowman') {
      // Cute tapered orange carrot nose
      ctx.fillStyle = '#f97316';
      ctx.beginPath();
      ctx.moveTo(lookX * 0.5, headY + 0.5);
      ctx.lineTo(lookX * 0.5 + 8.5, headY + 2.5);
      ctx.lineTo(lookX * 0.5, headY + 4.5);
      ctx.closePath();
      ctx.fill();
    } else {
      // Cute tiny smile
      ctx.strokeStyle = '#7c2d12';
      ctx.lineWidth = 1.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(lookX * 0.55, headY + 2.2 + lookY * 0.3, 2.8, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();
    }

    // 5. Adorable Festive Hats & Antlers
    const pomBounce = Math.sin(walkPhase) * 2.5;
    if (p.skin === 'santa') {
      // Slouchy Santa hat + fluffy white fur brim + bouncing pom-pom
      ctx.fillStyle = '#dc2626';
      ctx.beginPath();
      ctx.moveTo(-13, headY - 8);
      ctx.quadraticCurveTo(0, headY - 30, 14, headY - 19 + pomBounce);
      ctx.lineTo(13, headY - 8);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.roundRect(-14, headY - 12, 28, 5.5, 3);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(14, headY - 19 + pomBounce, 4.3, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.skin === 'elf') {
      // Tall whimsical Elf hat with golden jingle bell
      ctx.fillStyle = '#15803d';
      ctx.beginPath();
      ctx.moveTo(-13, headY - 8);
      ctx.quadraticCurveTo(-2, headY - 32, 12, headY - 24 + pomBounce);
      ctx.lineTo(13, headY - 8);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.roundRect(-13.5, headY - 11.5, 27, 4.5, 2.5);
      ctx.fill();

      ctx.fillStyle = '#ffd166';
      ctx.beginPath();
      ctx.arc(12, headY - 24 + pomBounce, 3.8, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.skin === 'reindeer') {
      // Branching cute antlers + festive holly berry!
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      // Left antler
      ctx.moveTo(-7, headY - 11);
      ctx.lineTo(-12, headY - 24);
      ctx.moveTo(-10, headY - 18);
      ctx.lineTo(-16, headY - 20);
      ctx.moveTo(-11, headY - 21);
      ctx.lineTo(-6, headY - 25);
      // Right antler
      ctx.moveTo(7, headY - 11);
      ctx.lineTo(12, headY - 24);
      ctx.moveTo(10, headY - 18);
      ctx.lineTo(16, headY - 20);
      ctx.moveTo(11, headY - 21);
      ctx.lineTo(6, headY - 25);
      ctx.stroke();

      // Tiny glowing holly berry on right antler
      ctx.fillStyle = '#22c55e';
      ctx.beginPath();
      ctx.ellipse(9, headY - 12, 4, 2, -0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(8, headY - 12, 2.2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Dapper black Snowman top hat with red ribbon & holly leaf
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.roundRect(-14, headY - 12, 28, 3.8, 2);
      ctx.fill();
      ctx.beginPath();
      ctx.roundRect(-9.5, headY - 24, 19, 13, 3);
      ctx.fill();
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(-9.5, headY - 15, 19, 3);
      ctx.fillStyle = '#22c55e';
      ctx.beginPath();
      ctx.arc(7, headY - 14, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }

    // 6. Equipped Eyewear (on face) & Head accessory (top of head)
    if (eq.eyewear) {
      this.drawCosmeticEyewear(ctx, eq.eyewear, eyeLeftX, eyeRightX, eyeY);
    }
    if (eq.head) {
      this.drawCosmeticHead(ctx, eq.head, headY, now);
    }

    // Carrying ornament indicator
    if (p.carryingOrnament) {
      this.drawOrnamentIcon(ctx, 19, -15, p.carryingOrnament, 9.5);
    }

    // Ice Shield bubble
    if (p.hasShield) {
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.92)';
      ctx.fillStyle = 'rgba(56, 189, 248, 0.18)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, PLAYER_RADIUS + 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Frozen ice block overlay with countdown
    if (p.frozenUntil > now) {
      const secsLeft = Math.max(1, Math.ceil((p.frozenUntil - now) / 1000));
      ctx.fillStyle = 'rgba(125, 211, 252, 0.72)';
      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(-24, -28, 48, 52, 8);
      ctx.fill();
      ctx.stroke();
      ctx.font = 'bold 14px Segoe UI, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#0c4a6e';
      ctx.fillText(`❄️${secsLeft}s`, 0, 4);
    }

    ctx.restore();

    // Name tag (cached width avoids measureText every frame for 50 players)
    ctx.font = 'bold 12px Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    const nameY = y + PLAYER_RADIUS + 18;
    const displayName = p.name;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    const tw = this.measureCached(this.nameWidthCache, displayName) + 12;
    ctx.beginPath();
    ctx.roundRect(x - tw / 2, nameY - 11, tw, 16, 6);
    ctx.fill();
    ctx.fillStyle = isLocal ? '#ffd166' : '#ffffff';
    ctx.fillText(displayName, x, nameY + 1);

    // Fast geometric HP bar pills instead of emoji hearts
    if (p.team !== 'none') {
      const barY = y - PLAYER_RADIUS - 24;
      for (let h = 0; h < p.maxHp; h++) {
        ctx.fillStyle = h < p.hp ? '#ef4444' : 'rgba(255, 255, 255, 0.45)';
        ctx.beginPath();
        ctx.arc(x + (h - (p.maxHp - 1) / 2) * 11, barY, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (p.emote && p.emoteUntil > now) {
      const floatY = y - PLAYER_RADIUS - 40 - ((2600 - (p.emoteUntil - now)) / 2600) * 14;
      ctx.font = '24px Segoe UI Emoji, sans-serif';
      ctx.fillText(p.emote, x, floatY);
    }

    if (p.chatText && p.chatUntil > now) {
      const chatClip = p.chatText.slice(0, 32);
      ctx.font = '12.5px Segoe UI, sans-serif';
      const bw = Math.min(200, this.measureCached(this.chatWidthCache, chatClip) + 18);
      const bx = x - bw / 2;
      const by = y - PLAYER_RADIUS - 62;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, 24, 10);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#0f172a';
      ctx.fillText(chatClip, x, by + 16);
    }
  }

  private drawCosmeticAura(
    ctx: CanvasRenderingContext2D,
    auraId: string,
    now: number
  ): void {
    const count = 6;
    const radius = PLAYER_RADIUS + 14;
    ctx.save();
    if (auraId === 'aura_snow') {
      ctx.fillStyle = '#e0f2fe';
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.2;
      for (let i = 0; i < count; i++) {
        const a = (Math.PI * 2 * i) / count + now * 0.0022;
        const ax = Math.cos(a) * radius;
        const ay = Math.sin(a) * radius * 0.72 + 2;
        ctx.beginPath();
        ctx.arc(ax, ay, 3.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    } else if (auraId === 'aura_gold') {
      // Fast vector 4-point gold sparkles (avoids 5 emoji fillText calls per player)
      ctx.fillStyle = '#fde047';
      for (let i = 0; i < 5; i++) {
        const a = (Math.PI * 2 * i) / 5 + now * 0.0026;
        const sx = Math.cos(a) * radius;
        const sy = Math.sin(a) * radius * 0.72;
        ctx.beginPath();
        ctx.moveTo(sx, sy - 4.5);
        ctx.lineTo(sx + 1.5, sy - 1.5);
        ctx.lineTo(sx + 4.5, sy);
        ctx.lineTo(sx + 1.5, sy + 1.5);
        ctx.lineTo(sx, sy + 4.5);
        ctx.lineTo(sx - 1.5, sy + 1.5);
        ctx.lineTo(sx - 4.5, sy);
        ctx.lineTo(sx - 1.5, sy - 1.5);
        ctx.closePath();
        ctx.fill();
      }
    } else if (auraId === 'aura_rainbow') {
      const colors = ['#ef4444', '#f97316', '#fde047', '#22c55e', '#38bdf8', '#a855f7'];
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI * 2 * i) / 6 - now * 0.0028;
        const pulse = 0.65 + Math.sin(now * 0.01 + i) * 0.35;
        ctx.globalAlpha = pulse;
        ctx.fillStyle = colors[i];
        ctx.beginPath();
        ctx.arc(Math.cos(a) * radius, Math.sin(a) * radius * 0.75 + 2, 4.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private drawCosmeticBack(
    ctx: CanvasRenderingContext2D,
    backId: string,
    now: number,
    walkPhase: number
  ): void {
    ctx.save();
    if (backId === 'angel_wings') {
      const flap = Math.sin(now * 0.012) * 0.25;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
      ctx.strokeStyle = '#bae6fd';
      ctx.lineWidth = 1.6;
      // Left wing
      ctx.save();
      ctx.translate(-12, 2);
      ctx.rotate(-0.35 + flap);
      ctx.beginPath();
      ctx.ellipse(-10, -2, 13, 6.5, -0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      // Right wing
      ctx.save();
      ctx.translate(12, 2);
      ctx.rotate(0.35 - flap);
      ctx.beginPath();
      ctx.ellipse(10, -2, 13, 6.5, 0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else if (backId === 'cape') {
      const sway = Math.sin(walkPhase) * 3;
      ctx.fillStyle = '#b91c1c';
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-14, 0);
      ctx.lineTo(14, 0);
      ctx.lineTo(20 + sway, 22);
      ctx.lineTo(-20 + sway, 22);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (backId === 'gift_pack') {
      // Cute bulging red Santa sack on the back-right
      ctx.fillStyle = '#991b1b';
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(14, 3, 10, 12, 0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fde047';
      ctx.fillRect(10, -7, 8, 3);
    }
    ctx.restore();
  }

  private drawCosmeticEyewear(
    ctx: CanvasRenderingContext2D,
    eyeId: string,
    lx: number,
    rx: number,
    ey: number
  ): void {
    ctx.save();
    const midX = (lx + rx) / 2;
    if (eyeId === 'sunglasses') {
      ctx.fillStyle = '#0f172a';
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(lx - 4.8, ey - 3.2, 8.8, 6.4, 2);
      ctx.roundRect(rx - 4, ey - 3.2, 8.8, 6.4, 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(lx + 4, ey - 1);
      ctx.lineTo(rx - 4, ey - 1);
      ctx.stroke();
      // Glossy reflection
      ctx.strokeStyle = 'rgba(255,255,255,0.7)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(lx - 3, ey - 1.5);
      ctx.lineTo(lx - 0.5, ey + 1.5);
      ctx.moveTo(rx - 2, ey - 1.5);
      ctx.lineTo(rx + 0.5, ey + 1.5);
      ctx.stroke();
    } else if (eyeId === 'star_glasses') {
      ctx.font = '11px Segoe UI Emoji, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('⭐', lx, ey);
      ctx.fillText('⭐', rx, ey);
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(lx + 3.5, ey);
      ctx.lineTo(rx - 3.5, ey);
      ctx.stroke();
    } else if (eyeId === 'heart_glasses') {
      ctx.font = '10.5px Segoe UI Emoji, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('💖', lx, ey);
      ctx.fillText('💖', rx, ey);
      ctx.strokeStyle = '#ec4899';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(midX - 1.5, ey);
      ctx.lineTo(midX + 1.5, ey);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawCosmeticHead(
    ctx: CanvasRenderingContext2D,
    headId: string,
    headY: number,
    now: number
  ): void {
    ctx.save();
    if (headId === 'crown') {
      const cy = headY - 24;
      ctx.fillStyle = '#ffd166';
      ctx.strokeStyle = '#b45309';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(-9, cy + 6);
      ctx.lineTo(-10, cy - 3);
      ctx.lineTo(-4, cy + 1);
      ctx.lineTo(0, cy - 6);
      ctx.lineTo(4, cy + 1);
      ctx.lineTo(10, cy - 3);
      ctx.lineTo(9, cy + 6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(0, cy + 2.5, 2, 0, Math.PI * 2);
      ctx.fill();
    } else if (headId === 'halo') {
      const floatY = headY - 31 + Math.sin(now * 0.006) * 2;
      // Fast double-stroke glow instead of expensive shadowBlur
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.35)';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.ellipse(0, floatY, 12, 4, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.ellipse(0, floatY, 12, 4, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (headId === 'bow') {
      const by = headY - 12;
      ctx.fillStyle = '#e11d48';
      ctx.strokeStyle = '#881337';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(-7, by, 6, 4, -0.2, 0, Math.PI * 2);
      ctx.ellipse(7, by, 6, 4, 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffd166';
      ctx.beginPath();
      ctx.arc(0, by, 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawSnowball(ctx: CanvasRenderingContext2D, sb: SnowballState): void {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.18)';
    ctx.beginPath();
    ctx.ellipse(sb.x, sb.y + sb.radius + 4, sb.radius * 0.8, 3.5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = sb.isMega ? '#bae6fd' : '#ffffff';
    ctx.strokeStyle = sb.isMega ? '#0284c7' : '#94a3b8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(sb.x, sb.y, sb.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  private drawMiniMap(
    ctx: CanvasRenderingContext2D,
    snapshot: RoomSnapshot,
    localPlayerId: string,
    w: number,
    _h: number
  ): void {
    const { mx, my, mw, mh } = this.getMiniMapRect(w);
    const sx = mw / MAP_WIDTH;
    const sy = mh / MAP_HEIGHT;

    ctx.save();
    ctx.fillStyle = 'rgba(11, 22, 44, 0.78)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(mx, my, mw, mh, 10);
    ctx.fill();
    ctx.stroke();

    // Zones on minimap
    for (const z of MAP_ZONES) {
      ctx.fillStyle = `${z.color}44`;
      ctx.beginPath();
      ctx.arc(mx + z.x * sx, my + z.y * sy, Math.max(4, z.r * sx), 0, Math.PI * 2);
      ctx.fill();
    }

    // Center tree marker
    ctx.fillStyle = '#10b981';
    ctx.beginPath();
    ctx.arc(mx + CENTER_TREE.x * sx, my + CENTER_TREE.y * sy, 4, 0, Math.PI * 2);
    ctx.fill();

    // Players dots
    for (const p of snapshot.players) {
      const px = mx + p.x * sx;
      const py = my + p.y * sy;
      const isMe = p.id === localPlayerId;
      ctx.fillStyle = isMe
        ? '#ffd166'
        : p.team === 'red'
        ? '#ef4444'
        : p.team === 'blue'
        ? '#3b82f6'
        : '#ffffff';
      ctx.beginPath();
      ctx.arc(px, py, isMe ? 3.5 : 2, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  private updateAndDrawParticles(ctx: CanvasRenderingContext2D, dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dt;
      if (pt.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      pt.vy += (pt.gravity ?? 0) * dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  private updateAndDrawLabels(ctx: CanvasRenderingContext2D, dt: number): void {
    ctx.font = 'bold 13px Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    for (let i = this.labels.length - 1; i >= 0; i--) {
      const lb = this.labels[i];
      lb.life -= dt;
      if (lb.life <= 0) {
        this.labels.splice(i, 1);
        continue;
      }
      lb.y -= 24 * dt;
      ctx.globalAlpha = Math.min(1, lb.life / 0.5);
      ctx.fillStyle = '#0f172a';
      ctx.fillText(lb.text, lb.x + 1, lb.y + 1);
      ctx.fillStyle = lb.color;
      ctx.fillText(lb.text, lb.x, lb.y);
    }
    ctx.globalAlpha = 1;
  }

  private updateAndDrawSnowfall(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    dt: number,
    now: number
  ): void {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
    for (const s of this.snowflakes) {
      s.y += s.speedY * dt;
      s.x += Math.sin(now * 0.001 + s.phase) * s.drift * dt;
      if (s.y > h + 6) {
        s.y = -6;
        s.x = Math.random() * w;
      }
      if (s.x < -6) s.x = w + 6;
      if (s.x > w + 6) s.x = -6;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
