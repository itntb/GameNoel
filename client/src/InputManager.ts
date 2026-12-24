import { QUICK_EMOTES } from '@shared/constants';

export interface InputCallbacks {
  onThrow: (angle: number) => void;
  onInteract: () => void;
  onFirework: () => void;
  onEmote: (emote: string) => void;
  onFocusChat: () => void;
  isTypingOrModalOpen: () => boolean;
}

export class InputManager {
  private keys = new Set<string>();
  private mouseX = window.innerWidth / 2;
  private mouseY = window.innerHeight / 2;
  private joyDx = 0;
  private joyDy = 0;
  private lastAimAngle = 0;
  private isMobileDevice = false;
  private hasMouseMoved = false;
  private activeTouchId: number | null = null;
  private joystickKnobEl: HTMLElement | null = null;
  private callbacks: InputCallbacks;
  private canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement, callbacks: InputCallbacks) {
    this.canvas = canvas;
    this.callbacks = callbacks;
    this.bindKeyboard();
    this.bindMouse();
    this.bindTouch();
  }

  public reset(): void {
    this.keys.clear();
    this.joyDx = 0;
    this.joyDy = 0;
    this.activeTouchId = null;
    if (this.joystickKnobEl) {
      this.joystickKnobEl.style.transform = 'translate(-50%, -50%)';
    }
  }

  public getMovement(): { dx: number; dy: number; angle: number } {
    if (this.callbacks.isTypingOrModalOpen()) {
      return { dx: 0, dy: 0, angle: this.lastAimAngle };
    }

    let dx = this.joyDx;
    let dy = this.joyDy;

    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) dy -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) dy += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) dx -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) dx += 1;

    const len = Math.hypot(dx, dy);
    if (len > 1) {
      dx /= len;
      dy /= len;
    }

    if (this.isMobileDevice) {
      // On mobile: ALWAYS aim in the direction the player moves (and keep facing that way when stopped!)
      if (len > 0.12) {
        this.lastAimAngle = Math.atan2(dy, dx);
      }
    } else if (this.hasMouseMoved) {
      const cx = this.canvas.clientWidth / 2;
      const cy = this.canvas.clientHeight / 2;
      this.lastAimAngle = Math.atan2(this.mouseY - cy, this.mouseX - cx);
    } else if (len > 0.12) {
      this.lastAimAngle = Math.atan2(dy, dx);
    }

    return { dx, dy, angle: this.lastAimAngle };
  }

  private bindKeyboard(): void {
    window.addEventListener('keydown', (e) => {
      if (this.callbacks.isTypingOrModalOpen()) return;

      if (e.code === 'Enter') {
        e.preventDefault();
        this.callbacks.onFocusChat();
        return;
      }

      this.keys.add(e.code);

      if (e.code === 'Space') {
        e.preventDefault();
        this.callbacks.onThrow(this.getMovement().angle);
      } else if (e.code === 'KeyE') {
        this.callbacks.onInteract();
      } else if (e.code === 'KeyF') {
        this.callbacks.onFirework();
      } else if (e.code.startsWith('Digit')) {
        const idx = Number(e.code.replace('Digit', '')) - 1;
        if (idx >= 0 && idx < QUICK_EMOTES.length) {
          this.callbacks.onEmote(QUICK_EMOTES[idx]);
        }
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    window.addEventListener('blur', () => {
      this.reset();
    });
    document.addEventListener('visibilitychange', () => {
      this.reset();
    });
  }

  private bindMouse(): void {
    window.addEventListener('mousemove', (e) => {
      if (this.isMobileDevice) return;
      this.hasMouseMoved = true;
      this.mouseX = e.clientX;
      this.mouseY = e.clientY;
    });

    this.canvas.addEventListener('mousedown', (e) => {
      if (this.isMobileDevice || e.button !== 0 || this.callbacks.isTypingOrModalOpen()) return;
      this.hasMouseMoved = true;
      this.mouseX = e.clientX;
      this.mouseY = e.clientY;
      this.callbacks.onThrow(this.getMovement().angle);
    });
  }

  private bindTouch(): void {
    const mobileControls = document.getElementById('mobileControls');
    const updateMobileControlsVisibility = () => {
      if (!mobileControls) return;
      const isMobileUA = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
      const isCoarsePointer = window.matchMedia('(pointer: coarse)').matches;
      const isSmallScreen = window.innerWidth <= 960 || window.innerHeight <= 520;
      const showMobile = isMobileUA || (isCoarsePointer && isSmallScreen);
      this.isMobileDevice = showMobile;
      mobileControls.classList.toggle('hidden', !showMobile);
      document.body.classList.toggle('is-mobile-device', showMobile);
    };
    updateMobileControlsVisibility();
    window.addEventListener('resize', updateMobileControlsVisibility);

    const zone = document.getElementById('joystickZone');
    const knob = document.getElementById('joystickKnob');
    if (!zone || !knob) return;
    this.joystickKnobEl = knob;

    const maxDist = 48;

    const updateStick = (clientX: number, clientY: number) => {
      const rect = zone.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      let dx = clientX - cx;
      let dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxDist) {
        dx = (dx / dist) * maxDist;
        dy = (dy / dist) * maxDist;
      }
      knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
      this.joyDx = dx / maxDist;
      this.joyDy = dy / maxDist;
      if (Math.hypot(this.joyDx, this.joyDy) > 0.12) {
        this.lastAimAngle = Math.atan2(this.joyDy, this.joyDx);
      }
    };

    zone.addEventListener('touchstart', (e) => {
      if (this.activeTouchId !== null) return;
      const t = e.changedTouches[0];
      this.activeTouchId = t.identifier;
      updateStick(t.clientX, t.clientY);
    });

    zone.addEventListener('touchmove', (e) => {
      e.preventDefault();
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier === this.activeTouchId) {
          updateStick(t.clientX, t.clientY);
          break;
        }
      }
    });

    const endStick = (e: TouchEvent) => {
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier === this.activeTouchId) {
          this.activeTouchId = null;
          this.joyDx = 0;
          this.joyDy = 0;
          knob.style.transform = 'translate(-50%, -50%)';
          break;
        }
      }
    };
    zone.addEventListener('touchend', endStick);
    zone.addEventListener('touchcancel', endStick);

    const bindFastActionBtn = (id: string, handler: () => void) => {
      const el = document.getElementById(id);
      if (!el) return;
      let lastTouchTs = 0;
      el.addEventListener(
        'touchstart',
        (e) => {
          e.preventDefault();
          lastTouchTs = performance.now();
          handler();
        },
        { passive: false }
      );
      el.addEventListener('click', () => {
        if (performance.now() - lastTouchTs < 450) return;
        handler();
      });
    };

    bindFastActionBtn('mobileThrowBtn', () => {
      this.callbacks.onThrow(this.getMovement().angle);
    });
    bindFastActionBtn('mobileInteractBtn', () => {
      this.callbacks.onInteract();
    });
    bindFastActionBtn('mobileFireworkBtn', () => {
      this.callbacks.onFirework();
    });
  }
}
