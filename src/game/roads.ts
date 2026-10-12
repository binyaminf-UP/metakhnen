import { GRID, ROADS, type RoadType } from '../config/balance';
import { cellCenterPt } from './grid';
import { dist, projectOnSegment, segIntersect, segmentOBB, obbOverlap, type Vec } from './geom';
import { buildingOBB, newId, type RoadEdge, type RoadNode, type World } from './world';

export type Snap =
  | { kind: 'node'; node: RoadNode; x: number; y: number }
  | { kind: 'edge'; edge: RoadEdge; x: number; y: number }
  | { kind: 'free'; x: number; y: number };

export function nodeMap(w: World): Map<number, RoadNode> {
  return new Map(w.nodes.map((n) => [n.id, n]));
}

export function edgeEnds(w: World, e: RoadEdge, nodes = nodeMap(w)): [RoadNode, RoadNode] {
  return [nodes.get(e.a)!, nodes.get(e.b)!];
}

export function edgeLength(w: World, e: RoadEdge, nodes = nodeMap(w)) {
  const [a, b] = edgeEnds(w, e, nodes);
  return dist(a, b);
}

/**
 * Snap a point to the nearest cell center, reporting whether a node or a road
 * is already there. When `tol` (meters) is given and the cell is empty, a nearby
 * node or road within `tol` is preferred, so near misses still connect.
 */
export function findSnap(w: World, p: Vec, tol = 0): Snap {
  const c = cellCenterPt(p);
  const at = (q: Vec): Snap | null => {
    for (const n of w.nodes) if (Math.abs(n.x - q.x) < 0.5 && Math.abs(n.y - q.y) < 0.5) return { kind: 'node', node: n, x: n.x, y: n.y };
    for (const e of w.edges) {
      const [a, b] = edgeEnds(w, e, nodes);
      if (projectOnSegment(q, a, b).d < 0.5) return { kind: 'edge', edge: e, x: q.x, y: q.y };
    }
    return null;
  };
  const nodes = nodeMap(w);
  const exact = at(c);
  if (exact) return exact;
  if (tol > 0) {
    let best: RoadNode | null = null, bestD = tol;
    for (const n of w.nodes) { const d = dist(n, p); if (d <= bestD) { bestD = d; best = n; } }
    if (best) return { kind: 'node', node: best, x: best.x, y: best.y };
    let bestE: Snap | null = null; bestD = tol;
    for (const e of w.edges) {
      const [a, b] = edgeEnds(w, e, nodes);
      const pr = projectOnSegment(p, a, b);
      if (pr.d > bestD) continue;
      // הנקודה על הקטע, מעוגלת למרכז משבצת שנמצא עליו
      const len = dist(a, b);
      const step = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y)) / GRID || 1;
      const t = Math.round(pr.t * step) / step;
      const q = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
      if (len > 0) { bestD = pr.d; bestE = { kind: 'edge', edge: e, x: q.x, y: q.y }; }
    }
    if (bestE) return bestE;
  }
  return { kind: 'free', x: c.x, y: c.y };
}

function splitEdge(w: World, e: RoadEdge, p: Vec): RoadNode {
  const n: RoadNode = { id: newId(w), x: p.x, y: p.y };
  w.nodes.push(n);
  const e2: RoadEdge = { id: newId(w), a: n.id, b: e.b, type: e.type };
  e.b = n.id;
  w.edges.push(e2);
  return n;
}

function resolveEnd(w: World, s: Snap): RoadNode {
  if (s.kind === 'node') return s.node;
  if (s.kind === 'edge') {
    const live = w.edges.find((e) => e.id === s.edge.id);
    if (live) {
      const nodes = nodeMap(w);
      const [a, b] = edgeEnds(w, live, nodes);
      const pr = projectOnSegment(s, a, b);
      if (pr.t > 0.001 && pr.t < 0.999) return splitEdge(w, live, pr);
      return pr.t <= 0.001 ? a : b;
    }
  }
  const n: RoadNode = { id: newId(w), x: s.x, y: s.y };
  w.nodes.push(n);
  return n;
}

export interface RoadPlan { a: Vec; b: Vec; length: number; cost: number; valid: boolean; reason?: string }

export const MIN_ROAD = 8;

export function planRoad(w: World, start: Snap, end: Snap, type: RoadType): RoadPlan {
  const a = { x: start.x, y: start.y }, b = { x: end.x, y: end.y };
  const length = dist(a, b);
  const cost = Math.round(length * ROADS[type].costPerM);
  const plan: RoadPlan = { a, b, length, cost, valid: true };
  if (length < MIN_ROAD) return { ...plan, valid: false, reason: 'קצר מדי' };
  const S = w.mapSize;
  if ([a, b].some((p) => p.x < 0 || p.y < 0 || p.x > S || p.y > S)) return { ...plan, valid: false, reason: 'מחוץ למפה' };
  if (start.kind === 'node' && end.kind === 'node' && start.node.id === end.node.id) return { ...plan, valid: false, reason: 'קצר מדי' };
  const box = segmentOBB(a, b, ROADS[type].width - 2);
  for (const bl of w.buildings) {
    if (obbOverlap(box, buildingOBB(bl))) return { ...plan, valid: false, reason: 'חוסם מבנה' };
  }
  if (!w.unlimited && cost > w.budget) return { ...plan, valid: false, reason: 'אין מספיק תקציב' };
  // מניעת כפילות: קטע שכבר קיים בין אותם צמתים
  if (start.kind === 'node' && end.kind === 'node') {
    const dup = w.edges.some((e) => (e.a === start.node.id && e.b === end.node.id) || (e.b === start.node.id && e.a === end.node.id));
    if (dup) return { ...plan, valid: false, reason: 'כבר קיים' };
  }
  return plan;
}

/** Adds a road between two snaps, splitting crossed edges into junctions. Returns the new edges. */
export function addRoad(w: World, start: Snap, end: Snap, type: RoadType): RoadEdge[] {
  const A = resolveEnd(w, start);
  const B = resolveEnd(w, end);
  // מציאת חיתוכים עם דרכים קיימות
  const nodes = nodeMap(w);
  const hits: { t: number; edge: RoadEdge; x: number; y: number }[] = [];
  for (const e of [...w.edges]) {
    if (e.a === A.id || e.b === A.id || e.a === B.id || e.b === B.id) continue;
    const [c, d] = edgeEnds(w, e, nodes);
    const h = segIntersect(A, B, c, d);
    if (h && h.t > 0.001 && h.t < 0.999 && h.u > 0.001 && h.u < 0.999) hits.push({ t: h.t, edge: e, x: h.x, y: h.y });
  }
  hits.sort((p, q) => p.t - q.t);
  const chain: RoadNode[] = [A];
  for (const h of hits) {
    const last = chain[chain.length - 1];
    if (dist(last, h) < 3) continue;
    chain.push(splitEdge(w, h.edge, h));
  }
  chain.push(B);
  const created: RoadEdge[] = [];
  for (let i = 0; i < chain.length - 1; i++) {
    const p = chain[i], q = chain[i + 1];
    if (p.id === q.id) continue;
    const exists = w.edges.find((e) => (e.a === p.id && e.b === q.id) || (e.a === q.id && e.b === p.id));
    if (exists) { exists.type = type; continue; }
    const e: RoadEdge = { id: newId(w), a: p.id, b: q.id, type };
    w.edges.push(e);
    created.push(e);
  }
  return created;
}

export function removeEdge(w: World, edgeId: number) {
  w.edges = w.edges.filter((e) => e.id !== edgeId);
  const used = new Set<number>();
  for (const e of w.edges) { used.add(e.a); used.add(e.b); }
  w.nodes = w.nodes.filter((n) => used.has(n.id));
}

/** Nearest edge to a point within tol, with distance. */
export function pickEdge(w: World, p: Vec, tol: number): RoadEdge | null {
  const nodes = nodeMap(w);
  let best: RoadEdge | null = null, bestD = tol;
  for (const e of w.edges) {
    const [a, b] = edgeEnds(w, e, nodes);
    const d = projectOnSegment(p, a, b).d - ROADS[e.type].width / 2;
    if (d < bestD) { bestD = d; best = e; }
  }
  return best;
}
