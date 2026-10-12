import { BUILDING_BY_ID, ROADS } from '../config/balance';
import { obbOverlap, pointInOBB, segmentOBB, type Vec } from './geom';
import { edgeEnds, nodeMap } from './roads';
import { buildingOBB, newId, type Building, type World } from './world';

export interface Placement { kind: string; x: number; y: number; rot: number }
export interface PlacementCheck { valid: boolean; reason?: string; cost: number }

export function checkPlacement(w: World, p: Placement): PlacementCheck {
  const def = BUILDING_BY_ID[p.kind];
  const cost = def.cost;
  const box = buildingOBB(p);
  const S = w.mapSize;
  const r = Math.hypot(def.w, def.h) / 2;
  if (p.x - r < 0 || p.y - r < 0 || p.x + r > S || p.y + r > S) return { valid: false, reason: 'מחוץ למפה', cost };
  for (const b of w.buildings) {
    if (obbOverlap(box, buildingOBB(b))) return { valid: false, reason: 'חופף מבנה אחר', cost };
  }
  const nodes = nodeMap(w);
  for (const e of w.edges) {
    const [a, b] = edgeEnds(w, e, nodes);
    if (obbOverlap(box, segmentOBB(a, b, ROADS[e.type].width - 2))) return { valid: false, reason: 'על דרך', cost };
  }
  if (!w.unlimited && cost > w.budget) return { valid: false, reason: 'אין מספיק תקציב', cost };
  return { valid: true, cost };
}

export function addBuilding(w: World, p: Placement): Building {
  const b: Building = {
    id: newId(w), kind: p.kind, x: p.x, y: p.y, rot: p.rot,
    occupied: 0, jobsFilled: 0, open: true, lowMonths: 0,
    access: false, powered: false, watered: false, attract: 0, customers: 0,
  };
  w.buildings.push(b);
  return b;
}

export function removeBuilding(w: World, id: number) {
  w.buildings = w.buildings.filter((b) => b.id !== id);
}

export function pickBuilding(w: World, p: Vec): Building | null {
  for (let i = w.buildings.length - 1; i >= 0; i--) {
    const b = w.buildings[i];
    if (pointInOBB(p, buildingOBB(b))) return b;
  }
  return null;
}
