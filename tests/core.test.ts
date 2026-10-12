import { describe, expect, it } from 'vitest';
import { BUILDING_BY_ID } from '../src/config/balance';
import { addBuilding, checkPlacement } from '../src/game/buildings';
import { obbOverlap, segIntersect, segToOBBDist } from '../src/game/geom';
import { History } from '../src/game/history';
import { addRoad, findSnap, planRoad } from '../src/game/roads';
import { monthlyTick, recomputeStructure } from '../src/game/sim';
import { alignPlacement, dirSnap } from '../src/game/grid';
import { createWorld, migrateWorld, population, type World } from '../src/game/world';

function emptyWorld(): World {
  const w = createWorld(50_000_000);
  w.nodes = []; w.edges = [];
  return w;
}
const free = (x: number, y: number) => ({ kind: 'free' as const, x, y });

describe('geometry', () => {
  it('detects segment intersection', () => {
    const h = segIntersect({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 5, y: -5 }, { x: 5, y: 5 });
    expect(h?.x).toBeCloseTo(5);
  });
  it('OBB overlap and separation', () => {
    expect(obbOverlap({ cx: 0, cy: 0, hw: 5, hh: 5, rot: 0 }, { cx: 8, cy: 0, hw: 5, hh: 5, rot: 0.3 })).toBe(true);
    expect(obbOverlap({ cx: 0, cy: 0, hw: 5, hh: 5, rot: 0 }, { cx: 20, cy: 0, hw: 5, hh: 5, rot: 0.3 })).toBe(false);
  });
  it('segment to OBB distance', () => {
    expect(segToOBBDist({ x: -50, y: 20 }, { x: 50, y: 20 }, { cx: 0, cy: 0, hw: 10, hh: 10, rot: 0 })).toBeCloseTo(10);
  });
});

describe('roads', () => {
  it('crossing roads create a junction', () => {
    const w = emptyWorld();
    addRoad(w, free(0, 500), free(1000, 500), 'street');
    addRoad(w, free(500, 0), free(500, 1000), 'street');
    expect(w.edges.length).toBe(4);
    expect(w.nodes.length).toBe(5);
  });
  it('snapping onto an edge splits it', () => {
    const w = emptyWorld();
    // הרחוב עובר במרכזי משבצות: y=510
    addRoad(w, free(10, 510), free(990, 510), 'street');
    const s = findSnap(w, { x: 405, y: 505 });
    expect(s.kind).toBe('edge');
    expect([s.x, s.y]).toEqual([410, 510]);
    addRoad(w, s, free(410, 910), 'street');
    expect(w.edges.length).toBe(3);
  });
  it('blocks roads through buildings and over budget', () => {
    const w = emptyWorld();
    addBuilding(w, { kind: 'apt4', x: 500, y: 500, rot: 0 });
    expect(planRoad(w, free(400, 500), free(600, 500), 'street').valid).toBe(false);
    w.budget = 10;
    expect(planRoad(w, free(0, 0), free(0, 300), 'street').reason).toBe('אין מספיק תקציב');
  });
});

describe('simulation', () => {
  function town() {
    const w = emptyWorld();
    addRoad(w, free(200, 500), free(1400, 500), 'street');
    // מגורים בצד אחד, שירותים בצד השני
    for (let i = 0; i < 6; i++) addBuilding(w, { kind: 'apt4', x: 300 + i * 30, y: 474, rot: 0 });
    addBuilding(w, { kind: 'solar', x: 800, y: 500 + 5 + 3 + 30, rot: 0 });
    addBuilding(w, { kind: 'water', x: 950, y: 500 + 5 + 3 + 15, rot: 0 });
    addBuilding(w, { kind: 'kindergarten', x: 420, y: 500 + 5 + 3 + 7, rot: 0 });
    addBuilding(w, { kind: 'grocery', x: 460, y: 500 + 5 + 3 + 6, rot: 0 });
    addBuilding(w, { kind: 'park_small', x: 520, y: 500 + 5 + 3 + 15, rot: 0 });
    return w;
  }

  it('buildings next to a road with utilities become functional and fill up', () => {
    const w = town();
    recomputeStructure(w);
    const res = w.buildings.filter((b) => b.kind === 'apt4');
    expect(res.every((b) => b.access && b.powered && b.watered)).toBe(true);
    for (let m = 0; m < 24; m++) monthlyTick(w);
    expect(population(w)).toBeGreaterThan(150);
    expect(w.history.length).toBe(24);
  });

  it('no water means nobody moves in', () => {
    const w = town();
    w.buildings = w.buildings.filter((b) => b.kind !== 'water');
    recomputeStructure(w);
    for (let m = 0; m < 12; m++) monthlyTick(w);
    expect(population(w)).toBe(0);
  });

  it('power is limited by supply', () => {
    const w = emptyWorld();
    addRoad(w, free(0, 500), free(3000, 500), 'street');
    addBuilding(w, { kind: 'solar', x: 100, y: 538, rot: 0 });
    const cap = BUILDING_BY_ID.solar.power!;
    const n = Math.ceil(cap / 40) + 5;
    for (let i = 0; i < n; i++) addBuilding(w, { kind: 'apt8', x: 200 + i * 32, y: 470, rot: 0 });
    recomputeStructure(w);
    const powered = w.buildings.filter((b) => b.kind === 'apt8' && b.powered).length;
    expect(powered).toBe(Math.floor(cap / 40));
  });

  it('undo restores layout and money', () => {
    const w = emptyWorld();
    const h = new History();
    const before = h.begin(w);
    const cost = checkPlacement(w, { kind: 'house', x: 100, y: 100, rot: 0 }).cost;
    addBuilding(w, { kind: 'house', x: 100, y: 100, rot: 0 });
    w.budget -= cost;
    h.commit(before, -cost, 'x');
    h.undo(w);
    expect(w.buildings.length).toBe(0);
    expect(w.budget).toBe(50_000_000);
  });
});

describe('grid', () => {
  it('roads are limited to 8 directions in whole cells', () => {
    expect(dirSnap({ x: 10, y: 10 }, { x: 95, y: 18 })).toEqual({ x: 90, y: 10 });
    expect(dirSnap({ x: 10, y: 10 }, { x: 75, y: 70 })).toEqual({ x: 70, y: 70 });
    expect(dirSnap({ x: 10, y: 10 }, { x: 12, y: -95 })).toEqual({ x: 10, y: -90 });
  });
  it('buildings align to grid lines at right angles', () => {
    const p = alignPlacement({ kind: 'apt4', x: 103, y: 51, rot: 0.2 }); // 1×2 משבצות
    expect(p.rot).toBe(0);
    expect([p.x, p.y]).toEqual([110, 60]);
    const q = alignPlacement({ kind: 'apt4', x: 103, y: 51, rot: 1.5 });
    expect([q.x, q.y]).toEqual([100, 50]);
  });
  it('migrates free-placement saves to the grid', () => {
    const v1: any = {
      saveVersion: 1, mapSize: 3000, nextId: 10, budget: 1000, unlimited: false, day: 0, lastIncome: 0, lastExpense: 0, history: [],
      nodes: [{ id: 1, x: 3, y: 503 }, { id: 2, x: 500, y: 498 }, { id: 3, x: 6, y: 507 }],
      edges: [{ id: 4, a: 1, b: 2, type: 'street' }, { id: 5, a: 3, b: 2, type: 'street' }],
      buildings: [
        { id: 6, kind: 'house', x: 100, y: 480, rot: 0.1, occupied: 0, jobsFilled: 0, open: true, lowMonths: 0, access: false, powered: false, watered: false, attract: 0, customers: 0 },
        { id: 7, kind: 'house', x: 104, y: 482, rot: 0, occupied: 0, jobsFilled: 0, open: true, lowMonths: 0, access: false, powered: false, watered: false, attract: 0, customers: 0 },
      ],
    };
    const w = migrateWorld(v1);
    expect(w.saveVersion).toBe(2);
    expect(w.nodes.length).toBe(2); // שני צמתים התמזגו
    expect(w.edges.length).toBe(1); // קטע כפול הוסר
    expect(w.buildings.length).toBe(1); // מבנה חופף הוסר
    expect(w.budget).toBe(1000 + BUILDING_BY_ID.house.cost);
  });
});

describe('road snapping', () => {
  it('a near miss connects to the nearby road end', () => {
    const w = emptyWorld();
    addRoad(w, free(110, 110), free(510, 110), 'street');
    const s = findSnap(w, { x: 528, y: 112 }, 21); // משבצת אחת אחרי הקצה
    expect(s.kind).toBe('node');
    expect([s.x, s.y]).toEqual([510, 110]);
    const e = findSnap(w, { x: 300, y: 125 }, 21);
    expect(e.kind).toBe('edge');
    expect([e.x, e.y]).toEqual([310, 110]);
  });
});
