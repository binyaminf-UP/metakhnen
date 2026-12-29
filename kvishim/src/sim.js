/* מנוע המשחק. בלי ציור ובלי גישה לדף, כדי שאפשר יהיה לבדוק אותו לבד. */
import { DAY, KIND, RAIL, JUNC, GROUND, BUS, TRAINS, LINKS, SPOT_LINKS, START_POP, MAX_POP, TYPES, FAVOURITE, TRIP, RULES } from './balance.js';
import { FOLK, EVENTS, PROJECTS } from './content.js';

const DX = [1, 1, 0, -1, -1, -1, 0, 1], DY = [0, 1, 1, 1, 0, -1, -1, -1];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const mul = a => () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
function heap() {
  const h = [];
  return {
    get size() { return h.length; },
    push(v) { let i = h.push(v) - 1; while (i) { const p = (i - 1) >> 1; if (h[p][0] <= h[i][0]) break; [h[p], h[i]] = [h[i], h[p]]; i = p; } },
    pop() { const r = h[0], l = h.pop(); if (h.length) { h[0] = l; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= h.length) break; if (c + 1 < h.length && h[c + 1][0] < h[c][0]) c++; if (h[c][0] >= h[i][0]) break; [h[c], h[i]] = [h[i], h[c]]; i = c; } } return r; },
  };
}

export function createSim(source) {
  const rule = { ...RULES, ...source.rules }, own = source.projects || [], region = { ...source, projects: source.learn ? [] : [...own, ...PROJECTS.filter(p => p.needs !== 'rail' || !(rule.noRail || rule.ferry || source.electric || own.some(q => q.railMul)))] };
  /* ----- מפה סכמטית: מעלות גאוגרפיות למשבצות ----- */
  const [south, north, west, east] = region.box, kx = 111.32 * Math.cos((south + north) / 2 * Math.PI / 180) / region.km, ky = 110.9 / region.km;
  const at = (lat, lon) => [(lon - west) * kx, (north - lat) * ky], P = l => l.map(q => at(...q));
  const W = Math.round((east - west) * kx) + 1, H = Math.round((north - south) * ky) + 1, N = W * H, K = N;
  const id = (x, y) => y * W + x, X = n => n % N % W, Y = n => (n % N / W) | 0, key = (a, b) => { a %= N; b %= N; return a < b ? a * K + b : b * K + a; };
  const D = (a, b) => Math.hypot(a.x - b.x, a.y - b.y), nodeD = (n, p) => Math.hypot(X(n) - p.x, Y(n) - p.y);
  const SEAS = (region.seas || []).map(P), LANDS = (region.lands || []).map(P), LAKES = (region.lakes || []).map(P), RIVERS = (region.rivers || []).map(P), BORDER = P(region.border || []);
  const inPoly = (x, y, p) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > y) !== (p[j][1] > y) && x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c; };
  const water = (x, y) => SEAS.some(p => inPoly(x, y, p)) || LAKES.some(p => inPoly(x, y, p)) || (LANDS.length > 0 && !LANDS.some(p => inPoly(x, y, p)));
  const oval = ([lat, lon, rx, ry, r = 0]) => { const [x, y] = at(lat, lon); return { x, y, rx: rx / region.km, ry: ry / region.km, r }; };
  const inOval = (h, x, y) => { const dx = x - h.x, dy = y - h.y, c = Math.cos(h.r), q = Math.sin(h.r); return ((dx * c + dy * q) / h.rx) ** 2 + ((dy * c - dx * q) / h.ry) ** 2 < 1; };
  const HILLS = (region.hills || []).map(oval), RIDGES = (region.ridges || []).map(P);
  const segDist = (px, py, [ax, ay], [bx, by]) => { const dx = bx - ax, dy = by - ay, t = clamp(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1); return Math.hypot(ax + dx * t - px, ay + dy * t - py); };
  const lineDist = (x, y, l) => { let d = 99; for (let i = 1; i < l.length; i++) d = Math.min(d, segDist(x, y, l[i - 1], l[i])); return d; };
  const crosser = lines => { const m = new Map(), o = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); return (a, b) => { const k = key(a, b); if (m.has(k)) return m.get(k); if (a % N > b % N) [a, b] = [b, a]; const p = [X(a) + .013, Y(a) + .017], q = [X(b) + .013, Y(b) + .017]; let hit = false; for (const r of lines) for (let i = 1; i < r.length; i++) if (o(p, q, r[i - 1]) * o(p, q, r[i]) < 0 && o(r[i - 1], r[i], p) * o(r[i - 1], r[i], q) < 0) hit = !hit; m.set(k, hit); return hit; }; };
  const wet = crosser(RIVERS), abroad = crosser(BORDER.length ? [BORDER] : []);
  const HN = new Uint8Array(N), SN = new Uint8Array(N), TN = new Uint8Array(N), PK = new Uint8Array(N);
  for (let n = 0; n < N; n++) { HN[n] = HILLS.some(h => inOval(h, X(n), Y(n))); SN[n] = water(X(n), Y(n)); TN[n] = RIDGES.some(r => lineDist(X(n), Y(n), r) < .85); }

  /* ----- מקומות אמיתיים. אם שני מקומות צפופים מדי בקנה המידה הזה, המאוחר זז למשבצת הפנויה הקרובה ----- */
  const PLACES = [];
  for (const [kind, list] of [['town', region.towns], ['spot', region.spots]]) for (const t of list) {
    const [fx, fy] = at(t.lat, t.lon), sideways = (x, y) => { let c = 0; const o = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]), p = [fx, fy], q = [x + .013, y + .017]; for (let i = 1; i < BORDER.length; i++) if (o(p, q, BORDER[i - 1]) * o(p, q, BORDER[i]) < 0 && o(BORDER[i - 1], BORDER[i], p) * o(BORDER[i - 1], BORDER[i], q) < 0) c++; return c % 2 > 0; }; let best = null;
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const d = Math.hypot(x - fx, y - fy); if ((best && d >= best[0]) || SN[id(x, y)] || TN[id(x, y)] || PLACES.some(p => D(p, { x, y }) < 2.4) || sideways(x, y)) continue; best = [d, x, y]; }
    PLACES.push({ ...t, kind, x: best[1], y: best[2], n: id(best[1], best[2]), moved: best[0] });
  }
  const byName = new Map(PLACES.map(p => [p.name, p]));
  const GATES = (region.gates || []).map(q => { const [x, y] = at(q.lat, q.lon).map(Math.round); return { ...q, x, y, n: id(x, y) }; });
  // פסגות: מפוזרות כך שכביש בהר מתפתל ביניהן
  for (let n = 0; n < N; n++) PK[n] = HN[n] && !TN[n] && (X(n) + 2 * Y(n)) % 5 === 0 && !SN[n] && !PLACES.some(t => nodeD(n, t) < 2) && !GATES.some(t => nodeD(n, t) < 2) ? 1 : 0;
  const RESERVES = region.reserves.map(r => ({ name: r.name, by: r.by, ...oval([r.lat, r.lon, r.rx, r.ry, r.r]) }));

  /* ----- מצב ----- */
  const rnd = s => { const v = mul(s.rs)(); s.rs = s.rs * 48271 % 2147483647 || 1; return v; }, pick = (s, l) => l[Math.min(l.length - 1, Math.floor(rnd(s) * l.length))];
  const all = s => [...s.towns, ...s.spots], day = s => s.time / DAY;
  const level = t => t.pop < 20 ? 1 : t.pop < 42 ? 2 : 3, radius = t => .35 + .22 * Math.sqrt(t.pop);
  const shuffle = (s, l, chunk) => { const o = []; for (let i = 0; i < l.length; i += chunk) { const c = l.slice(i, i + chunk); while (c.length) o.push(c.splice(Math.floor(rnd(s) * c.length), 1)[0]); } return o; };
  function addPlace(s, name) {
    const p = byName.get(name); if (!p || all(s).some(q => q.name === name)) return null;
    const o = p.kind === 'town' ? { name, x: p.x, y: p.y, n: p.n, tier: p.tier, folk: p.folk, year: p.year, fact: p.fact, pop: START_POP[p.tier], sat: .7, trips: [], born: s.time } : { name, x: p.x, y: p.y, n: p.n, use: p.use, fact: p.fact, born: s.time };
    (p.kind === 'town' ? s.towns : s.spots).push(o); s.occ = null;
    // כביש שכבר עובר במשבצת הזאת נכנס עכשיו למקום החדש
    const over = s.roads.filter(r => r.k !== RAIL && r.path.indexOf(p.n) > 0 && r.path.at(-1) !== p.n); for (const r of over) split(s, r, r.path.indexOf(p.n)); if (s.thru[p.n] || s.junc[p.n]) { delete s.thru[p.n]; delete s.junc[p.n]; } if (s.jx) { settle(s); index(s); } return o;
  }
  // מחזירה תוכנית: [יום, [שמות]]. מקומות שמגיעים באותו זמן הם "גל".
  function schedule(s, list, from, gap, chunk) { let t = from; return shuffle(s, list, chunk).map(e => { const o = [t, Array.isArray(e) ? e : [e]]; t += gap * (Array.isArray(e) ? 1.6 : 1); return o; }); }
  function fresh(seed) {
    const s = { v: 4, region: region.id, time: 0, cash: rule.start, roads: [], rid: 1, junc: {}, thru: {}, towns: [], spots: [], sat: .7, acc: 0, pay: 0, trips: 0, days: 0, last: null, rs: (seed || 1) % 2147483646 + 1, phase: 0, hold: 0, risk: 0, fails: 0, ask: null, news: [], fx: [], nextEvent: 0, offers: {}, told: [], proj: {}, rail: !!rule.ferry, open: GATES.filter(q => q.open).map(q => q.name), boost: [], tunnelCost: 1, railCost: 1, railMul: 1, stars: 0, cross: 0, crossDay: 0 };
    for (let i = 0; i < 5; i++) rnd(s);
    s.reserves = shuffle(s, RESERVES.map((_, i) => i), 99).slice(0, region.pickReserves || 5).sort((a, b) => a - b);
    for (const n of region.start) addPlace(s, n);
    s.plan = schedule(s, region.first, 1.1, region.gap || .9, 2); prepare(s); assign(s); return s;
  }
  // שמורות שנבחרו למשחק הזה: אסור לסלול בהן, ולידן הסלילה יקרה יותר
  function prepare(s) {
    const g = s.ground = new Float32Array(N), b = s.block = new Uint8Array(N), ring = s.ring = new Uint8Array(N);
    const chosen = s.reserves.map(i => RESERVES[i]);
    for (let n = 0; n < N; n++) { const x = X(n), y = Y(n); if (PLACES.some(p => nodeD(n, p) < 1.5) || GATES.some(p => nodeD(n, p) < 1.5)) continue; if (chosen.some(r => inOval(r, x, y) || Math.hypot(r.x - x, r.y - y) < .75)) b[n] = 1; }
    for (let n = 0; n < N; n++) { if (!b[n]) for (let k = 0; k < 8; k++) { const x = X(n) + DX[k], y = Y(n) + DY[k]; if (x >= 0 && y >= 0 && x < W && y < H && b[id(x, y)]) ring[n] = 1; } g[n] = (TN[n] ? GROUND.tunnel * s.tunnelCost : PK[n] ? GROUND.peak : HN[n] ? GROUND.hill : 1) * (ring[n] ? rule.nearReserve : 1); }
    index(s);
  }
  const places = s => s.occ && s.occ.size === s.towns.length + s.spots.length ? s.occ : (s.occ = new Map(all(s).map(p => [p.n, p])));

  /* ----- רשת הדרכים: כל חיבור מפצל את הכביש למקטעים -----
     roads = מקטעים. מקטע מתחיל ונגמר במקום או בצומת.
     thru[n] = זוגות מקטעים שממשיכים זה את זה דרך הצומת n, כדי לדעת מי עובר מעל מי בגשר. */
  const len = (a, b) => X(a) !== X(b) && Y(a) !== Y(b) ? Math.SQRT2 : 1;
  const stretch = (s, a, b) => len(a, b) * (s.ground[a] + s.ground[b]) / 2 + (wet(a, b) ? GROUND.bridge : 0);
  const base = (s, path, k) => { let t = 0; for (let i = 1; i < path.length; i++) t += stretch(s, path[i - 1], path[i]); return Math.round(t * (k === RAIL ? railPrice(s) : KIND[k].cost)); };
  const railPrice = s => KIND[RAIL].cost * rule.railCost * (s.railCost || 1), trainsMax = rule.trainsMax || TRAINS.max;
  // כביש שנסגר בשיטפון. גשר נחל, או כביש ברמה גבוהה מספיק, מונעים את זה
  const floods = r => r.wet && !r.dry && r.k < (rule.floodAll ? 4 : 2) && r.k !== RAIL;
  const ends = r => [r.path[0], r.path.at(-1)], isPlace = (s, n) => places(s).has(n);
  const clone = s => ({ roads: s.roads.map(r => ({ ...r })), junc: structuredClone(s.junc), thru: structuredClone(s.thru), rid: s.rid, occ: places(s), towns: s.towns, spots: s.spots });
  const segsAt = net => { const m = new Map(), o = places(net); for (const r of net.roads) if (r.k !== RAIL) for (const n of ends(r)) if (!o.has(n)) { const l = m.get(n); l ? l.push(r.id) : m.set(n, [r.id]); } return m; };
  function swapId(net, n, a, b) { for (const p of net.thru[n] || []) for (let i = 0; i < 2; i++) if (p[i] === a) p[i] = b; const u = net.junc[n]?.up; if (u) for (let i = 0; i < 2; i++) if (u[i] === a) u[i] = b; }
  function split(net, r, i) {
    const n = r.path[i], share = (r.path.length - 1 - i) / (r.path.length - 1), b = { ...r, id: net.rid++, path: r.path.slice(i), paid: Math.round(r.paid * share) };
    swapId(net, r.path.at(-1), r.id, b.id); r.path = r.path.slice(0, i + 1); r.paid -= b.paid; net.roads.push(b); net.thru[n] = [[r.id, b.id]];
  }
  function addPath(net, path, k, paid) {
    const make = p => { const r = { id: net.rid++, k, path: p, paid: Math.round(paid * (p.length - 1) / (path.length - 1)), bus: false, trains: 1, dry: false, v: 0, pk: 0, until: 0, broken: 0 }; net.roads.push(r); return r; };
    if (k === RAIL) { const r = make(path); return [r, r]; }
    const mine = new Set(path);
    for (const r of [...net.roads]) if (r.k !== RAIL) for (let cur = r, i = 1; i < cur.path.length - 1; i++) if (mine.has(cur.path[i])) { const before = net.roads.length; split(net, cur, i); cur = net.roads[before]; i = 0; }
    const at = segsAt(net); for (const n of path) { const l = at.get(n); if (l && l.length === 2 && !net.thru[n]) net.thru[n] = [[l[0], l[1]]]; }
    let from = 0, prev = null, first = null;
    for (let i = 1; i < path.length; i++) if (i === path.length - 1 || at.has(path[i])) { const r = make(path.slice(from, i + 1)); if (prev) (net.thru[path[from]] ||= []).push([prev.id, r.id]); first ||= r; prev = r; from = i; }
    return [first, prev];
  }
  // אחרי מחיקה או שדרוג: אם בצומת נשארו רק שני מקטעים זהים, הם חוזרים להיות כביש אחד
  function tidy(net, n) {
    if (isPlace(net, n)) return; const l = net.roads.filter(r => r.k !== RAIL && ends(r).includes(n)); if (l.length > 2) return; delete net.thru[n]; if (l.length < 2) return;
    const [a, b] = l; if (a.k !== b.k || a.bus !== b.bus || (a.dry !== b.dry && (a.dry ? b.wet : a.wet)) || a.broken || b.broken) return; const pa = a.path.at(-1) === n ? a.path : [...a.path].reverse(), pb = b.path[0] === n ? b.path : [...b.path].reverse(); if (pa[0] === pb.at(-1)) return;
    swapId(net, pb.at(-1), b.id, a.id); a.path = [...pa, ...pb.slice(1)]; a.dry ||= b.dry; a.paid += b.paid; a.v = Math.max(a.v, b.v); a.pk = Math.max(a.pk, b.pk); net.roads = net.roads.filter(r => r !== b);
  }
  function junctions(net) {
    const m = new Map(), by = new Map(net.roads.map(r => [r.id, r]));
    for (const [n, l] of segsAt(net)) if (l.length > 2) { const pairs = (net.thru[n] || []).filter(p => l.includes(p[0]) && l.includes(p[1])); m.set(n, { segs: l, pairs, fast: l.some(i => by.get(i).k === 3), full: pairs.length > 1 && pairs.length * 2 === l.length }); }
    return m;
  }
  // כביש מהיר: מי שמתחבר אליו צריך מחלף. מי שרק חוצה אותו מקבל גשר, כלול במחיר.
  const missing = net => { let c = 0; for (const [n, j] of junctions(net)) if (j.fast && !j.full && net.junc[n]?.t !== 'inter') c++; return c; };
  function settle(net) { // מיישר את סוגי הצמתים אחרי שינוי, ומחזיר כמה כסף היה מושקע בצמתים שנעלמו
    let lost = 0; const js = junctions(net);
    for (const n of Object.keys(net.junc)) { const j = js.get(+n), q = net.junc[n]; if (!j || (q.t === 'over' && (j.pairs.length < 2 || (j.fast && !j.full)))) { lost += q.paid || 0; delete net.junc[n]; } else if (q.t === 'over' && !j.pairs.some(p => p[0] === q.up[0] && p[1] === q.up[1])) q.up = [...j.pairs.at(-1)]; }
    for (const n of Object.keys(net.thru)) { const j = js.get(+n); if (j) net.thru[n] = j.pairs; else delete net.thru[n]; }
    for (const [n, j] of js) if (j.fast) { const t = net.junc[n]?.t; if (!j.full) { if (t !== 'inter') net.junc[n] = { t: 'inter', paid: JUNC.inter.cost }; } else if (t !== 'over' && t !== 'inter') net.junc[n] = { t: 'over', up: [...j.pairs.at(-1)], paid: 0 }; }
    return lost;
  }
  function index(s) {
    s.edges = new Map(); s.rails = new Map(); s.occ = null;
    for (const r of s.roads) {
      r.len = 0; r.wet = false; r.hill = false; r.tunnel = 0; r.ring = false; r.gate = GATES.find(q => r.path.includes(q.n)) || null;
      for (let i = 1; i < r.path.length; i++) { const a = r.path[i - 1], b = r.path[i]; r.len += len(a, b); r.wet ||= wet(a, b); r.hill ||= !!HN[b]; if (TN[b]) r.tunnel++; r.ring ||= !!s.ring[b]; (r.k === RAIL ? s.rails : s.edges).set(key(a, b), r); }
    }
    s.jx = junctions(s);
  }
  function quote(s, path, k) { if (k === RAIL) return base(s, path, k); const c = clone(s); addPath(c, path, k, 0); return base(s, path, k) + JUNC.inter.cost * missing(c); }
  function build(s, path, k) { const c = quote(s, path, k); if (c > s.cash) return false; s.cash -= c; addPath(s, path, k, base(s, path, k)); settle(s); index(s); return true; }
  const refund = r => Math.floor(r.paid * rule.refund);
  function remove(s, r) { s.cash += refund(r); s.roads = s.roads.filter(q => q !== r); if (r.k !== RAIL) for (const n of ends(r)) tidy(s, n); s.cash += Math.floor(settle(s) * rule.refund); index(s); }
  function upCost(s, r, k) { const c = clone(s); c.roads.find(q => q.id === r.id).k = k; return Math.max(0, base(s, r.path, k) - base(s, r.path, r.k)) + JUNC.inter.cost * missing(c); }
  function upgrade(s, r, k) { const c = upCost(s, r, k); if (c > s.cash) return false; s.cash -= c; r.paid += Math.max(0, base(s, r.path, k) - base(s, r.path, r.k)); r.k = k; for (const n of ends(r)) tidy(s, n); settle(s); index(s); return true; }
  const plainLen = r => r.path.reduce((a, n, i) => i ? a + len(r.path[i - 1], n) : 0, 0);
  const busCost = (s, r) => Math.max(2, Math.round(plainLen(r) * BUS.cost * (s.busCheap ? .5 : 1)));
  function addBus(s, r) { const c = busCost(s, r); if (r.k !== 2 && r.k !== 3 || r.bus || c > s.cash) return false; s.cash -= c; if (s.busCheap) saved(s, 'bus', c); r.paid += c; r.bus = true; for (const n of ends(r)) tidy(s, n); settle(s); index(s); return true; }
  const trainCost = r => Math.round(plainLen(r) * TRAINS.cost * r.trains);
  function addTrains(s, r) { const c = trainCost(r); if (r.k !== RAIL || r.trains >= trainsMax || c > s.cash) return false; s.cash -= c; r.paid += c; r.trains++; return true; }
  const crossings = r => { let c = 0, was = false; for (let i = 1; i < r.path.length; i++) { const q = wet(r.path[i - 1], r.path[i]); if (q && !was) c++; was = q; } return c; };
  const dryCost = r => GROUND.dry * Math.max(1, crossings(r)) * (r.k === 3 ? 2 : 1);
  function addDry(s, r) { const c = dryCost(r); if (!rule.floodAll || !r.wet || r.dry || r.k === RAIL || c > s.cash) return false; s.cash -= c; r.paid += c; r.dry = true; r.until = 0; return true; }
  const fixCost = (s, r) => Math.max(3, Math.round(base(s, r.path, r.k) * .35));
  function fix(s, r) { const c = fixCost(s, r); if (!r.broken || c > s.cash) return false; s.cash -= c; r.broken = 0; return true; }
  function setJunc(s, n, t) { const was = s.junc[n] ? JUNC[s.junc[n].t].cost : 0, c = Math.max(0, JUNC[t].cost - was); if (c > s.cash) return false; s.cash -= c; const paid = (s.junc[n]?.paid || 0) + c; if (t === 'plain') delete s.junc[n]; else s.junc[n] = { t, paid, ...(t === 'over' ? { up: [...s.jx.get(n).pairs.at(-1)] } : {}) }; return true; }
  const juncOptions = j => j.fast ? (j.full ? ['over', 'inter'] : ['inter']) : ['plain', 'round', 'light', ...(j.pairs.length > 1 ? ['over'] : []), 'inter'];

  /* ----- סלילה אוטומטית: קצר, מעט פניות, זוויות של 45 מעלות ----- */
  const cost = new Float64Array(N * 9), from9 = new Int32Array(N * 9);
  function route(s, from, to, o = {}) {
    const goal = to instanceof Set ? to : new Set([to]), one = goal.size === 1 ? [...goal][0] : -1; const boat = rule.ferry && o.k === RAIL; if (one >= 0 && one !== from && ((SN[one] && !boat) || s.block[one])) return null; const taken = places(s), used = new Set(), E = new Set(), rail = o.k === RAIL, openGate = new Set(GATES.filter(q => s.open.includes(q.name)).map(q => q.n));
    for (const r of s.roads) if (r !== o.skip) { const same = (r.k === RAIL) === rail; r.path.forEach((n, i) => { if (same) used.add(n); if (i) E.add(key(r.path[i - 1], n)); }); }
    const ban = o.ban || new Set(), free = o.free || new Set(), tx = X(one), ty = Y(one), est = n => { if (one < 0) return 0; const a = Math.abs(X(n) - tx), b = Math.abs(Y(n) - ty); return Math.max(a, b) + .414 * Math.min(a, b); };
    const q0 = from * 9 + (o.dir ?? 8), h = heap(); cost.fill(Infinity); cost[q0] = 0; from9[q0] = -1; h.push([est(from), q0, 0]);
    while (h.size) {
      const [, q, d] = h.pop(); if (d > cost[q]) continue; const n = (q / 9) | 0, dir = q % 9;
      if (goal.has(n)) { const p = []; for (let c = q; c >= 0; c = from9[c]) p.push((c / 9) | 0); p.reverse(); return p.filter((m, i) => { const j = p.lastIndexOf(m); if (j > i) p.splice(i + 1, j - i); return true; }); }
      for (let k = 0; k < 8; k++) {
        let turn = 0; if (dir < 8) { turn = Math.min((k - dir + 8) % 8, (dir - k + 8) % 8); if (turn > 2) continue; }
        const x = X(n) + DX[k], y = Y(n) + DY[k]; if (x < 0 || y < 0 || x >= W || y >= H) continue; const m = id(x, y), end = goal.has(m);
        if (!end && (taken.has(m) || ban.has(m))) continue; if ((boat ? !SN[m] && !end && Math.min(nodeD(m, { x: X(from), y: Y(from) }), nodeD(m, { x: tx, y: ty })) > 2.3 : SN[m]) || s.block[m] || E.has(key(n, m))) continue;
        if (k % 2 && !rail && E.has(key(id(X(n), y), id(x, Y(n))))) continue;
        if (abroad(n, m) && !openGate.has(n) && !openGate.has(m)) continue;
        if (used.has(m) && !end && (rail || o.apart) && !boat) continue;
        const c = d + stretch(s, n, m) + (boat && !SN[m] ? 4 : 0) + [0, .7, 3][turn] + (!end && used.has(m) ? (free.has(m) ? .9 : 2.5) : 0), z = m * 9 + k;
        if (c < cost[z] - 1e-9) { cost[z] = c; from9[z] = q; h.push([c + est(m), z, c]); }
      }
    }
    return null;
  }
  const links = (s, n, rail = false) => s.roads.filter(r => (r.k === RAIL) === rail && ends(r).includes(n)).length;
  const limit = (o, rail = false) => o.use ? (rail ? 2 : SPOT_LINKS) : LINKS[level(o)] + (rail && rule.ferry ? 1 : 0);
  const isFull = (s, n, rail = false) => { const o = places(s).get(n); return !!o && links(s, n, rail) >= limit(o, rail); };
  const attached = (s, n) => s.roads.filter(r => r.k !== RAIL && ends(r).includes(n));
  // כשליישוב אין חיבור פנוי, הכביש החדש מתחבר לכביש שכבר מגיע אליו
  function joinNodes(s, n) { const near = new Set(), far = new Set(); for (const r of attached(s, n)) { const p = r.path[0] === n ? r.path : [...r.path].reverse(); p.forEach((m, i) => { if (i && !isPlace(s, m) && i < 10) (i > 1 && r.k < 3 ? near : far).add(m); }); } return near.size ? near : far; }
  /* הכביש הקצר ביותר בין שתי נקודות. לא חוצה כביש שכבר מגיע לאחד מהיישובים, אלא אם האצבע עברה עליו בכוונה. */
  function planRoad(s, from, to, k, finger = []) {
    if (from === to) return { why: '' };
    if (k === RAIL) {
      if (!isPlace(s, from) || !isPlace(s, to)) return { why: rule.ferry ? 'מעבורת מחברת בין יישובים ויעדים שליד הים' : 'מסילה מחברת בין יישובים ויעדים' };
      for (const n of [from, to]) if (isFull(s, n, true)) return { why: `אין מקום לעוד ${rule.ferry ? 'מעבורת' : 'מסילה'}: ${places(s).get(n).name}` };
      if (s.roads.some(r => r.k === RAIL && ends(r).includes(from) && ends(r).includes(to))) return { why: rule.ferry ? 'כבר יש מעבורת ביניהם' : 'כבר יש מסילה ביניהם' };
      const path = route(s, from, to, { k }); return path ? { path } : { why: rule.ferry ? 'אין דרך בים ביניהם. מעבורת יוצאת רק ממקום שליד הים' : 'אין מקום למסילה כאן' };
    }
    const near = (n, d) => [from, to].some(q => Math.hypot(X(q) - X(n), Y(q) - Y(n)) < d), free = new Set(), ban = new Set();
    for (const r of s.roads) if (r.k !== RAIL) for (const n of r.path) if (!near(n, 2.4) && finger.some(p => Math.hypot(p.x - X(n), p.y - Y(n)) < .75)) free.add(n);
    for (const q of [from, to]) if (isPlace(s, q)) for (const r of attached(s, q)) if (!r.path.some(n => free.has(n))) for (const n of r.path) ban.add(n);
    let a = from, note = ''; let goal = to;
    if (isFull(s, to)) { goal = joinNodes(s, to); note = places(s).get(to).name; for (const n of goal) if (n === from) return { why: 'כבר מחובר' }; }
    if (isFull(s, from)) { const c = [...joinNodes(s, from)].filter(n => !(goal instanceof Set && goal.has(n))).sort((p, q) => Math.hypot(X(p) - X(to), Y(p) - Y(to)) - Math.hypot(X(q) - X(to), Y(q) - Y(to))); if (!c.length) return { why: 'אין חיבור פנוי ביישוב הזה' }; a = c[0]; note = note || places(s).get(from).name; }
    if (goal instanceof Set && !goal.size) return { why: 'אין חיבור פנוי ביישוב הזה' };
    const path = route(s, a, goal, { ban, free, k }) || route(s, a, goal, { free, k }); return path ? { path, note } : { why: rule.ferry ? 'הים מפריד ביניהם. אפשר לחבר במעבורת' : 'אין מקום לכביש כזה' };
  }
  // משיכת מקטע דרך נקודה. הקצוות נשארים, ומשלמים רק על התוספת. עדיף בלי לחצות כבישים אחרים.
  function bend(s, r, via, o) {
    const [a, b] = ends(r); if (via === a || via === b) return route(s, a, b, o);
    if (!!SN[via] !== !!(rule.ferry && r.k === RAIL) || s.block[via] || isPlace(s, via) || s.roads.some(q => q !== r && (q.k === RAIL) === (r.k === RAIL) && q.path.includes(via))) return null; const p1 = route(s, a, via, o); if (!p1 || p1.includes(b)) return null;
    const m = p1.at(-2), dir = DX.findIndex((x, i) => x === X(via) - X(m) && DY[i] === Y(via) - Y(m)), p2 = route(s, via, b, { ...o, dir, ban: new Set(p1.slice(0, -1)) }); return p2 ? [...p1, ...p2.slice(1)] : null;
  }
  function replace(net, r, path) { // מחליף מסלול של מקטע, ומפצל אם המסלול החדש חוצה כבישים
    const [a, b] = ends(r); net.roads = net.roads.filter(q => q.id !== r.id); const [p, q] = addPath(net, path, r.k, r.paid); swapId(net, a, r.id, p.id); swapId(net, b, r.id, q.id);
    for (const t of net.roads) if (t.id >= p.id && path.includes(t.path[0]) && path.includes(t.path[1]) && t.k === r.k && !t.v) Object.assign(t, { bus: r.bus, dry: r.dry, trains: r.trains, v: r.v, pk: r.pk, until: r.until, broken: r.broken });
  }
  function reshaped(s, r, via) {
    const o = { skip: r, k: r.k }, p = bend(s, r, via, { ...o, apart: true }) || (r.k === RAIL ? null : bend(s, r, via, o)); if (!p) return null;
    const c = clone(s), was = missing(c); replace(c, r, p); return { path: p, cost: Math.max(0, base(s, p, r.k) - base(s, r.path, r.k)) + JUNC.inter.cost * Math.max(0, missing(c) - was) };
  }
  function reshape(s, r, q) { if (q.cost > s.cash) return false; s.cash -= q.cost; replace(s, { ...r, paid: r.paid + Math.max(0, base(s, q.path, r.k) - base(s, r.path, r.k)) }, q.path); settle(s); index(s); return true; }

  /* ----- תנועה ----- */
  const fxOn = (s, t) => s.fx.some(f => f.t === t && f.until > s.time), stopped = (s, r) => r.broken || r.until > s.time || (r.k === RAIL && (fxOn(s, 'strike') || fxOn(s, 'storm')));
  const cap = (s, r) => KIND[r.k].cap * (r.bus ? BUS.cap : 1) * (r.k === RAIL ? r.trains * rule.railCap * (s.railMul || 1) : 1) * (r.mul || 1);
  const load = (s, r) => r.v / cap(s, r), busy = (s, r) => r.pk / cap(s, r);
  const pace = (s, r) => KIND[r.k].speed * (r.k === RAIL ? rule.railSpeed : 1) / Math.min(8, 1 + .6 * load(s, r) ** 3) / (stopped(s, r) ? 9 : 1) / (r.hill && !r.tunnel && fxOn(s, 'snow') ? 2.2 : 1);
  const gateWait = (s, q) => 1 * Math.min(10, 1 + 1.5 * ((s.gateV?.[q.name] || 0) / q.cap) ** 3);
  const time = (s, r) => r.len / pace(s, r) + (r.gate ? gateWait(s, r.gate) : 0);
  const upper = (s, r, n) => { const j = s.junc[n]; return j?.t === 'over' && j.up.includes(r.id) ? n + N : n; };
  const HOURS = { work: [8, 1.5, 16.5, 1.8, 1], study: [8, 1.2, 13.5, 1.6, 1], shop: [16.5, 1.8, 18.5, 1.8, .7], health: [10, 1.8, 12, 1.8, .7], fun: [19, 1.5, 22, 1.4, .9], tour: [10, 1.8, 17, 1.8, .8], air: [7, 3, 18, 4, .6] }, bell = (h, m, w) => Math.exp(-(((h - m) / w) ** 2));
  const hour = s => (s.time / DAY % 1) * 24, there = (u, h) => HOURS[u][4] * bell(h, HOURS[u][0], HOURS[u][1]), back = (u, h) => HOURS[u][4] * bell(h, HOURS[u][2], HOURS[u][3]), flow = (u, h) => there(u, h) + back(u, h) + .03, night = h => h < 5.5 || h > 20;
  function graph(s, rail) {
    const g = new Map(), add = (a, b, e, c) => { let l = g.get(a); if (!l) g.set(a, l = []); l.push([b, e, c]); }, both = (a, b, e, c) => { add(a, b, e, c); add(b, a, e, c); };
    for (const r of s.roads) { const [a, b] = ends(r), c = time(s, r); if (r.k !== RAIL) both(upper(s, r, a), upper(s, r, b), r, c); else if (rail) { both(a + 2 * N, b + 2 * N, r, c); for (const n of [a, b]) if (!(g.get(n) || []).some(q => q[0] === n + 2 * N)) both(n, n + 2 * N, null, .5); } }
    return g;
  }
  function waits(s) { const inc = new Map(), pk = new Map(), m = new Map(); s.gateV = {}; for (const r of s.roads) { if (r.gate) s.gateV[r.gate.name] = (s.gateV[r.gate.name] || 0) + r.v * (ends(r).includes(r.gate.n) ? .5 : 1) * (r.k === RAIL ? .4 : 1); if (r.k !== RAIL) for (const n of ends(r)) { inc.set(n, (inc.get(n) || 0) + r.v / 2); pk.set(n, (pk.get(n) || 0) + r.pk / 2); } } s.jl = new Map(); for (const [n, j] of s.jx) { const t = s.junc[n]?.t || 'plain', J = { ...JUNC[t], cap: JUNC[t].cap * (s.juncMul || 1) }, q = inc.get(n) || 0; m.set(n, J.delay * Math.min(12, 1 + 1.5 * (q / J.cap) ** 3)); s.jl.set(n, { t, l: q / J.cap, pk: (pk.get(n) || 0) / J.cap, q, ...j }); } for (const o of all(s)) { m.set(o.n, .8); m.set(o.n + 2 * N, .25); } return m; }
  // עץ המסלולים המהירים אל יעד. st = כמה יישובים או יעדים עוברים בדרך
  function tree(s, g, root, w) { const d = new Map([[root, 0]]), nx = new Map(), st = new Map([[root, 0]]), tr = new Map([[root, false]]), done = new Set(), order = [], h = heap(), occ = places(s); h.push([0, root]); while (h.size) { const [c, n] = h.pop(); if (done.has(n)) continue; done.add(n); order.push(n); const z = n === root ? 0 : w.get(n) || 0, stop = n !== root && n < N && occ.has(n) ? 1 : 0; for (const [m, e, q] of g.get(n) || []) { const t = c + z + q; if (t < (d.get(m) ?? Infinity)) { d.set(m, t); nx.set(m, [n, e]); st.set(m, st.get(n) + stop); tr.set(m, tr.get(n) || (!!e && e.k === RAIL)); h.push([t, m]); } } } return { d, nx, st, tr, order }; }
  function targets(s) { const l = s.spots.map(p => ({ use: p.use, n: p.n, x: p.x, y: p.y, size: s.fx.some(f => f.t === 'festival' && f.name === p.name && f.until > s.time) ? 4 : 1, spot: p })); for (const t of s.towns) { if (level(t) > 1) l.push({ use: 'shop', n: t.n, x: t.x, y: t.y, size: .6, town: t }); if (level(t) > 2) l.push({ use: 'work', n: t.n, x: t.x, y: t.y, size: .8 * Math.sqrt(t.pop / 46), town: t }); } return l; }
  const inside = (t, g) => g.town === t, favourite = (t, use) => (FOLK[t.folk].w[use] ?? 1) >= FAVOURITE, motor = s => Math.min(rule.motorMax, 1 + rule.motor * day(s));
  const side = (() => { const m = new Map(); return p => { if (!region.sideA) return 0; if (!m.has(p.n)) m.set(p.n, inPoly(p.x, p.y, P(region.sideA)) ? 1 : 0); return m.get(p.n); }; })();
  function assign(s) {
    const hasRail = s.roads.some(r => r.k === RAIL), w = waits(s), g = graph(s, false), g2 = hasRail ? graph(s, true) : null, h = hour(s), aux = new Map(), G = s.targets = targets(s), by = new Map(), mot = motor(s);
    for (const t of s.towns) {
      t.trips = []; const f = FOLK[t.folk].w, L = []; let sum = 0;
      for (const u in TYPES) { const c = []; let z = 0; G.forEach((q, i) => { if (q.use !== u) return; const d = D(q, t); const v = q.size * Math.exp(-d / 9) * (inside(t, q) ? 2 : 1); z += v; c.push([i, v, d]); }); if (c.length) { const k = TYPES[u] * (f[u] ?? 1); sum += k; L.push([u, k, c, z]); } }
      for (const [u, k, c, z] of L) for (const [i, v, d] of c) { if (v / z < .05) continue; const p = { i, use: u, q: t.pop * mot * rule.demand * k / sum * v / z, local: inside(t, G[i]), fav: favourite(t, u), ideal: d + 1.5, t: 0, stops: 0, ease: s.stopSat, rail: 0, ok: true, abroad: side(t) !== side(G[i]) }; t.trips.push(p); if (!p.local) { let b = by.get(G[i].n); if (!b) by.set(G[i].n, b = []); b.push([t, p]); } }
    }
    s.trees = new Map(); const push = (R, vol) => { for (let j = R.order.length - 1; j > 0; j--) { const a = R.order[j], v = vol.get(a); if (!v) continue; const [b, e] = R.nx.get(a); if (e) aux.set(e, (aux.get(e) || 0) + v); vol.set(b, (vol.get(b) || 0) + v); } };
    for (const [n, l] of by) {
      const R = tree(s, g, n, w), Q = g2 && tree(s, g2, n, w), a = new Map(), b = new Map(); s.trees.set(n, { road: R, rail: Q });
      for (const [t, p] of l) {
        const tr = R.d.get(t.n) ?? Infinity, tq = Q && Q.tr.get(t.n) ? Q.d.get(t.n) : Infinity; p.ok = tr < Infinity || tq < Infinity; if (!p.ok) { p.t = Infinity; continue; }
        p.rail = tq === Infinity ? 0 : tr === Infinity ? 1 : 1 / (1 + Math.exp((tq - tr) / (.22 * p.ideal))); const sr = tr < Infinity ? R.st.get(t.n) : 0, sq = p.rail ? Q.st.get(t.n) : 0;
        p.t = (p.rail < 1 ? tr * (1 - p.rail) : 0) + (p.rail ? tq * p.rail : 0); p.stops = sr * (1 - p.rail) + sq * p.rail; const v = p.q * flow(p.use, h); if (p.rail < 1) a.set(t.n, (a.get(t.n) || 0) + v * (1 - p.rail)); if (p.rail) b.set(t.n, (b.get(t.n) || 0) + v * p.rail);
      }
      push(R, a); if (Q) push(Q, b);
    }
    for (const r of s.roads) { r.v += ((aux.get(r) || 0) - r.v) * .2; r.pk = Math.max(r.pk * .9965, r.v); r.mul = boostOf(s, r); }
  }
  const hits = (b, r) => r.k !== RAIL && (b.line ? r.path.some(n => lineDist(X(n), Y(n), P(b.line)) < 1) : r.path.some(n => { const [x, y] = at(b.lat, b.lon); return Math.hypot(X(n) - x, Y(n) - y) < b.km / region.km; }));
  function boostOf(s, r) { let m = 1; for (const b of s.boost) if (hits(b, r)) m *= s.time < b.done ? .6 : b.mul || 1; return m; }
  // איכות נסיעה 0–1: זמן מול הזמן האידיאלי, ועונש על כל תחנה בדרך
  const good = p => p.local ? 1 : p.ok ? clamp((rule.slack - p.t / p.ideal) / 1.6, 0, 1) * Math.max(.3, 1 - TRIP.stopSat * (p.ease || 1) * p.stops) : 0;
  const payOf = p => (p.local ? .35 : (p.fav ? TRIP.favouritePay : 1) * (p.stops < .5 ? TRIP.directPay : Math.max(.5, 1 - TRIP.stopPay * p.stops)));
  const upkeep = s => (s.keepMul || 1) * rule.keep * (1 + (motor(s) - 1) * .7) * s.roads.reduce((a, r) => a + r.len * (KIND[r.k].keep * (r.k === RAIL ? .6 + .4 * r.trains : 1) + (r.bus ? BUS.keep : 0)) + r.tunnel * .3, 0);
  function income(s) { const extra = Math.round(s.pay / rule.per), keep = Math.round(upkeep(s)); const b = rule.base + (s.grant || 0); return { base: b, trips: s.trips, extra, keep, sum: b + extra - keep }; }

  /* ----- אירועים ופרויקטים לאומיים ----- */
  const tell = (s, text, o) => s.news.push({ kind: 'event', text, o });
  function trouble(s, force) {
    const roads = s.roads.filter(r => r.k !== RAIL), can = { storm: rule.ferry && !fxOn(s, 'storm') && s.roads.some(r => r.k === RAIL), flood: roads.some(floods), snow: roads.some(r => r.hill && !r.tunnel), crash: roads.some(r => load(s, r) > .3 || r.pk > 5), quake: roads.length > 5, strike: !rule.ferry && s.roads.some(r => r.k === RAIL), festival: s.spots.some(p => p.use === 'fun' || p.use === 'tour') };
    const t = force || pick(s, (region.events || []).filter(e => can[e])); if (!t || !can[t]) return null; const E = EVENTS[t]; let extra = '', o = null; const until = s.time + E.days * DAY;
    const mid = r => ({ x: X(r.path[r.path.length >> 1]), y: Y(r.path[r.path.length >> 1]) }), title = r => ends(r).every(n => isPlace(s, n)) ? ends(r).map(n => places(s).get(n).name).join(' – ') : 'ליד ' + all(s).reduce((a, b) => D(b, mid(r)) < D(a, mid(r)) ? b : a).name, some = (l, one, many) => { o = mid(l.reduce((a, b) => b.pk > a.pk ? b : a)); extra = l.length === 1 ? one : `${l.length} ${many}`; };
    if (t === 'flood') { const l = roads.filter(floods); for (const r of l) r.until = until; some(l, rule.floodAll ? 'כביש אחד' : 'כביש מקומי אחד', rule.floodAll ? 'כבישים' : 'כבישים מקומיים'); }
    if (t === 'snow') some(roads.filter(r => r.hill && !r.tunnel), 'כביש הררי אחד', 'כבישים הרריים');
    if (t === 'strike') some(s.roads.filter(r => r.k === RAIL), 'קו רכבת אחד', 'קווי רכבת');
    if (t === 'storm') some(s.roads.filter(r => r.k === RAIL), 'קו מעבורת אחד', 'קווי מעבורת');
    if (t === 'crash') { const r = roads.reduce((a, b) => b.pk > a.pk ? b : a); r.until = until; o = mid(r); extra = title(r); }
    if (t === 'quake') { const l = roads.filter(r => r.wet || r.tunnel), r = pick(s, l.length ? l : roads); r.broken = s.time + E.days * DAY; o = mid(r); extra = title(r); }
    if (t === 'festival') { o = pick(s, s.spots.filter(p => p.use === 'fun' || p.use === 'tour')); extra = o.name; }
    s.fx.push({ t, until, name: extra, x: o.x, y: o.y, sat: s.sat }); s.news.push({ kind: 'event', t, text: (rule.floodAll && E.textAll || E.text).replace('%', extra), o }); return t;
  }
  // פרויקטים לאומיים נפתחים בהדרגה, ככל שנפתחים יישובים. אין מועד אחרון ואין קנס: השחקן מחליט מה לקדם ומתי
  const wide = region.start.length + region.first.flat().length, whole = wide + region.second.flat().length;
  const unlocked = s => s.phase < 1 ? [] : region.projects.filter((_, i) => i < 2 || all(s).length >= wide + Math.ceil((whole - wide) * (i - 1) / (region.projects.length - 1)));
  const choices = s => unlocked(s).filter(p => s.offers[p.id] !== 'yes').slice(0, 3), later = s => region.projects.filter(p => s.offers[p.id] !== 'yes').length - choices(s).length;
  function promote(s, id) {
    const p = choices(s).find(q => q.id === id); if (!p || p.cost > s.cash) return false;
    s.offers[id] = 'yes'; s.cash -= p.cost; const done = s.time + p.days * DAY; s.proj[id] = { cost: p.cost, start: s.time, done, sat: s.sat, got: 0 }; if (p.boost) s.boost.push({ ...p.boost, done }); s.fx.push({ t: 'project', id, until: done }); return true;
  }
  function finish(s, id) { const p = region.projects.find(q => q.id === id); if (p.gate) s.open.push(p.gate); if (p.grant) s.grant = (s.grant || 0) + p.grant; if (p.tunnelCost) { s.tunnelCost = p.tunnelCost; prepare(s); } if (p.bus) s.busCheap = true; if (p.railCost) s.railCost = p.railCost; if (p.railMul) s.railMul = p.railMul; for (const k of ['juncMul', 'stopSat', 'keepMul']) if (p[k]) s[k] = p[k]; s.news.push({ kind: 'built', id, text: p.done }); }
  const saved = (s, kind, v) => { for (const p of region.projects || []) if (p[kind] && s.proj[p.id]?.done <= s.time) s.proj[p.id].got += v; };
  // מה פרויקט לאומי עושה כרגע ברשת של השחקן, במספרים. state: new, no, work, done
  function projectInfo(s, p) {
    const q = s.proj[p.id], w = s.fx.find(f => f.t === 'project' && f.id === p.id), state = s.offers[p.id] === 'yes' ? w ? 'work' : 'done' : 'new', lines = [], per = v => Math.round(v * 100) + '%';
    let o = null; if (p.boost) { const [x, y] = p.boost.line ? P(p.boost.line)[p.boost.line.length >> 1] : at(p.boost.lat, p.boost.lon); o = { x, y }; } else if (p.gate) o = GATES.find(g => g.name === p.gate);
    const near = p.boost ? s.roads.filter(r => hits(p.boost, r)) : [], many = near.length === 1 ? 'כביש אחד' : `${near.length} כבישים`;
    if (p.boost) {
      if (!near.length) lines.push(state === 'done' ? (p.boost.mul ? 'אין לך כרגע כבישים באזור, ולכן התוספת עוד לא מנוצלת' : '') : 'אין לך כרגע כבישים באזור, ולכן העבודות לא יאטו דבר');
      else if (state === 'new') lines.push(`באזור יש לך ${many}. בזמן העבודות הם יכילו 40% פחות`);
      else if (state === 'work') lines.push(`העבודות מאטות כרגע ${many} שלך: קיבולת נמוכה ב-40%`);
      else if (p.boost.mul) { const r = near.reduce((a, b) => busy(s, b) > busy(s, a) ? b : a), l = busy(s, r); lines.push(`${many} שלך באזור: קיבולת גבוהה ב-${per(p.boost.mul - 1)}`, `בעמוס שבהם, העומס בשיא הוא ${per(l)}. בלי הפרויקט היה ${per(l * p.boost.mul)}`); }
    }
    if (p.grant && state === 'new') lines.push(`ההשקעה חוזרת אחרי ${Math.ceil(p.cost / p.grant)} ימי מענק`);
    if (p.stopSat && state !== 'work') { let a = 0, b = 0; for (const t of s.towns) for (const o of t.trips) if (!o.local && o.ok) { a += o.q; if (o.stops >= .5) b += o.q; } lines.push(`${per(a ? b / a : 0)} מהנסיעות שלך עוברות דרך תחנה`); }
    if (p.juncMul && state !== 'work') { const l = [...s.jl.values()].filter(j => j.t !== 'over'), top = Math.max(0, ...l.map(j => j.pk)); lines.push(!l.length ? 'אין לך עדיין צמתים, ולכן התוספת לא מנוצלת' : state === 'done' ? `בצומת העמוס ביותר, העומס בשיא הוא ${per(top)}. בלי הפרויקט היה ${per(top * p.juncMul)}` : `בצומת העמוס ביותר, העומס בשיא הוא ${per(top)}. אחרי הפרויקט יהיה ${per(top / p.juncMul)}`); }
    if (p.keepMul && state !== 'work') { const k = upkeep(s); lines.push(state === 'done' ? `התחזוקה עולה ${Math.round(k)} ליום, במקום ${Math.round(k / p.keepMul)}. עד עכשיו חסכת ${Math.round(q?.got || 0)}` : `התחזוקה שלך עולה היום ${Math.round(k)}. אחרי הפרויקט תעלה ${Math.round(k * p.keepMul)}`); }
    if (p.railMul && state === 'new') { const n = s.roads.filter(r => r.k === RAIL).length; lines.push(n ? `יש לך ${n === 1 ? 'קו אחד' : `${n} קווים`}${rule.ferry ? ' של מעבורות' : ' של רכבת'}` : 'אין לך עדיין קווים, ולכן התוספת לא תנוצל כרגע'); }
    if (state === 'done') {
      if (p.grant) lines.push(`מענק של ${p.grant} בכל יום` + (q ? `. עד עכשיו נכנסו ${q.got} מתוך ${q.cost} שהשקעת` : ''));
      if (p.bus) lines.push('נתיב אוטובוסים עולה חצי' + (q ? `. עד עכשיו חסכת ${q.got}` : ''));
      if (p.tunnelCost) lines.push(`מנהרה עולה פי ${GROUND.tunnel * p.tunnelCost} ממשבצת רגילה, במקום פי ${GROUND.tunnel}`);
      const rails = s.roads.filter(r => r.k === RAIL), word = rule.ferry ? 'קו מעבורת' : 'מסילה', count = rails.length === 1 ? 'קו אחד' : `${rails.length} קווים`;
      if (p.railCost) lines.push(`${word}: ${+railPrice(s).toFixed(1)} למשבצת, במקום ${+(railPrice(s) / p.railCost).toFixed(1)}`);
      if (p.railMul) { lines.push(rails.length ? `יש לך ${count}, וכל אחד מכיל ${per(p.railMul - 1)} יותר` : 'אין לך עדיין קווים, ולכן התוספת לא מנוצלת'); if (rails.length) { const l = Math.max(...rails.map(r => busy(s, r))); lines.push(`בעמוס שבהם, העומס בשיא הוא ${per(l)}. בלי הפרויקט היה ${per(l * p.railMul)}`); } }
      if (p.gate) lines.push(s.roads.some(r => r.gate?.name === p.gate) ? `במעבר החדש עוברים עכשיו ${Math.round((s.gateV?.[p.gate] || 0) * 10)} נוסעים` : 'עוד לא סללת כביש דרך המעבר החדש');
    }
    if (q) lines.push(`שביעות הרצון: ${per(q.sat)} כשאישרת, ${per(s.sat)} עכשיו. משפיעים עליה גם דברים אחרים`);
    return { state, o, near, lines: lines.filter(Boolean), left: w ? Math.max(1, Math.ceil((w.until - s.time) / DAY * 24)) : 0 };
  }

  /* ----- יעדים ----- */
  const joined = (s, o) => s.roads.some(r => ends(r).includes(o.n)), linked = s => all(s).filter(o => joined(s, o)).length;
  const SPECIAL = {
    rail: s => s.roads.filter(r => r.k === RAIL && r.pk > 1).length, bus: s => s.roads.filter(r => r.bus).length, tunnel: s => s.roads.filter(r => r.tunnel).length, dry: s => s.roads.filter(r => r.dry && r.wet).length, trains: s => s.roads.filter(r => r.k === RAIL && r.trains > 2).length,
    cross: s => Math.round(s.crossDay * 10), flow: s => s.towns.filter(t => t.pop > 41 && t.sat > .6).length,
  };
  function goals(s) {
    const total = all(s).length, first = s.phase === 0, sat = first ? rule.baseSat : rule.finalSat, hold = first ? rule.baseHold : rule.finalHold;
    const l = [{ t: 'לחבר את כל המקומות', v: linked(s), max: total }, { t: `${Math.round(sat * 100)}% שביעות רצון, ${hold} ימים ברצף`, v: Math.min(s.hold, hold), max: hold }];
    if (s.phase < 2 && s.plan.length) l.push({ t: 'מקומות שעוד ייפתחו', v: 0, max: s.plan.reduce((a, p) => a + p[1].length, 0), wait: true });
    if (!first) for (const q of region.final || []) l.push({ t: q.t, v: Math.min(q.n, SPECIAL[q.k](s)), max: q.n });
    return l;
  }
  const late = s => s.phase < 2 && rule.deadline > 0 && day(s) > rule.deadline;
  const met = s => goals(s).every(q => !q.wait && q.v >= q.max);
  function go(s) { // השחקן בחר להמשיך לפתח
    if (s.phase === 0) { s.phase = 1; s.hold = 0; s.cash += rule.bonus; s.plan = schedule(s, region.second, day(s) + .4, region.gap2 || 1.1, 2); s.nextEvent = day(s) + 1; } s.ask = null;
  }
  function endDay(s) {
    s.days++; s.last = income(s); s.cash += s.last.sum; saved(s, 'grant', s.grant || 0); if (s.keepMul) saved(s, 'keepMul', upkeep(s) / s.keepMul - upkeep(s)); for (const p of choices(s)) if (!s.told.includes(p.id)) { s.told.push(p.id); s.news.push({ kind: 'offer', id: p.id }); } s.pay = s.trips = 0; s.crossDay = s.cross; s.cross = 0;
    s.hold = s.sat >= (s.phase ? rule.finalSat : rule.baseSat) ? s.hold + 1 : 0;
    if (rule.reserveAnger) { const l = s.roads.filter(r => r.ring); if (l.length) { s.risk += Math.min(12, l.length * rule.reserveAnger); tell(s, `התושבים כועסים: ${l.length === 1 ? 'כביש אחד צמוד' : l.length + ' כבישים צמודים'} לשמורת טבע`); } }
    if (s.ask) return;
    if (s.phase === 0 && met(s)) { s.stars = Math.max(s.stars, 1); s.ask = { t: 'base' }; } else if (s.phase === 1 && met(s)) { s.phase = 2; s.stars = Math.max(s.stars, s.sat >= .8 && s.risk < 25 ? 3 : 2); s.ask = { t: 'done' }; }
  }
  function step(s, dt) {
    if (s.ask) return; const before = Math.floor(day(s)); s.time += dt; s.acc += dt;
    while (s.plan.length && s.plan[0][0] <= day(s)) { const [, names] = s.plan.shift(), l = names.map(n => addPlace(s, n)).filter(Boolean); if (l.length > 1) tell(s, `גל יישובים: ${l.map(o => o.name).join(', ')} נפתחו בבת אחת`, l[0]); for (const o of l) s.news.push({ kind: 'place', o, quiet: l.length > 1 }); }
    for (const f of s.fx) if (f.until <= s.time && f.t === 'project') finish(s, f.id); for (const r of s.roads) if (r.broken && r.broken < s.time) r.broken = 0;
    const wreck = s.roads.some(r => r.broken); s.fx = s.fx.filter(f => { if (f.until > s.time) return f.t !== 'quake' || wreck; if (EVENTS[f.t]) tell(s, EVENTS[f.t].end + (f.sat ? `. שביעות הרצון בזמן הזה: מ-${Math.round(f.sat * 100)}% ל-${Math.round(s.sat * 100)}%` : '')); return false; });
    while (s.acc >= .25) {
      s.acc -= .25; assign(s); const h = hour(s), r = .25 / DAY; let A = 0, Q = 0;
      for (const t of s.towns) {
        let a = 0, q = 0, raw = 0; for (const p of t.trips) { const f = p.q * flow(p.use, h), k = good(p), c = p.fav ? TRIP.favouriteCare : 1; q += f * c; a += f * k * c; raw += f; s.trips += f * k * r * 24; s.pay += f * k * payOf(p) * r * 24; if (p.abroad) s.cross += f * k * r * 24; }
        const l = level(t), now = q ? a / q : .5, act = Math.min(1.6, raw / t.pop / motor(s) / rule.demand * 4); t.sat += (now - t.sat) * Math.min(1, r * act * (now > t.sat ? 5 : 2.6));
        if (t.sat > .6) t.pop = Math.min(MAX_POP[t.tier], t.pop + (1 + t.pop * .035) * r); else if (t.sat < .35) t.pop = Math.max(6, t.pop - (1 + t.pop * .03) * r);
        if (level(t) > l) s.news.push({ kind: 'grown', o: t }); A += t.sat * t.pop; Q += t.pop;
      }
      s.sat = A / Q; const broke = (s.cash < 0 ? 7 : 0) + (late(s) ? rule.lateRisk : 0), low = Math.max(0, rule.satMin - s.sat) * 130 * rule.risk; s.risk = clamp(s.risk + (broke + low ? broke + low : -rule.calm) * r, 0, 100);
    }
    if (!s.rail && !rule.noRail && (day(s) > rule.railDay || s.roads.some(r => busy(s, r) > .9)) && s.towns.length > 3) { s.rail = true; s.news.push({ kind: 'rail' }); }
    if (Math.floor(day(s)) > before) endDay(s);
    if (s.phase > 0 && rule.events && day(s) >= s.nextEvent) { const rate = rule.events * (s.phase === 2 ? 1 + .12 * Math.max(0, s.days - (s.endless ||= s.days)) : 1); s.nextEvent = day(s) + (.6 + rnd(s) * .8) / rate; trouble(s); }
    if (s.risk >= 100 && s.ask?.t !== 'fail') { s.fails++; s.ask = { t: 'fail' }; }
  }

  /* ----- שמירה ----- */
  const SKIP = ['edges', 'rails', 'jx', 'jl', 'trees', 'targets', 'ground', 'block', 'ring', 'occ', 'news', 'gateV'];
  const pack = s => { const o = {}; for (const k in s) if (!SKIP.includes(k)) o[k] = s[k]; o.roads = s.roads.map(r => ({ id: r.id, k: r.k, path: r.path, paid: r.paid, bus: r.bus, trains: r.trains, dry: r.dry, v: +r.v.toFixed(2), pk: +r.pk.toFixed(2), until: r.until, broken: r.broken })); o.towns = s.towns.map(t => ({ ...t, trips: [] })); return structuredClone(o); };
  function unpack(o) { if (!o || o.v !== 4 || o.region !== region.id) return null; const s = { ...fresh(1), ...structuredClone(o), news: [], occ: null }; if (s.ask?.t === 'offer') s.ask = null; for (const k in s.offers) if (s.offers[k] !== 'yes') delete s.offers[k]; prepare(s); assign(s); return s; }

  return { region, rule, W, H, N, X, Y, id, key, D, at, P, SEAS, LANDS, LAKES, RIVERS, BORDER, HILLS, RIDGES, RESERVES, PLACES, GATES, PK, TN, SN, fresh, pack, unpack, prepare, index, all, day, level, radius, links, limit, isFull, isPlace, places, planRoad, route, base, quote, build, remove, refund, upCost, upgrade, busCost, addBus, trainCost, addTrains, trainsMax, railPrice, dryCost, addDry, floods, fixCost, fix, setJunc, juncOptions, reshaped, reshape, ends, junctions, load, busy, cap, pace, stopped, time, step, assign, good, payOf, favourite, hour, there, back, flow, night, income, upkeep, goals, met, late, go, choices, later, promote, trouble, projectInfo, joined, motor, wet, inside, addPlace, inOval };
}
