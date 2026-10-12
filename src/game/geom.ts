export interface Vec { x: number; y: number }

/** Oriented bounding box: center, half extents, rotation (radians). */
export interface OBB { cx: number; cy: number; hw: number; hh: number; rot: number }

export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
export const dist = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.y - b.y);

export function projectOnSegment(p: Vec, a: Vec, b: Vec) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  let t = l2 ? ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2 : 0;
  t = clamp(t, 0, 1);
  const x = a.x + dx * t, y = a.y + dy * t;
  return { t, x, y, d: Math.hypot(p.x - x, p.y - y) };
}

/** Intersection of segments ab and cd. Returns params t (on ab) and u (on cd), or null. */
export function segIntersect(a: Vec, b: Vec, c: Vec, d: Vec) {
  const r = { x: b.x - a.x, y: b.y - a.y };
  const s = { x: d.x - c.x, y: d.y - c.y };
  const den = r.x * s.y - r.y * s.x;
  if (Math.abs(den) < 1e-9) return null;
  const qp = { x: c.x - a.x, y: c.y - a.y };
  const t = (qp.x * s.y - qp.y * s.x) / den;
  const u = (qp.x * r.y - qp.y * r.x) / den;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return { t, u, x: a.x + r.x * t, y: a.y + r.y * t };
}

export function obbCorners(o: OBB): Vec[] {
  const c = Math.cos(o.rot), s = Math.sin(o.rot);
  const pts: Vec[] = [];
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const lx = sx * o.hw, ly = sy * o.hh;
    pts.push({ x: o.cx + lx * c - ly * s, y: o.cy + lx * s + ly * c });
  }
  return pts;
}

function axesOf(o: OBB): Vec[] {
  const c = Math.cos(o.rot), s = Math.sin(o.rot);
  return [{ x: c, y: s }, { x: -s, y: c }];
}

/** Separating-axis test for two OBBs. `margin` shrinks the test so touching edges don't count. */
export function obbOverlap(a: OBB, b: OBB, margin = 0.01): boolean {
  const ca = obbCorners(a), cb = obbCorners(b);
  for (const ax of [...axesOf(a), ...axesOf(b)]) {
    let minA = Infinity, maxA = -Infinity, minB = Infinity, maxB = -Infinity;
    for (const p of ca) { const v = p.x * ax.x + p.y * ax.y; minA = Math.min(minA, v); maxA = Math.max(maxA, v); }
    for (const p of cb) { const v = p.x * ax.x + p.y * ax.y; minB = Math.min(minB, v); maxB = Math.max(maxB, v); }
    if (maxA - margin <= minB || maxB - margin <= minA) return false;
  }
  return true;
}

export function segmentOBB(a: Vec, b: Vec, width: number): OBB {
  const len = dist(a, b);
  return { cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, hw: len / 2 + width / 2, hh: width / 2, rot: Math.atan2(b.y - a.y, b.x - a.x) };
}

export function toLocal(p: Vec, o: OBB): Vec {
  const c = Math.cos(-o.rot), s = Math.sin(-o.rot);
  const dx = p.x - o.cx, dy = p.y - o.cy;
  return { x: dx * c - dy * s, y: dx * s + dy * c };
}

export function pointInOBB(p: Vec, o: OBB): boolean {
  const l = toLocal(p, o);
  return Math.abs(l.x) <= o.hw && Math.abs(l.y) <= o.hh;
}

export function pointToOBBDist(p: Vec, o: OBB): number {
  const l = toLocal(p, o);
  const dx = Math.max(Math.abs(l.x) - o.hw, 0);
  const dy = Math.max(Math.abs(l.y) - o.hh, 0);
  return Math.hypot(dx, dy);
}

/** Exact distance between a segment and an OBB (0 if they touch). */
export function segToOBBDist(a: Vec, b: Vec, o: OBB): number {
  if (pointInOBB(a, o) || pointInOBB(b, o)) return 0;
  const cs = obbCorners(o);
  for (let i = 0; i < 4; i++) if (segIntersect(a, b, cs[i], cs[(i + 1) % 4])) return 0;
  let d = Math.min(pointToOBBDist(a, o), pointToOBBDist(b, o));
  for (const c of cs) d = Math.min(d, projectOnSegment(c, a, b).d);
  return d;
}
