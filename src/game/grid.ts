import { BUILDING_BY_ID, GRID } from '../config/balance';
import type { Vec } from './geom';

/** Center of the grid cell containing coordinate v. Roads run through cell centers. */
export const cellCenter = (v: number) => (Math.floor(v / GRID) + 0.5) * GRID;
export const cellCenterPt = (p: Vec): Vec => ({ x: cellCenter(p.x), y: cellCenter(p.y) });

/** Normalize a rotation to the nearest multiple of 90°, in [0, 2π). */
export function rightAngle(rot: number): number {
  const q = ((Math.round(rot / (Math.PI / 2)) % 4) + 4) % 4;
  return (q * Math.PI) / 2;
}

/** World-axis extents (meters) of a building footprint at a given rotation. */
export function footprint(kind: string, rot: number) {
  const def = BUILDING_BY_ID[kind];
  const q = Math.round(rightAngle(rot) / (Math.PI / 2));
  return q % 2 === 0 ? { ex: def.w, ey: def.h } : { ex: def.h, ey: def.w };
}

/** Position the center so that the footprint's edges lie on grid lines. */
export function alignCenter(c: number, extent: number) {
  return Math.round((c - extent / 2) / GRID) * GRID + extent / 2;
}

export function alignPlacement<T extends { kind: string; x: number; y: number; rot: number }>(p: T): T {
  p.rot = rightAngle(p.rot);
  const { ex, ey } = footprint(p.kind, p.rot);
  p.x = alignCenter(p.x, ex);
  p.y = alignCenter(p.y, ey);
  return p;
}

/**
 * Restrict a road drawn from `start` towards `p` to one of 8 directions,
 * with a length in whole grid steps. `start` must be a cell center.
 */
export function dirSnap(start: Vec, p: Vec): Vec {
  const dx = p.x - start.x, dy = p.y - start.y;
  const k = Math.round(Math.atan2(dy, dx) / (Math.PI / 4));
  const a = (k * Math.PI) / 4;
  const ux = Math.round(Math.cos(a)), uy = Math.round(Math.sin(a));
  const proj = dx * ux + dy * uy;
  const n = Math.max(0, Math.round(proj / ((ux * ux + uy * uy) * GRID)));
  return { x: start.x + ux * n * GRID, y: start.y + uy * n * GRID };
}
