import { BALANCE, BUILDING_BY_ID, ROADS, WALK_RADIUS, WALK_SERVICES, type ServiceKey } from '../config/balance';
import { segToOBBDist } from './geom';
import { edgeEnds, edgeLength, nodeMap } from './roads';
import { buildingOBB, dateOf, population, type Building, type World } from './world';

const A = BALANCE.attract;

function find(parent: Map<number, number>, x: number): number {
  let r = x;
  while (parent.get(r)! !== r) r = parent.get(r)!;
  let c = x;
  while (parent.get(c)! !== r) { const n = parent.get(c)!; parent.set(c, r); c = n; }
  return r;
}

export function loadOf(b: Building): number {
  const def = BUILDING_BY_ID[b.kind];
  return (def.units ?? 0) * BALANCE.load.perUnit + (def.jobs ?? 0) * BALANCE.load.perJob;
}

/**
 * Recomputes everything that depends only on the layout: road access, the
 * road network component each building belongs to, power and water supply,
 * and residential attractiveness. Call after every build/demolish/undo/load.
 */
export function recomputeStructure(w: World) {
  const nodes = nodeMap(w);
  const parent = new Map<number, number>();
  for (const n of w.nodes) parent.set(n.id, n.id);
  for (const e of w.edges) {
    const ra = find(parent, e.a), rb = find(parent, e.b);
    if (ra !== rb) parent.set(ra, rb);
  }

  // גישה: הקטע הקרוב ביותר בטווח
  const comp = new Map<number, number>(); // building id -> component root
  const onAvenue = new Set<number>();
  for (const b of w.buildings) {
    const box = buildingOBB(b);
    let bestD = Infinity, bestEdge = -1;
    for (const e of w.edges) {
      const [p, q] = edgeEnds(w, e, nodes);
      const d = segToOBBDist(p, q, box) - ROADS[e.type].width / 2;
      if (d < bestD) { bestD = d; bestEdge = e.id; }
      if (e.type === 'avenue' && d <= BALANCE.accessDistance) onAvenue.add(b.id);
    }
    b.access = bestD <= BALANCE.accessDistance;
    if (b.access) {
      const e = w.edges.find((x) => x.id === bestEdge)!;
      comp.set(b.id, find(parent, e.a));
    }
  }

  // חשמל ומים מתפשטים ברשת הדרכים: כל רכיב קשירות מקבל את סך האספקה של המתקנים שבו
  const powerSupply = new Map<number, number>();
  const waterSupply = new Map<number, number>();
  for (const b of w.buildings) {
    const def = BUILDING_BY_ID[b.kind];
    const c = comp.get(b.id);
    if (c === undefined) continue;
    if (def.power) powerSupply.set(c, (powerSupply.get(c) ?? 0) + def.power);
    if (def.water) waterSupply.set(c, (waterSupply.get(c) ?? 0) + def.water);
  }
  for (const b of [...w.buildings].sort((p, q) => p.id - q.id)) {
    const def = BUILDING_BY_ID[b.kind];
    const c = comp.get(b.id);
    if (c === undefined) { b.powered = false; b.watered = false; continue; }
    if (def.cat === 'utility' || def.cat === 'park') { b.powered = true; b.watered = true; continue; }
    const load = loadOf(b);
    const ps = powerSupply.get(c) ?? 0;
    const ws = waterSupply.get(c) ?? 0;
    b.powered = ps >= load;
    b.watered = ws >= load;
    if (b.powered) powerSupply.set(c, ps - load);
    if (b.watered) waterSupply.set(c, ws - load);
  }

  // אטרקטיביות מגורים לפי שירותים פעילים ברדיוס
  const services = w.buildings.filter((b) => BUILDING_BY_ID[b.kind].service && b.access);
  const noisy = w.buildings.filter((b) => BUILDING_BY_ID[b.kind].noise);
  for (const b of w.buildings) {
    const def = BUILDING_BY_ID[b.kind];
    if (def.cat !== 'residential') { b.attract = 0; continue; }
    const got = new Set<ServiceKey>();
    for (const s of services) {
      const sd = BUILDING_BY_ID[s.kind].service!;
      if (s.id === b.id) continue;
      if (sd.key === 'shop' && !s.open) continue;
      if (Math.hypot(s.x - b.x, s.y - b.y) <= sd.radius) got.add(sd.key);
    }
    let a = A.base;
    for (const k of got) a += (A as Record<string, number>)[k] ?? 0;
    if (onAvenue.has(b.id)) a += A.avenue;
    for (const n of noisy) {
      if (Math.hypot(n.x - b.x, n.y - b.y) <= BUILDING_BY_ID[n.kind].noise!) { a -= A.noisePenalty; break; }
    }
    b.attract = Math.max(0, Math.min(A.max, a));
  }
}

export function functional(b: Building): boolean {
  return b.access && b.powered && b.watered;
}

export interface MonthReport { income: number; expense: number; closed: string[]; opened: string[] }

/** One month of simulation: occupancy, jobs, shops, economy. */
export function monthlyTick(w: World): MonthReport {
  const report: MonthReport = { income: 0, expense: 0, closed: [], opened: [] };
  const res = w.buildings.filter((b) => BUILDING_BY_ID[b.kind].units);
  const pop = population(w);
  const workforce = pop * BALANCE.workforceShare;

  // משרות פעילות
  const employers = w.buildings.filter((b) => {
    const d = BUILDING_BY_ID[b.kind];
    return d.jobs && functional(b) && b.open;
  });
  const totalJobs = employers.reduce((s, b) => s + BUILDING_BY_ID[b.kind].jobs!, 0);
  const fill = totalJobs > 0 ? Math.min(1, workforce / totalJobs) : 0;
  for (const b of w.buildings) b.jobsFilled = 0;
  for (const b of employers) b.jobsFilled = BUILDING_BY_ID[b.kind].jobs! * fill;

  // ביקוש למגורים: עולה כשיש עבודה
  const jobRatio = workforce > 0 ? totalJobs / workforce : 1;
  const demand = Math.max(0.65, Math.min(1.1, 0.65 + jobRatio * 0.45));

  for (const b of res) {
    const def = BUILDING_BY_ID[b.kind];
    const units = def.units!;
    const target = functional(b) ? units * Math.min(1, b.attract) * demand : 0;
    const step = Math.max(0.5, units * BALANCE.growthPerMonth);
    if (b.occupied < target) b.occupied = Math.min(target, b.occupied + step);
    else b.occupied = Math.max(target, b.occupied - step);
  }

  // עסקים: לקוחות = תושבים ברדיוס
  for (const b of w.buildings) {
    const def = BUILDING_BY_ID[b.kind];
    if (!def.shop) continue;
    let customers = 0;
    for (const r of res) {
      if (Math.hypot(r.x - b.x, r.y - b.y) <= def.shop.radius) customers += r.occupied * BALANCE.residentsPerUnit;
    }
    b.customers = customers;
    const ratio = customers / def.shop.needResidents;
    if (b.open) {
      b.lowMonths = ratio < BALANCE.shopCloseRatio && functional(b) ? b.lowMonths + 1 : 0;
      if (b.lowMonths >= BALANCE.shopCloseMonths) {
        b.open = false; b.lowMonths = 0; report.closed.push(def.name);
      }
    } else if (ratio >= BALANCE.shopReopenRatio) {
      b.open = true; report.opened.push(def.name);
    }
  }

  // הכנסות
  for (const b of w.buildings) {
    const def = BUILDING_BY_ID[b.kind];
    if (def.units) {
      const landValue = BALANCE.landValue.min + b.attract * BALANCE.landValue.perAttract;
      report.income += b.occupied * BALANCE.arnonaPerUnit * landValue;
    }
    if (def.taxPerJob && b.open) {
      const shopFactor = def.shop ? Math.min(1, b.customers / def.shop.needResidents) : 1;
      report.income += b.jobsFilled * def.taxPerJob * shopFactor;
    }
    report.expense += def.upkeep;
  }
  const nodes = nodeMap(w);
  for (const e of w.edges) report.expense += edgeLength(w, e, nodes) * ROADS[e.type].upkeepPerM;

  report.income = Math.round(report.income);
  report.expense = Math.round(report.expense);
  w.lastIncome = report.income;
  w.lastExpense = report.expense;
  if (!w.unlimited) w.budget += report.income - report.expense;

  const m = dateOf(w.day).monthIndex;
  w.history.push({ m, budget: Math.round(w.budget), pop: population(w) });
  if (w.history.length > 240) w.history.shift();
  return report;
}

/** Advances the clock; runs monthlyTick on each month boundary. */
export function advance(w: World, days: number, onMonth: (r: MonthReport) => void) {
  const before = Math.floor(w.day / 30);
  w.day += days;
  const after = Math.floor(w.day / 30);
  for (let i = before; i < after; i++) onMonth(monthlyTick(w));
}

/** Walkability grid: number of distinct daily services within walking radius, per cell. */
export function walkabilityGrid(w: World, cell = 50) {
  const n = Math.ceil(w.mapSize / cell);
  const grid = new Uint8Array(n * n);
  const services = w.buildings.filter((b) => {
    const s = BUILDING_BY_ID[b.kind].service;
    return s && WALK_SERVICES.includes(s.key) && b.access && b.open;
  });
  if (services.length === 0) return { n, cell, grid };
  const r = WALK_RADIUS;
  for (let gy = 0; gy < n; gy++) {
    for (let gx = 0; gx < n; gx++) {
      const x = (gx + 0.5) * cell, y = (gy + 0.5) * cell;
      const keys = new Set<ServiceKey>();
      for (const s of services) {
        if (Math.abs(s.x - x) > r || Math.abs(s.y - y) > r) continue;
        if (Math.hypot(s.x - x, s.y - y) <= r) keys.add(BUILDING_BY_ID[s.kind].service!.key);
      }
      grid[gy * n + gx] = keys.size;
    }
  }
  return { n, cell, grid };
}
