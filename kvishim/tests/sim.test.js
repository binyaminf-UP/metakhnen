import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { createSim } from '../src/sim.js';
import { REGIONS } from '../src/regions.js';
import { KIND, LINKS, RAIL } from '../src/balance.js';

const sims = Object.fromEntries(REGIONS.map(r => [r.id, createSim(r)])), C = sims.center;
const rich = (S, seed = 5) => { const s = S.fresh(seed); s.cash = 1e6; s.plan = []; return s; };
const node = (S, s, name) => S.all(s).find(o => o.name === name).n;
const lay = (S, s, a, b, k = 1, finger) => { const q = S.planRoad(s, a, b, k, finger); if (q.path) S.build(s, q.path, k); return q; };
function sound(S, s) { // כל צומת פנימי שייך למקטע אחד, וכל הפניה למקטע קיימת
  const ids = new Set(s.roads.map(r => r.id)), roads = s.roads.filter(r => r.k !== RAIL), end = new Set(roads.flatMap(r => S.ends(r))), inner = new Set();
  expect(ids.size).toBe(s.roads.length);
  for (const r of roads) for (const n of r.path.slice(1, -1)) { expect(end.has(n)).toBe(false); expect(inner.has(n)).toBe(false); inner.add(n); }
  for (const l of Object.values(s.thru)) for (const p of l) for (const i of p) expect(ids.has(i)).toBe(true);
  for (const j of Object.values(s.junc)) if (j.up) for (const i of j.up) expect(ids.has(i)).toBe(true);
}

describe('נתונים', () => {
  for (const r of REGIONS) it(`${r.id}: כל מקום קיים, מופיע פעם אחת ונגיש`, () => {
    const S = sims[r.id], names = [...r.start, ...r.first, ...r.second].flat(); expect([...names].sort()).toEqual(S.PLACES.map(p => p.name).sort());
    for (const p of S.PLACES) expect(p.fact.length).toBeGreaterThan(5); for (const t of r.towns) expect(t.year).toBeTruthy();
    const s = { ...S.fresh(3), roads: [], occ: null }, a = S.PLACES[0].n; s.open = S.GATES.map(g => g.name); s.towns = []; s.spots = []; const seen = new Set([a]), todo = [a], ways = r.rules.ferry ? [1, RAIL] : [1];
    while (todo.length) { const n = todo.pop(); for (const p of S.PLACES) if (!seen.has(p.n) && ways.some(k => S.route(s, n, p.n, { k }))) { seen.add(p.n); if (r.rules.ferry) todo.push(p.n); } } expect(S.PLACES.filter(p => !seen.has(p.n)).map(p => p.name)).toEqual([]);
  });
  it('עיר ראשית לא מתחילה ככפר', () => { const s = rich(C); expect(C.level(C.addPlace(s, 'ירושלים'))).toBe(3); expect(C.level(C.addPlace(s, 'שוהם'))).toBe(1); });
  it('פיסוק: בלי em dash, מקף עברי ומירכאות טיפוגרפיות', () => { const dir = new URL('..', import.meta.url); for (const f of ['index.html', 'STAGES.md', 'README.md', ...readdirSync(new URL('src', dir)).map(q => 'src/' + q)]) expect(readFileSync(new URL(f, dir), 'utf8'), f).not.toMatch(/[\u2014\u05BE\u201C\u201D\u201E\u05F4]/); });
});

describe('סלילה', () => {
  it('חיבור לאמצע כביש מפצל אותו, ואפשר לשדרג או למחוק רק מקטע אחד', () => {
    const s = rich(C), a = node(C, s, 'פתח תקווה'), b = node(C, s, 'רחובות'); lay(C, s, a, b); expect(s.roads).toHaveLength(1); const mid = s.roads[0].path[7];
    lay(C, s, node(C, s, 'מזכרת בתיה'), mid); expect(s.roads).toHaveLength(3); sound(C, s);
    const north = s.roads.find(r => C.ends(r).includes(a)); C.upgrade(s, north, 2); expect(s.roads.map(r => r.k).sort()).toEqual([1, 1, 2]); C.remove(s, north); expect(s.roads.some(r => C.ends(r).includes(b))).toBe(true); expect(s.roads).toHaveLength(1); sound(C, s);
  });
  it('כפר 1, עיירה 2, עיר 4; כשאין חיבור פנוי הכביש מצטרף לכביש קיים', () => {
    expect(LINKS).toEqual([0, 1, 2, 4]); const s = rich(C), v = node(C, s, 'מזכרת בתיה'); lay(C, s, v, node(C, s, 'רחובות')); lay(C, s, v, node(C, s, 'גדרה')); expect(C.links(s, v)).toBe(1); expect(C.joined(s, C.places(s).get(node(C, s, 'גדרה')))).toBe(true); sound(C, s);
  });
  it('כביש חדש לא חוצה כביש שכבר מגיע לאותה עיר, אלא אם האצבע עברה עליו', () => {
    const s = rich(C), a = node(C, s, 'פתח תקווה'), b = node(C, s, 'רחובות'); lay(C, s, a, b); const old = new Set(s.roads[0].path); const q = C.planRoad(s, node(C, s, 'פארק הירקון'), b, 1); expect(q.path.slice(1, -1).some(n => old.has(n))).toBe(false);
  });
  it('חצייה מכוונת: כשהאצבע עוברת על הכביש, מותר לחצות אותו', () => {
    const s = rich(C), pt = node(C, s, 'פתח תקווה'), r = node(C, s, 'רחובות'); lay(C, s, pt, r); const p = s.roads[0].path, m = p[p.length >> 1], y = C.Y(m), x = C.X(m), from = C.id(x - 4, y), to = C.id(x + 4, y), finger = [...Array(17)].map((_, i) => ({ x: x - 4 + i / 2, y }));
    const q = C.planRoad(s, from, to, 1, finger); expect(q.path.some(n => p.includes(n))).toBe(true); C.build(s, q.path, 1); expect(s.roads).toHaveLength(4); expect(s.jx.size).toBe(1); sound(C, s);
  });
  it('אי אפשר לסלול בשמורה, וגבול חוצים רק במעבר פתוח', () => {
    for (const S of Object.values(sims)) for (let seed = 1; seed < 4; seed++) { const s = S.fresh(seed), l = S.all(s); for (const p of l.slice(1)) { const q = S.route(s, l[0].n, p.n); if (q) expect(q.some(n => s.block[n])).toBe(false); } }
    const S = sims.jordan, s = rich(S), g = S.GATES[0].n, q = S.route(s, node(S, s, 'בית שאן'), node(S, s, 'אירביד')); expect(q).toContain(g); s.open = []; expect(S.route(s, node(S, s, 'בית שאן'), node(S, s, 'אירביד'))).toBe(null);
  });
  it('משיכת מקטע שומרת על הקצוות ועל שאר הכבישים', () => {
    const s = rich(C), a = node(C, s, 'פתח תקווה'), b = node(C, s, 'רחובות'); lay(C, s, a, b, 2); const r = s.roads[0], n = r.path[r.path.length >> 1], q = C.reshaped(s, r, n + 3); expect(q.path).toContain(n + 3); C.reshape(s, r, q); expect(s.roads).toHaveLength(1); expect(C.ends(s.roads[0]).sort()).toEqual([a, b].sort()); expect(s.roads[0].k).toBe(2); sound(C, s);
  });
  it('יישוב שנפתח על כביש קיים מתחבר אליו', () => { const S = sims.center, s = rich(S), p = S.PLACES.find(q => q.name === 'לוד'), a = S.id(p.x - 3, p.y), b = S.id(p.x + 3, p.y); S.build(s, S.route(s, a, b), 1); expect(s.roads[0].path).toContain(p.n); const o = S.addPlace(s, 'לוד'); expect(s.roads).toHaveLength(2); expect(S.joined(s, o)).toBe(true); sound(S, s); });
  for (const [id, S] of Object.entries(sims)) it(`${id}: פעולות אקראיות לא שוברות את הרשת, וגם שמירה וטעינה`, () => {
    let x = 7; const rnd = n => (x = x * 48271 % 2147483647) % n;
    const s = rich(S, 9); for (const l of [S.region.first, S.region.second]) for (const n of l.flat()) S.addPlace(s, n); const l = S.all(s);
      for (let i = 0; i < 80; i++) { const o = rnd(10), r = s.roads[rnd(s.roads.length || 1)]; if (o < 6 || !r) lay(S, s, l[rnd(l.length)].n, l[rnd(l.length)].n, 1 + rnd(S.rule.noRail ? 3 : 4)); else if (o === 6) S.remove(s, r); else if (o === 7 && r.k < 3) S.upgrade(s, r, r.k + 1); else if (o === 8) S.addBus(s, r); else { const q = S.reshaped(s, r, r.path[r.path.length >> 1] + 2); if (q) S.reshape(s, r, q); } sound(S, s); }
      S.assign(s); const t = S.unpack(JSON.parse(JSON.stringify(S.pack(s)))); expect(t.roads.length).toBe(s.roads.length); expect(t.edges.size).toBe(s.edges.size);
  });
});

describe('נסיעות', () => {
  it('ישיר ליעד מועדף משלם יותר, וכל תחנה מורידה תשלום ושביעות רצון', () => { const p = { ok: true, t: 5, ideal: 5, fav: true, stops: 0 }; expect(C.payOf(p)).toBeGreaterThan(C.payOf({ ...p, fav: false })); expect(C.payOf(p)).toBeGreaterThan(C.payOf({ ...p, stops: 1 })); expect(C.good({ ...p, stops: 1 })).toBeLessThan(C.good(p)); expect(C.good({ ...p, stops: 2 })).toBeLessThan(C.good({ ...p, stops: 1 })); });
  it('מסילה מקבילה מורידה עומס מהכביש', () => { const s = rich(C), a = node(C, s, 'פתח תקווה'), b = node(C, s, 'רחובות'); lay(C, s, a, b); const run = () => { for (let i = 0; i < 60; i++) { s.time = 8 / 24 * 40; C.assign(s); } return s.roads[0].v; }, before = run(); expect(lay(C, s, a, b, RAIL).path).toBeTruthy(); expect(run()).toBeLessThan(before * .8); expect(s.roads[1].v).toBeGreaterThan(0); });
  it('הנסיעות לתושב גדלות עם הזמן', () => { const s = rich(C); s.time = 400; expect(C.motor(s)).toBeGreaterThan(1.3); });
});

describe('שלב', () => {
  it('הודעת "מבוסס", המשך, הודעת "סיימת", ואז אין יישובים חדשים', () => {
    const s = C.fresh(1); s.plan = []; s.cash = 1e6; const l = () => C.all(s), join = () => { for (const o of l()) if (!C.joined(s, o)) for (const q of l()) if (q !== o && lay(C, s, o.n, q.n).path) break; }; join(); s.hold = 5; s.sat = .9; for (const t of s.towns) t.sat = .9;
    for (let i = 0; i < 9999 && !s.ask; i++) { s.sat = .9; for (const t of s.towns) t.sat = .9; C.step(s, .25); } expect(s.ask.t).toBe('base'); expect(s.stars).toBe(1); C.go(s); expect(s.plan.flatMap(p => p[1])).toHaveLength(C.region.second.flat().length);
    s.plan = []; lay(C, s, node(C, s, 'פתח תקווה'), node(C, s, 'רחובות'), RAIL); s.hold = 5; for (let i = 0; i < 9999 && !s.ask; i++) { for (const t of s.towns) t.sat = .9; C.step(s, .25); } expect(s.ask.t).toBe('done'); expect(s.phase).toBe(2); expect(s.plan).toHaveLength(0); expect(s.stars).toBeGreaterThan(1);
  });
  it('סיכון של 100% פוסל את השלב', () => { const s = C.fresh(1); s.risk = 99.99; s.sat = 0; for (const t of s.towns) t.sat = 0; C.step(s, 1); expect(s.ask.t).toBe('fail'); });
  it('בקפריסין אין רכבת גם אחרי זמן רב', () => { const S = sims.cyprus, s = S.fresh(1); s.time = 400; S.step(s, .25); expect(s.rail).toBe(false); });
  it('כל האירועים והפרויקטים רצים בלי שגיאה', () => { for (const S of Object.values(sims)) { const s = rich(S); for (const o of S.all(s).slice(1)) lay(S, s, S.all(s)[0].n, o.n); for (const e of ['flood', 'snow', 'crash', 'quake', 'strike', 'festival']) S.trouble(s, e); s.phase = 1; s.nextEvent = 1e9; for (const p of S.PLACES) S.addPlace(s, p.name); while (S.choices(s).length) S.promote(s, S.choices(s)[0].id); s.risk = 0; for (let i = 0; i < 4 * 40 * 5; i++) { s.ask = null; s.risk = 0; S.step(s, .25); } for (const p of S.region.projects) if (p.gate) expect(s.open).toContain(p.gate); expect(s.roads.some(r => r.broken)).toBe(false); } });
});

describe('משוב על אירועים ופרויקטים', () => {
  const net = (S, seed = 1) => { const s = rich(S, seed); for (const o of S.all(s).slice(1)) lay(S, s, S.all(s)[0].n, o.n); return s; };
  it('רעידת אדמה: הכביש ההרוס מזוהה בשם ובמקום, והתיקון מסיר אותה', () => {
    const s = net(C); while (s.roads.length < 6) { const l = C.all(s); let ok = false; for (const a of l) for (const b of l) if (!ok && a !== b && lay(C, s, a.n, b.n).path) ok = true; if (!ok) break; }
    s.news = []; expect(C.trouble(s, 'quake')).toBe('quake'); const n = s.news[0], r = s.roads.find(q => q.broken); expect(n.text).toMatch(/ – |ליד /); expect(n.text).not.toContain('צומת'); expect(r.path.some(m => C.X(m) === n.o.x && C.Y(m) === n.o.y)).toBe(true);
    s.cash = 1e6; expect(C.fix(s, r)).toBe(true); C.step(s, .25); expect(s.fx.some(f => f.t === 'quake')).toBe(false);
  });
  it('אירוע שנגמר מדווח מה קרה', () => { const S = sims.cyprus, s = rich(S); for (const n of S.region.first.flat()) S.addPlace(s, n); expect(S.trouble(s, 'festival')).toBe('festival'); s.news = []; s.fx[0].until = s.time + .1; S.step(s, .25); expect(s.news.some(n => n.text?.includes('נגמר') && n.text.includes('שביעות הרצון'))).toBe(true); });
  it('המוביל ההפוך: המענק נספר ומוצג מול ההשקעה', () => {
    const S = sims.north, s = net(S), p = S.region.projects.find(q => q.id === 'carrier'); s.phase = 1; s.cash = 1e6; s.nextEvent = 1e9; S.promote(s, p.id); expect(S.projectInfo(s, p).state).toBe('work');
    for (let i = 0; i < 40 * 4 * 5; i++) { s.ask = null; s.risk = 0; S.step(s, .25); } const i = S.projectInfo(s, p); expect(i.state).toBe('done'); expect(s.proj.carrier.got).toBeGreaterThan(0); expect(s.proj.carrier.got % 8).toBe(0); expect(i.lines.join()).toContain(`${s.proj.carrier.got} מתוך 70`);
  });
  it('פרויקט שאושר בגרסה קודמת, בלי נתונים שמורים, לא נשבר', () => { for (const S of Object.values(sims)) { const s = net(S); for (const p of S.region.projects || []) { s.offers[p.id] = 'yes'; delete s.proj[p.id]; expect(S.projectInfo(s, p).state).toBe('done'); } } });
});

describe('מנגנוני השלבים 6 – 8', () => {
  it('גשר נחל: שיטפון סוגר כל כביש שחוצה נחל, חוץ ממי שיש לו גשר', () => {
    const S = sims.negev, s = rich(S); lay(S, s, node(S, s, 'באר שבע'), node(S, s, 'נאות חובב'), 3); const r = s.roads[0]; expect(r.wet).toBe(true); expect(S.trouble(s, 'flood')).toBe('flood'); expect(S.stopped(s, r)).toBe(true);
    const cash = s.cash; expect(S.addDry(s, r)).toBe(true); expect(s.cash).toBeLessThan(cash); expect(S.stopped(s, r)).toBe(false); expect(S.addDry(s, r)).toBe(false); expect(S.trouble(s, 'flood')).toBe(null);
    expect(S.unpack(JSON.parse(JSON.stringify(S.pack(s)))).roads[0].dry).toBe(true); expect(sims.north.addDry({ cash: 1e6 }, { ...r, dry: false })).toBe(false);
  });
  it('מעבורת: רק בים, מחברת אי, ונעצרת בסערה', () => {
    const S = sims.greece, s = rich(S), a = node(S, s, 'פיראוס'), b = node(S, s, 'ארמופולי'); expect(s.rail).toBe(true); expect(S.planRoad(s, a, b, 1).why).toContain('מעבורת');
    const q = S.planRoad(s, a, b, RAIL); expect(q.path.filter(n => !S.SN[n]).length).toBeLessThan(7); S.build(s, q.path, RAIL); expect(S.joined(s, S.places(s).get(b))).toBe(true); lay(S, s, a, node(S, s, 'אתונה'));
    S.assign(s); expect(S.places(s).get(b).trips.some(t => t.ok && !t.local)).toBe(true); expect(S.trouble(s, 'strike')).toBe(null); expect(S.trouble(s, 'storm')).toBe('storm'); expect(S.stopped(s, s.roads[0])).toBe(true); expect(S.stopped(s, s.roads.at(-1))).toBe(false);
  });
  it('בדלתת הנילוס רכבת מכילה חצי, ואפשר להוסיף עד 6', () => {
    const S = sims.nile, s = rich(S); const q = S.planRoad(s, node(S, s, 'קהיר'), node(S, s, 'בנהא'), RAIL); S.build(s, q.path, RAIL); const r = s.roads[0], one = S.cap(s, r); expect(one).toBe(KIND[RAIL].cap / 2); while (S.addTrains(s, r)); expect(r.trains).toBe(6); expect(S.cap(s, r)).toBe(one * 6); s.railMul = 1.6; expect(S.cap(s, r)).toBeCloseTo(one * 9.6);
  });
});

describe('פרויקטים לאומיים', () => {
  it('נפתחים בהדרגה, עד שלושה בבת אחת, ובלי עצירה או קנס', () => { for (const S of Object.values(sims)) {
    const s = rich(S); expect(S.region.projects.length).toBeGreaterThan(3); expect(S.choices(s)).toEqual([]); s.phase = 1; s.cash = 0; expect(S.choices(s)).toHaveLength(2); const id = S.choices(s)[0].id; expect(S.promote(s, id)).toBe(false); expect(s.risk).toBe(0); expect(S.choices(s)[0].id).toBe(id);
    for (const p of S.PLACES) S.addPlace(s, p.name); s.cash = 1e6; for (let i = 0; i < 9 && S.choices(s).length; i++) { expect(S.choices(s).length).toBeLessThan(4); expect(S.promote(s, S.choices(s)[0].id)).toBe(true); } expect(S.later(s)).toBe(0); expect(Object.keys(s.proj)).toHaveLength(S.region.projects.length); expect(s.ask).toBe(null); } });
  it('שמירה ישנה: הצעה פתוחה וגם פרויקט שנדחה חוזרים לרשימה', () => { const S = sims.north, s = rich(S); s.phase = 1; s.offers = { carrier: 'asked', carmel: 'no' }; s.ask = { t: 'offer', offer: 'carrier' }; delete s.told; const t = S.unpack(JSON.parse(JSON.stringify(S.pack(s)))); expect(t.ask).toBe(null); expect(S.choices(t).map(p => p.id)).toEqual(['carrier', 'carmel']); S.step(t, 40); });
  it('לכל פרויקט כללי יש השפעה', () => { const S = sims.center, s = rich(S), end = id => { for (const p of S.PLACES) S.addPlace(s, p.name); if (!s.roads.length) for (const o of S.all(s).slice(1)) lay(S, s, S.all(s)[0].n, o.n); s.phase = 1; s.offers = Object.fromEntries(S.region.projects.filter(p => p.id !== id).map(p => [p.id, 'yes'])); s.cash = 1e6; s.nextEvent = 1e9; expect(S.promote(s, id)).toBe(true); for (let i = 0; i < 400; i++) { s.ask = null; s.risk = 0; S.step(s, .25); } };
    end('smart'); expect(s.juncMul).toBe(1.3); end('stations'); expect(S.good({ ok: true, t: 1, ideal: 1, stops: 2, ease: s.stopSat })).toBeGreaterThan(S.good({ ok: true, t: 1, ideal: 1, stops: 2 })); const k = S.upkeep(s); end('depot'); expect(S.upkeep(s)).toBeLessThan(k); expect(s.proj.depot.got).toBeGreaterThan(0); end('electric'); expect(s.railMul).toBe(1.4); });
});
