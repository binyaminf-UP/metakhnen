import { BUILDING_BY_ID, GRID, ROADS, type RoadType } from '../config/balance';
import type { Vec } from '../game/geom';
import { nodeMap } from '../game/roads';
import { functional, walkabilityGrid } from '../game/sim';
import type { Building, RoadEdge, World } from '../game/world';
import type { Camera } from './camera';
import type { Traffic } from './traffic';

export const COLORS = {
  bg: '#E9E4D8',
  ground: '#F4F1EA',
  grid: 'rgba(0,0,0,0.045)',
  gridMajor: 'rgba(0,0,0,0.08)',
  border: '#D6CFBF',
  tree: '#6BAF5B',
  ok: '#2E8B57',
  bad: '#D64545',
  ink: '#2B2B2B',
};

export interface GhostBuilding { kind: string; x: number; y: number; rot: number; valid: boolean }
export interface GhostRoad { a: Vec; b: Vec; type: RoadType; valid: boolean; label: string }
export type Overlay = 'none' | 'walk' | 'utilities';

export interface Scene {
  ghostBuilding?: GhostBuilding | null;
  ghostRoad?: GhostRoad | null;
  selectedBuilding?: number | null;
  selectedEdge?: number | null;
  overlay: Overlay;
  structureVersion: number;
}

export class Renderer {
  private ctx: CanvasRenderingContext2D;
  private dpr = 1;
  private walkCache: { v: number; data: ReturnType<typeof walkabilityGrid> } | null = null;

  constructor(private canvas: HTMLCanvasElement, private cam: Camera) {
    this.ctx = canvas.getContext('2d')!;
  }

  resize() {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const r = this.canvas.getBoundingClientRect();
    this.cam.w = r.width;
    this.cam.h = r.height;
    this.canvas.width = Math.round(r.width * this.dpr);
    this.canvas.height = Math.round(r.height * this.dpr);
  }

  private worldTransform() {
    const { cam, dpr } = this;
    this.ctx.setTransform(dpr * cam.scale, 0, 0, dpr * cam.scale, dpr * (cam.w / 2 - cam.x * cam.scale), dpr * (cam.h / 2 - cam.y * cam.scale));
  }
  private screenTransform() { this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); }

  draw(w: World, scene: Scene, traffic: Traffic) {
    const { ctx, cam } = this;
    this.screenTransform();
    ctx.fillStyle = COLORS.bg;
    ctx.fillRect(0, 0, cam.w, cam.h);

    this.worldTransform();
    ctx.fillStyle = COLORS.ground;
    ctx.fillRect(0, 0, w.mapSize, w.mapSize);
    this.drawGrid(w);

    if (scene.overlay === 'walk') this.drawWalk(w, scene.structureVersion);

    this.drawRoads(w, scene.selectedEdge ?? null);
    traffic.draw(ctx, cam.scale);
    for (const b of w.buildings) this.drawBuilding(b, b.id === scene.selectedBuilding, scene.overlay);

    if (scene.ghostRoad) this.drawGhostRoad(scene.ghostRoad);
    if (scene.ghostBuilding) this.drawGhostBuilding(scene.ghostBuilding);

    // שכבת מסך: אייקונים וטקסט
    this.screenTransform();
    this.drawBadges(w, scene.overlay);
    if (scene.ghostRoad) this.drawLabel(scene.ghostRoad.b, scene.ghostRoad.label, scene.ghostRoad.valid);
    if (scene.ghostBuilding) {
      const def = BUILDING_BY_ID[scene.ghostBuilding.kind];
      this.drawRadius(scene.ghostBuilding, def.service?.radius, def.noise);
    }
  }

  private drawGrid(w: World) {
    const { ctx, cam } = this;
    const lines = (step: number, color: string) => {
      // רק הקווים שבתחום המסך
      const tl = cam.toWorld({ x: 0, y: 0 }), br = cam.toWorld({ x: cam.w, y: cam.h });
      const x0 = Math.max(0, Math.floor(tl.x / step) * step), x1 = Math.min(w.mapSize, br.x);
      const y0 = Math.max(0, Math.floor(tl.y / step) * step), y1 = Math.min(w.mapSize, br.y);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1 / cam.scale;
      ctx.beginPath();
      for (let v = x0; v <= x1; v += step) { ctx.moveTo(v, Math.max(0, tl.y)); ctx.lineTo(v, y1); }
      for (let v = y0; v <= y1; v += step) { ctx.moveTo(Math.max(0, tl.x), v); ctx.lineTo(x1, v); }
      ctx.stroke();
    };
    if (cam.scale > 0.45) lines(GRID, COLORS.grid);
    if (cam.scale > 0.12) lines(GRID * 5, COLORS.gridMajor);
    else lines(GRID * 25, COLORS.gridMajor);
    ctx.strokeStyle = COLORS.border;
    ctx.lineWidth = 4 / cam.scale;
    ctx.strokeRect(0, 0, w.mapSize, w.mapSize);
  }

  private drawWalk(w: World, version: number) {
    if (!this.walkCache || this.walkCache.v !== version) this.walkCache = { v: version, data: walkabilityGrid(w) };
    const { n, cell, grid } = this.walkCache.data;
    const { ctx } = this;
    for (let gy = 0; gy < n; gy++) for (let gx = 0; gx < n; gx++) {
      const v = grid[gy * n + gx];
      if (!v) continue;
      ctx.fillStyle = `rgba(46,139,87,${0.07 + v * 0.09})`;
      ctx.fillRect(gx * cell, gy * cell, cell + 0.5, cell + 0.5);
    }
  }

  private drawRoads(w: World, selected: number | null) {
    const { ctx, cam } = this;
    const nodes = nodeMap(w);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const draw = (edges: RoadEdge[], widthAdd: number, color: (e: RoadEdge) => string) => {
      for (const e of edges) {
        const a = nodes.get(e.a)!, b = nodes.get(e.b)!;
        ctx.strokeStyle = color(e);
        ctx.lineWidth = ROADS[e.type].width + widthAdd;
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      }
    };
    // קו מתאר עדין ואז מילוי – צמתים נראים רציפים. שדרות מצוירות מעל רחובות.
    const sorted = [...w.edges].sort((p, q) => ROADS[p.type].width - ROADS[q.type].width);
    draw(sorted, 3 / cam.scale + 1, () => 'rgba(0,0,0,0.08)');
    draw(sorted, 0, (e) => (e.id === selected ? '#9C8F78' : ROADS[e.type].color));
    // עצים לאורך שדרות
    if (cam.scale > 0.25) {
      ctx.fillStyle = COLORS.tree;
      for (const e of w.edges) {
        if (e.type !== 'avenue') continue;
        const a = nodes.get(e.a)!, b = nodes.get(e.b)!;
        const len = Math.hypot(b.x - a.x, b.y - a.y);
        if (len < 1) continue;
        const ux = (b.x - a.x) / len, uy = (b.y - a.y) / len;
        const off = ROADS.avenue.width / 2 + 2.5;
        for (let s = 14; s < len - 12; s += 12) {
          for (const side of [-1, 1]) {
            const x = a.x + ux * s - uy * off * side, y = a.y + uy * s + ux * off * side;
            ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI * 2); ctx.fill();
          }
        }
      }
    }
  }

  private drawBuilding(b: Building, selected: boolean, overlay: Overlay) {
    const { ctx, cam } = this;
    const def = BUILDING_BY_ID[b.kind];
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(b.rot);
    const w = def.w - 3, h = def.h - 3, r = Math.min(3, w / 6); // רווח קטן בין מבנים שכנים
    const working = functional(b) && b.open;

    if (overlay === 'utilities' && def.cat !== 'park') {
      ctx.globalAlpha = 1;
      ctx.fillStyle = def.power ? '#F2C94C' : def.water ? '#56A5EC' : functional(b) ? '#BFD8B8' : '#F4B6B6';
      roundRect(ctx, -w / 2, -h / 2, w, h, r); ctx.fill();
      ctx.restore();
      return;
    }

    if (def.cat === 'park') {
      ctx.fillStyle = def.color;
      roundRect(ctx, -w / 2, -h / 2, w, h, r * 2); ctx.fill();
      if (cam.scale > 0.3) {
        ctx.fillStyle = def.accent ?? '#4E9A44';
        const trees = Math.max(2, Math.round((w * h) / 500));
        for (let i = 0; i < trees; i++) {
          const tx = ((hash(b.id * 31 + i) % 1000) / 1000 - 0.5) * (w - 8);
          const ty = ((hash(b.id * 17 + i * 7) % 1000) / 1000 - 0.5) * (h - 8);
          ctx.beginPath(); ctx.arc(tx, ty, def.id === 'plaza' ? 2.5 : 4, 0, Math.PI * 2); ctx.fill();
        }
      }
    } else {
      // רקע בהיר, ומילוי לפי תפוסה (מגורים) או לפי מצב פעילות
      ctx.globalAlpha = 0.32;
      ctx.fillStyle = def.color;
      roundRect(ctx, -w / 2, -h / 2, w, h, r); ctx.fill();
      ctx.globalAlpha = 1;
      let ratio = 1;
      if (def.units) ratio = b.occupied / def.units;
      else if (!working) ratio = 0;
      if (ratio > 0.01) {
        ctx.save();
        roundRect(ctx, -w / 2, -h / 2, w, h, r); ctx.clip();
        ctx.fillStyle = def.color;
        ctx.fillRect(-w / 2, h / 2 - h * ratio, w, h * ratio);
        ctx.restore();
      }
      if (def.accent) {
        ctx.fillStyle = def.accent;
        ctx.fillRect(-w / 2, h / 2 - 4, w, 4);
      }
      ctx.strokeStyle = def.color;
      ctx.lineWidth = 1.5;
      roundRect(ctx, -w / 2, -h / 2, w, h, r); ctx.stroke();
      if (!b.open) {
        ctx.strokeStyle = 'rgba(0,0,0,0.35)';
        ctx.beginPath(); ctx.moveTo(-w / 2, -h / 2); ctx.lineTo(w / 2, h / 2); ctx.moveTo(w / 2, -h / 2); ctx.lineTo(-w / 2, h / 2); ctx.stroke();
      }
    }
    if (selected) {
      ctx.strokeStyle = COLORS.ink;
      ctx.lineWidth = 2.5 / cam.scale;
      roundRect(ctx, -w / 2 - 3, -h / 2 - 3, w + 6, h + 6, r + 2); ctx.stroke();
    }
    ctx.restore();
  }

  private drawGhostBuilding(g: GhostBuilding) {
    const { ctx, cam } = this;
    const def = BUILDING_BY_ID[g.kind];
    ctx.save();
    ctx.translate(g.x, g.y);
    ctx.rotate(g.rot);
    ctx.globalAlpha = 0.65;
    ctx.fillStyle = def.color;
    roundRect(ctx, -def.w / 2, -def.h / 2, def.w, def.h, 3); ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = g.valid ? COLORS.ok : COLORS.bad;
    ctx.lineWidth = 2.5 / cam.scale;
    ctx.setLineDash([6 / cam.scale, 4 / cam.scale]);
    roundRect(ctx, -def.w / 2, -def.h / 2, def.w, def.h, 3); ctx.stroke();
    // חץ קטן שמראה את החזית (צד למטה)
    ctx.setLineDash([]);
    ctx.beginPath(); ctx.moveTo(-4, def.h / 2 + 3); ctx.lineTo(0, def.h / 2 + 8); ctx.lineTo(4, def.h / 2 + 3); ctx.stroke();
    ctx.restore();
  }

  private drawGhostRoad(g: GhostRoad) {
    const { ctx } = this;
    ctx.globalAlpha = 0.75;
    ctx.strokeStyle = g.valid ? ROADS[g.type].color : COLORS.bad;
    ctx.lineWidth = ROADS[g.type].width;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(g.a.x, g.a.y); ctx.lineTo(g.b.x, g.b.y); ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillStyle = g.valid ? COLORS.ok : COLORS.bad;
    for (const p of [g.a, g.b]) { ctx.beginPath(); ctx.arc(p.x, p.y, ROADS[g.type].width / 2 + 1, 0, Math.PI * 2); ctx.fill(); }
  }

  private drawRadius(p: Vec, radius?: number, noise?: number) {
    const { ctx, cam } = this;
    const s = cam.toScreen(p);
    ctx.lineWidth = 1.5;
    if (radius) {
      ctx.setLineDash([5, 5]);
      ctx.strokeStyle = 'rgba(46,139,87,0.7)';
      ctx.beginPath(); ctx.arc(s.x, s.y, radius * cam.scale, 0, Math.PI * 2); ctx.stroke();
    }
    if (noise) {
      ctx.setLineDash([2, 4]);
      ctx.strokeStyle = 'rgba(214,69,69,0.7)';
      ctx.beginPath(); ctx.arc(s.x, s.y, noise * cam.scale, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.setLineDash([]);
  }

  private drawLabel(p: Vec, text: string, valid: boolean) {
    const { ctx, cam } = this;
    const s = cam.toScreen(p);
    ctx.font = '600 13px Rubik, sans-serif';
    ctx.direction = 'rtl';
    const tw = ctx.measureText(text).width;
    const x = s.x, y = s.y - 34;
    ctx.fillStyle = valid ? 'rgba(43,43,43,0.85)' : 'rgba(214,69,69,0.92)';
    roundRect(ctx, x - tw / 2 - 8, y - 12, tw + 16, 24, 12); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y + 1);
  }

  private drawBadges(w: World, overlay: Overlay) {
    const { ctx, cam } = this;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.direction = 'rtl';
    const showGlyph = cam.scale > 0.9;
    for (const b of w.buildings) {
      const def = BUILDING_BY_ID[b.kind];
      const s = cam.toScreen(b);
      if (s.x < -40 || s.y < -40 || s.x > cam.w + 40 || s.y > cam.h + 40) continue;
      if (showGlyph && def.glyph && overlay === 'none') {
        ctx.font = `600 ${Math.min(18, def.h * cam.scale * 0.5)}px Rubik, sans-serif`;
        ctx.fillStyle = 'rgba(43,43,43,0.55)';
        ctx.fillText(def.glyph, s.x, s.y);
      }
      if (def.cat === 'park') continue;
      let icon = '';
      if (!b.access) icon = '!';
      else if (!b.powered) icon = '⚡';
      else if (!b.watered) icon = '💧';
      if (!icon) continue;
      const size = cam.scale > 0.3 ? 9 : 6;
      const y = s.y - (def.h * cam.scale) / 2 - size - 2;
      ctx.fillStyle = icon === '!' ? '#7a7a7a' : COLORS.bad;
      ctx.beginPath(); ctx.arc(s.x, y, size, 0, Math.PI * 2); ctx.fill();
      if (size > 6) {
        ctx.fillStyle = '#fff';
        ctx.font = `700 ${size + 2}px Rubik, sans-serif`;
        ctx.fillText(icon, s.x, y + 1);
      }
    }
  }
}

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function hash(n: number) {
  let x = (n ^ 61) ^ (n >>> 16);
  x = (x + (x << 3)) | 0;
  x ^= x >>> 4;
  x = Math.imul(x, 0x27d4eb2d);
  x ^= x >>> 15;
  return Math.abs(x);
}
