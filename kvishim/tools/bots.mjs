/* שחקנים אוטומטיים לבדיקת קושי. עצלן: מחבר ומשדרג את העמוס. מתכנן: גם צמתים, מסילות, אוטובוסים, קיצורי דרך ותיקונים. */
import { REGIONS } from '../src/regions.js'; import { createSim } from '../src/sim.js'; import { KIND, TRAINS, JUNC } from '../src/balance.js';
export function play(S, seed, smart, days = 34) {
  const s = S.fresh(seed), log = { base: 0, done: 0, fail: 0, cash: [], sat: [], low: 1 }; let next = 0;
  const spare = () => s.cash - (smart ? 8 : 0), tryRoad = (a, b, k) => { const q = S.planRoad(s, a.n, b.n, k); if (!q.path) return false; const c = S.quote(s, q.path, k); return c <= spare() && S.build(s, q.path, k); };
  const act = () => {
    for (let i = 0; i < 3; i++) {
      const out = S.all(s).filter(o => !S.joined(s, o)), inn = S.all(s).filter(o => S.joined(s, o)); let did = false;
      for (const o of out.sort((a, b) => (b.pop || 5) - (a.pop || 5))) { const c = (inn.length ? inn : S.all(s).filter(q => q !== o)).sort((a, b) => S.D(a, o) - S.D(b, o)); for (const q of c.slice(0, 3)) if (tryRoad(o, q, o.pop > 40 && s.cash > 90 ? 2 : 1)) { did = true; break; } if (!did && S.rule.ferry && !c.slice(0, 3).some(q => S.planRoad(s, o.n, q.n, 1).path)) for (const q of c.slice(0, 8)) if (tryRoad(o, q, 4)) { did = true; break; } if (did) break; }
      if (!did) break;
    }
    for (const r of s.roads) if (r.broken) S.fix(s, r);
    if (smart) { const p = S.choices(s).find(q => q.cost <= s.cash - 5 && (q.stopSat || q.grant || q.boost || q.bus || q.gate || q.tunnelCost || q.keepMul && S.upkeep(s) > 25 || q.juncMul && [...s.jl.values()].some(j => j.pk > 1) || (q.railMul || q.railCost) && s.rail)); if (p) S.promote(s, p.id); }
    if (smart === true && S.rule.floodAll) for (const r of [...s.roads].sort((a, b) => b.pk - a.pk)) if (r.wet && !r.dry && S.dryCost(r) < spare() - 15) { S.addDry(s, r); break; }
    const hot = s.roads.filter(r => S.busy(s, r) > .85).sort((a, b) => S.busy(s, b) - S.busy(s, a));
    for (const r of hot.slice(0, 3)) { if (r.k === 4) { if (smart && r.trains < S.trainsMax && S.trainCost(r) < spare()) S.addTrains(s, r); continue; } if (r.k < 3 && S.upCost(s, r, r.k + 1) < spare()) { S.upgrade(s, r, r.k + 1); break; } if (smart && r.k > 1 && !r.bus && S.busCost(s, r) < spare()) { S.addBus(s, r); break; } }
    if (smart === 'רק מהירים') for (const r of s.roads) if (r.k < 3 && S.upCost(s, r, 3) < s.cash - 30) { S.upgrade(s, r, 3); break; }
    const want = S.region.final.find(q => q.k === 'rail'), full = S.region.final.find(q => q.k === 'trains');
    if (smart === true && full && s.phase === 1) { const l = s.roads.filter(r => r.k === 4 && r.trains < 3).sort((a, b) => b.pk - a.pk)[0]; if (l && s.roads.filter(r => r.k === 4 && r.trains > 2).length < full.n && S.trainCost(l) < spare()) S.addTrains(s, l); }
    if (smart === true && want && s.phase === 1 && s.rail && s.roads.filter(r => r.k === 4).length < want.n && s.sat > .5) { // חוסך למסילה
      const l = s.towns.filter(t => t.pop > 24).flatMap(a => S.all(s).filter(b => b !== a && S.D(a, b) > 5 && S.D(a, b) < 14).map(b => [((b.pop || 20) + a.pop) / S.D(a, b), a, b])).sort((p, q) => q[0] - p[0]);
      for (const [, a, b] of l.slice(0, 6)) if (tryRoad(a, b, 4)) break; if (Math.floor(S.day(s)) % 3) return;
    }
    if (smart === true) {
      for (const [n, j] of s.jl) if (j.pk > .9 && s.jx.has(n)) { const o = S.juncOptions(s.jx.get(n)), t = ['round', 'light', 'inter'].find(q => o.includes(q) && JUNC[q].cap > JUNC[j.t].cap); if (t && JUNC[t].cost < spare()) { S.setJunc(s, n, t); break; } }
      const od = []; for (const t of s.towns) for (const p of t.trips) if (!p.local) { const g = s.targets[p.i]; od.push([p.q * (1 - S.good(p)) * (p.fav ? 1.5 : 1), t, S.places(s).get(g.n)]); } od.sort((a, b) => b[0] - a[0]);
      for (const [w, a, b] of od.slice(0, 4)) { if (w < 2) break; if (s.rail && !s.roads.some(r => r.k === 4 && S.busy(s, r) < .2 && r.v < 3) && a.pop > 24 && tryRoad(a, b, 4)) break; if (S.links(s, a.n) < S.limit(a) && S.links(s, b.n) < S.limit(b) && tryRoad(a, b, 2)) break; }
      if (s.phase > 0 && S.region.final[0].k === 'bus' && s.roads.filter(r => r.bus).length < 5) { const r = s.roads.filter(r => r.k < 3 && !r.bus).sort((a, b) => b.pk - a.pk)[0]; if (r && r.k === 2) S.addBus(s, r); else if (r && S.upCost(s, r, 2) < spare()) S.upgrade(s, r, 2); }
    }
  };
  while (S.day(s) < days) {
    if (s.ask) { const t = s.ask.t; if (t === 'fail') { log.fail = S.day(s); break; } log[t] = S.day(s); if (t === 'done') { s.ask = null; break; } S.go(s); }
    S.step(s, .25); if (s.time >= next) { next = s.time + 10; act(); } if (Math.abs(S.day(s) % 3) < .007) { log.cash.push(Math.round(s.cash)); log.sat.push(Math.round(s.sat * 100)); }
  }
  log.s = s; return log;
}
if (process.argv[1].endsWith('bots.mjs')) { const ids = process.argv[2] ? process.argv[2].split(',') : REGIONS.map(r => r.id), seeds = +(process.argv[3] || 4);
  for (const r of REGIONS.filter(q => ids.includes(q.id))) { const S = createSim(r); for (const smart of process.argv[4] ? [true] : [false, 'רק מהירים', true]) { const t0 = Date.now(), l = []; for (let i = 1; i <= seeds; i++) l.push(play(S, i * 77, smart)); const f = q => q ? q.toFixed(0) : '-'; console.log(`${r.id} ${smart === true ? 'מתכנן' : smart || 'עצלן'} base ${l.map(q => f(q.base))} | done ${l.map(q => f(q.done))} | fail ${l.map(q => f(q.fail))} | ${Date.now() - t0}ms\n   sat ${l[0].sat} cash ${l[0].cash} risk ${l[0].s.risk.toFixed(0)} pop ${l[0].s.towns.reduce((a, t) => a + t.pop, 0).toFixed(0)}`); console.log('   ', S.goals(l[0].s).map(g => g.t + ' ' + g.v + '/' + g.max).join(' ; ')); } } }
