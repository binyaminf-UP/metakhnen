import { BALANCE, BUILDING_BY_ID, ROADS, type RoadType } from '../config/balance';
import { obbOverlap, segmentOBB, type OBB } from './geom';
import { alignPlacement, cellCenter } from './grid';

export interface RoadNode { id: number; x: number; y: number }
export interface RoadEdge { id: number; a: number; b: number; type: RoadType }

export interface Building {
  id: number;
  kind: string;
  x: number;
  y: number;
  rot: number; // radians
  occupied: number; // יח"ד מאוכלסות (שבר מותר)
  jobsFilled: number;
  open: boolean; // לעסקים: פתוח/סגור
  lowMonths: number; // חודשים רצופים עם מעט לקוחות
  // שדות נגזרים – מחושבים מחדש אחרי כל שינוי במבנה העיר
  access: boolean;
  powered: boolean;
  watered: boolean;
  attract: number;
  customers: number;
}

export interface HistoryPoint { m: number; budget: number; pop: number }

export interface World {
  saveVersion: 2;
  mapSize: number;
  nodes: RoadNode[];
  edges: RoadEdge[];
  buildings: Building[];
  nextId: number;
  budget: number;
  unlimited: boolean;
  day: number; // ימים מתחילת המשחק
  lastIncome: number;
  lastExpense: number;
  history: HistoryPoint[];
}

export function newId(w: World): number { return w.nextId++; }

export function createWorld(startBudget: number): World {
  const size = BALANCE.map.size;
  const w: World = {
    saveVersion: 2,
    mapSize: size,
    nodes: [],
    edges: [],
    buildings: [],
    nextId: 1,
    budget: Number.isFinite(startBudget) ? startBudget : 0,
    unlimited: !Number.isFinite(startBudget),
    day: 0,
    lastIncome: 0,
    lastExpense: 0,
    history: [],
  };
  // כביש כניסה בין-עירוני: שדרה מהקצה המזרחי עד מרכז המפה
  const a: RoadNode = { id: newId(w), x: cellCenter(size - 1), y: cellCenter(size / 2) };
  const b: RoadNode = { id: newId(w), x: cellCenter(size / 2 + 200), y: cellCenter(size / 2) };
  w.nodes.push(a, b);
  w.edges.push({ id: newId(w), a: a.id, b: b.id, type: 'avenue' });
  return w;
}

export function buildingOBB(b: { kind: string; x: number; y: number; rot: number }): OBB {
  const def = BUILDING_BY_ID[b.kind];
  return { cx: b.x, cy: b.y, hw: def.w / 2, hh: def.h / 2, rot: b.rot };
}

export function dateOf(day: number) {
  const m = Math.floor(day / 30);
  return { year: Math.floor(m / 12) + 1, month: (m % 12) + 1, monthIndex: m };
}

export function population(w: World): number {
  let units = 0;
  for (const b of w.buildings) units += b.occupied;
  return Math.round(units * BALANCE.residentsPerUnit);
}

/** Structural part of the world, used for undo snapshots. */
export interface Structure { nodes: RoadNode[]; edges: RoadEdge[]; buildings: Building[]; nextId: number }

export function snapshotStructure(w: World): Structure {
  return structuredClone({ nodes: w.nodes, edges: w.edges, buildings: w.buildings, nextId: w.nextId });
}

export function restoreStructure(w: World, s: Structure) {
  const c = structuredClone(s);
  w.nodes = c.nodes; w.edges = c.edges; w.buildings = c.buildings; w.nextId = c.nextId;
}

/** Bring older saves up to date. Add a step here whenever the save format changes. */
export function migrateWorld(raw: any): World {
  if (!raw || typeof raw !== 'object') throw new Error('save is empty');
  if (raw.saveVersion === 1) migrateV1toV2(raw);
  if (raw.saveVersion === 2) return raw as World;
  throw new Error('unknown save version ' + raw.saveVersion);
}

/**
 * v1 used free placement. v2 is grid based: road nodes move to cell centers,
 * buildings snap to the grid at right angles, and buildings that no longer fit
 * are removed with a full refund.
 */
function migrateV1toV2(w: any) {
  const byPos = new Map<string, number>();
  const remap = new Map<number, number>();
  const nodes: RoadNode[] = [];
  for (const n of w.nodes as RoadNode[]) {
    const x = cellCenter(n.x), y = cellCenter(n.y);
    const key = x + ',' + y;
    if (!byPos.has(key)) { byPos.set(key, n.id); nodes.push({ id: n.id, x, y }); }
    remap.set(n.id, byPos.get(key)!);
  }
  const seen = new Set<string>();
  const edges: RoadEdge[] = [];
  for (const e of w.edges as RoadEdge[]) {
    const a = remap.get(e.a)!, b = remap.get(e.b)!;
    const key = a < b ? a + '-' + b : b + '-' + a;
    if (a === b || seen.has(key)) continue;
    seen.add(key);
    edges.push({ ...e, a, b });
  }
  const pos = new Map(nodes.map((n) => [n.id, n]));
  const roadBoxes = edges.map((e) => segmentOBB(pos.get(e.a)!, pos.get(e.b)!, ROADS[e.type].width - 2));
  const kept: Building[] = [];
  for (const b of w.buildings as Building[]) {
    if (!BUILDING_BY_ID[b.kind]) continue;
    alignPlacement(b);
    const box = buildingOBB(b);
    const blocked = roadBoxes.some((r) => obbOverlap(box, r)) || kept.some((k) => obbOverlap(box, buildingOBB(k)));
    if (blocked) { if (!w.unlimited) w.budget += BUILDING_BY_ID[b.kind].cost; continue; }
    kept.push(b);
  }
  w.nodes = nodes; w.edges = edges; w.buildings = kept;
  w.saveVersion = 2;
}
