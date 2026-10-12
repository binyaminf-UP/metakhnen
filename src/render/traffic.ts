import { ROADS } from '../config/balance';
import { nodeMap } from '../game/roads';
import type { RoadEdge, RoadNode, World } from '../game/world';

interface Dot { edge: RoadEdge; t: number; dir: 1 | -1; speed: number; car: boolean; lane: number }

/**
 * Ambient movement: dots wandering the street network, their number
 * proportional to population. Purely visual for now – real flows come with
 * the traffic model (stage 4).
 */
export class Traffic {
  private dots: Dot[] = [];
  private nodes = new Map<number, RoadNode>();
  private adj = new Map<number, RoadEdge[]>();
  private lens = new Map<number, number>();

  rebuild(w: World) {
    this.nodes = nodeMap(w);
    this.adj.clear();
    this.lens.clear();
    for (const e of w.edges) {
      for (const n of [e.a, e.b]) {
        if (!this.adj.has(n)) this.adj.set(n, []);
        this.adj.get(n)!.push(e);
      }
      const a = this.nodes.get(e.a)!, b = this.nodes.get(e.b)!;
      this.lens.set(e.id, Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)));
    }
    const live = new Set(w.edges.map((e) => e.id));
    this.dots = this.dots.filter((d) => live.has(d.edge.id));
    for (const d of this.dots) d.edge = w.edges.find((e) => e.id === d.edge.id)!;
  }

  update(w: World, dt: number, pop: number) {
    const target = Math.min(300, Math.floor(pop / 12));
    while (this.dots.length < target && w.edges.length) {
      const e = w.edges[Math.floor(Math.random() * w.edges.length)];
      const car = Math.random() < 0.55;
      this.dots.push({ edge: e, t: Math.random(), dir: Math.random() < 0.5 ? 1 : -1, speed: car ? 14 : 4 + Math.random() * 2, car, lane: Math.random() < 0.5 ? -1 : 1 });
    }
    if (this.dots.length > target) this.dots.length = target;
    for (const d of this.dots) {
      const len = this.lens.get(d.edge.id) ?? 1;
      d.t += (d.dir * d.speed * dt) / len;
      if (d.t > 1 || d.t < 0) {
        const at = d.t > 1 ? d.edge.b : d.edge.a;
        const options = (this.adj.get(at) ?? []).filter((e) => e.id !== d.edge.id);
        const next = options.length ? options[Math.floor(Math.random() * options.length)] : d.edge;
        if (next === d.edge) { d.dir = d.dir === 1 ? -1 : 1; d.t = Math.min(1, Math.max(0, d.t)); continue; }
        d.edge = next;
        d.dir = next.a === at ? 1 : -1;
        d.t = d.dir === 1 ? 0 : 1;
      }
    }
  }

  draw(ctx: CanvasRenderingContext2D, scale: number) {
    if (scale < 0.2) return;
    for (const d of this.dots) {
      const a = this.nodes.get(d.edge.a), b = this.nodes.get(d.edge.b);
      if (!a || !b) continue;
      const len = this.lens.get(d.edge.id) ?? 1;
      const nx = -(b.y - a.y) / len, ny = (b.x - a.x) / len;
      const half = ROADS[d.edge.type].width / 2;
      const off = d.car ? d.dir * half * 0.45 : d.lane * (half + 1.5);
      const x = a.x + (b.x - a.x) * d.t + nx * off;
      const y = a.y + (b.y - a.y) * d.t + ny * off;
      ctx.fillStyle = d.car ? '#4A6FA5' : '#3B3B3B';
      ctx.beginPath(); ctx.arc(x, y, d.car ? 2.2 : 1.3, 0, Math.PI * 2); ctx.fill();
    }
  }
}
