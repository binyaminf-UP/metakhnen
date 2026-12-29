import { describe, expect, it } from 'vitest';
import { createSim } from '../src/sim.js';
import { LESSON, STEPS } from '../src/lesson.js';

const plan = (S, s, a, b, k = 1) => { const n = q => S.all(s).find(o => o.name === q).n, q = S.planRoad(s, n(a), n(b), k); expect(q.path, `${a} ${b}`).toBeTruthy(); S.build(s, q.path, k); S.assign(s); };
describe('שלב הלימוד', () => {
  it('כל המקומות במקומם', () => { for (const p of createSim(LESSON).PLACES) expect(p.moved).toBeLessThan(1.5); });
  // שתי רשתות שונות, כדי שהשיעור לא יהיה תלוי בסלילה אחת מסוימת
  for (const [name, a, b] of [['כמו בהדגמה', 'כפר יהושע', 'רמת ישי'], ['סלילה אחרת', 'נהלל', 'כפר יהושע']]) it(`אפשר להשלים את כל הצעדים: ${name}`, () => {
    const S = createSim(LESSON), s = S.fresh(5), w = { days: 0, held: '' }, go = i => { const q = STEPS[i]; if (q.skip?.(S, s)) return false; s.cash = 500; w.days = s.days; w.held = ''; q.enter?.(S, s); S.assign(s); return q; };
    let q = go(0); expect(q.done(S, s, w)).toBe(false); plan(S, s, 'נהלל', 'תעשיות מגדל העמק'); expect(q.done(S, s, w)).toBe(true);
    q = go(1); let t = 0; while (!q.done(S, s, w) && t < 60) { S.step(s, .25); t += .25; } expect(t).toBeLessThan(35); expect(s.last.extra).toBeGreaterThan(0);
    q = go(2); expect(q.done(S, s, w)).toBe(false); plan(S, s, 'כפר יהושע', 'תעשיות מגדל העמק'); expect(q.done(S, s, w)).toBe(true);
    q = go(4); plan(S, s, 'רמת ישי', a); plan(S, s, 'בית שערים', b); expect(q.done(S, s, w)).toBe(true);
    s.time = Math.floor(s.time / 40) * 40 + 8 / 24 * 40; q = go(5); expect(q.done(S, s, w)).toBe(false);
const at = q.hint(S, s).at; expect(at).toBeTruthy(); for (const o of S.all(s)) expect(S.D(o, at)).toBeGreaterThan(.8); S.upgrade(s, [...s.roads].sort((x, y) => S.load(s, y) - S.load(s, x))[0], 2); expect(q.done(S, s, w)).toBe(true);
    q = go(6); if (q) { const [n] = [...s.jl].filter(e => e[1].t === 'plain').sort((x, y) => y[1].l - x[1].l)[0]; expect(q.done(S, s, w)).toBe(false); S.setJunc(s, n, 'round'); S.assign(s); expect(q.done(S, s, w)).toBe(true); }
    go(7); for (const r of s.roads) expect(S.load(s, r)).toBeLessThan(.75); expect(s.ask).toBe(null);
  });
});
