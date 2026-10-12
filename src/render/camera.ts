import { clamp, type Vec } from '../game/geom';

/** Camera: (x, y) is the world point at the screen center; scale = CSS px per meter. */
export class Camera {
  x = 1500;
  y = 1500;
  scale = 0.6;
  w = 1;
  h = 1;
  readonly min = 0.08;
  readonly max = 4;

  toScreen(p: Vec): Vec {
    return { x: (p.x - this.x) * this.scale + this.w / 2, y: (p.y - this.y) * this.scale + this.h / 2 };
  }
  toWorld(p: Vec): Vec {
    return { x: (p.x - this.w / 2) / this.scale + this.x, y: (p.y - this.h / 2) / this.scale + this.y };
  }
  panBy(dxPx: number, dyPx: number) {
    this.x -= dxPx / this.scale;
    this.y -= dyPx / this.scale;
  }
  /** Zoom keeping the world point under screen point `s` fixed. */
  zoomAt(s: Vec, factor: number) {
    const before = this.toWorld(s);
    this.scale = clamp(this.scale * factor, this.min, this.max);
    const after = this.toWorld(s);
    this.x += before.x - after.x;
    this.y += before.y - after.y;
  }
  clampTo(size: number) {
    this.x = clamp(this.x, 0, size);
    this.y = clamp(this.y, 0, size);
  }
}
