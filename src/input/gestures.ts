import type { Vec } from '../game/geom';
import type { Camera } from '../render/camera';

export interface GestureHandler {
  tap(p: Vec): void;
  longPress(p: Vec): void;
  /** A one-finger drag began at `p`. Return 'custom' to own it, 'pan' to move the map. */
  dragStart(p: Vec): 'pan' | 'custom';
  dragMove(p: Vec): void;
  dragEnd(p: Vec): void;
  dragCancel(): void;
  cameraChanged(): void;
}

const TAP_MOVE = 9; // px
const LONG_MS = 500;

/** One finger: tap / long-press / drag. Two fingers: pan + pinch zoom. Mouse wheel zooms. */
export class Gestures {
  private pts = new Map<number, Vec>();
  private mode: 'idle' | 'pending' | 'pan' | 'custom' | 'pinch' | 'done' = 'idle';
  private start: Vec = { x: 0, y: 0 };
  private last: Vec = { x: 0, y: 0 };
  private timer: number | undefined;
  private pinchDist = 0;
  private pinchMid: Vec = { x: 0, y: 0 };

  constructor(private el: HTMLElement, private cam: Camera, private h: GestureHandler) {
    el.addEventListener('pointerdown', this.down);
    el.addEventListener('pointermove', this.move);
    el.addEventListener('pointerup', this.up);
    el.addEventListener('pointercancel', this.cancel);
    el.addEventListener('wheel', this.wheel, { passive: false });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private local(e: PointerEvent | WheelEvent): Vec {
    const r = this.el.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  private clearTimer() { if (this.timer !== undefined) { clearTimeout(this.timer); this.timer = undefined; } }

  private down = (e: PointerEvent) => {
    this.el.setPointerCapture(e.pointerId);
    const p = this.local(e);
    this.pts.set(e.pointerId, p);
    if (this.pts.size === 1) {
      this.mode = 'pending';
      this.start = p; this.last = p;
      this.clearTimer();
      this.timer = window.setTimeout(() => {
        if (this.mode === 'pending') { this.mode = 'done'; this.h.longPress(this.start); }
      }, LONG_MS);
    } else if (this.pts.size === 2) {
      this.clearTimer();
      if (this.mode === 'custom') this.h.dragCancel();
      this.mode = 'pinch';
      this.initPinch();
    }
  };

  private initPinch() {
    const [a, b] = [...this.pts.values()];
    this.pinchDist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
    this.pinchMid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  }

  private move = (e: PointerEvent) => {
    if (!this.pts.has(e.pointerId)) return;
    const p = this.local(e);
    this.pts.set(e.pointerId, p);
    if (this.mode === 'pinch' && this.pts.size >= 2) {
      const [a, b] = [...this.pts.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      this.cam.panBy(mid.x - this.pinchMid.x, mid.y - this.pinchMid.y);
      this.cam.zoomAt(mid, d / this.pinchDist);
      this.pinchDist = d; this.pinchMid = mid;
      this.h.cameraChanged();
      return;
    }
    if (this.mode === 'pending') {
      if (Math.hypot(p.x - this.start.x, p.y - this.start.y) < TAP_MOVE) return;
      this.clearTimer();
      this.mode = this.h.dragStart(this.start);
    }
    if (this.mode === 'pan') {
      this.cam.panBy(p.x - this.last.x, p.y - this.last.y);
      this.h.cameraChanged();
    } else if (this.mode === 'custom') {
      this.h.dragMove(p);
    }
    this.last = p;
  };

  private up = (e: PointerEvent) => {
    if (!this.pts.has(e.pointerId)) return;
    const p = this.local(e);
    this.pts.delete(e.pointerId);
    this.clearTimer();
    if (this.pts.size > 0) {
      if (this.mode === 'pinch') this.mode = 'done';
      return;
    }
    if (this.mode === 'pending') this.h.tap(p);
    else if (this.mode === 'custom') this.h.dragEnd(p);
    this.mode = 'idle';
  };

  private cancel = (e: PointerEvent) => {
    this.pts.delete(e.pointerId);
    this.clearTimer();
    if (this.mode === 'custom') this.h.dragCancel();
    if (this.pts.size === 0) this.mode = 'idle';
  };

  private wheel = (e: WheelEvent) => {
    e.preventDefault();
    this.cam.zoomAt(this.local(e), Math.exp(-e.deltaY * 0.0015));
    this.h.cameraChanged();
  };
}
