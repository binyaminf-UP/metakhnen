import { BALANCE, BUILDING_BY_ID, type RoadType } from '../config/balance';
import type { OBB } from './geom';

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
  saveVersion: 1;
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
    saveVersion: 1,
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
  const a: RoadNode = { id: newId(w), x: size, y: size / 2 };
  const b: RoadNode = { id: newId(w), x: size / 2 + 200, y: size / 2 };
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

/** Bring older saves up to date. Add a case here whenever the save format changes. */
export function migrateWorld(raw: any): World {
  if (!raw || typeof raw !== 'object') throw new Error('save is empty');
  if (raw.saveVersion === 1) return raw as World;
  throw new Error('unknown save version ' + raw.saveVersion);
}
