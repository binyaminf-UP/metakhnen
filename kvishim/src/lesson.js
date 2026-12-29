/* שלב 0: לימוד. שלושה יישובים ושני יעדים, כשתי דקות. כל צעד מסתיים בפעולה של השחקן ולא בקריאה.
   text: מה עושים ולמה, במשפט או שניים. enter: מה משתנה במפה. done: מתי ממשיכים. hint: על מה להצביע. fast: האצת השעון */
import { DAY } from './balance.js';

export const LESSON = {
  id: 'learn', learn: true, name: 'לימוד', land: 'ישראל', trait: 'כשתי דקות בעמק יזרעאל: שלושה יישובים ושני יעדים', level: 0,
  box: [32.615, 32.755, 35.1, 35.262], km: .8, pickReserves: 1,
  rivers: [[[32.62, 35.215], [32.645, 35.18], [32.66, 35.14], [32.69, 35.105]]], hills: [[32.735, 35.225, 3, 1.6, 0]],
  towns: [
    { name: 'כפר יהושע', lat: 32.682, lon: 35.153, tier: 1, folk: 'farmers', year: '1927', fact: 'מושב שנקרא על שם יהושע חנקין, שקנה אדמות בעמק' },
    { name: 'נהלל', lat: 32.69, lon: 35.197, tier: 1, folk: 'farmers', year: '1921', fact: 'מושב העובדים הראשון. התוכנית העגולה שלו היא של האדריכל ריכרד קאופמן' },
    { name: 'רמת ישי', lat: 32.706, lon: 35.17, tier: 2, folk: 'families', year: '1925', fact: 'התחילה כיישוב של תעשיית טקסטיל' }],
  spots: [
    { name: 'תעשיות מגדל העמק', lat: 32.668, lon: 35.232, use: 'work', fact: 'אזורי תעשייה, ובהם מפעלי שבבים' },
    { name: 'בית שערים', lat: 32.702, lon: 35.129, use: 'tour', fact: 'מערות קבורה עתיקות, אתר מורשת עולמית מ-2015' }],
  reserves: [{ name: 'יער', lat: 32.64, lon: 35.225, rx: 1.6, ry: 1.2, r: 0, by: '' }],
  start: ['נהלל', 'תעשיות מגדל העמק'], first: [], second: [], events: [], final: [], projects: [],
  rules: { start: 60, base: 10, per: 40, demand: 3, motor: 0, refund: 1, satMin: 0, baseHold: 1e9, noRail: true },
};
const A = 'נהלל', B = 'כפר יהושע', C = 'רמת ישי', WORK = 'תעשיות מגדל העמק', TOUR = 'בית שערים';
const get = (S, s, name) => S.all(s).find(o => o.name === name), on = (S, s, ...l) => l.every(n => { const o = get(S, s, n); return o && S.joined(s, o); });
// הנקודה הקרובה על כביש קיים, במרחק שאפשר לגרור אליו בנוחות
const nearRoad = (S, s, name) => { const o = get(S, s, name); return s.roads.flatMap(r => r.path.slice(1, -1)).map(n => point(S, n)).filter(p => S.D(p, o) > 1.8).sort((p, q) => S.D(p, o) - S.D(q, o))[0] || get(S, s, WORK); };
const roads = (S, s) => [...s.roads].sort((a, b) => S.load(s, b) - S.load(s, a)), junc = (S, s) => [...s.jl].filter(([, j]) => j.t !== 'over' && j.t !== 'inter').sort((a, b) => b[1].l - a[1].l)[0];
// הנקודה על כביש עמוס שהכי קל ללחוץ עליה: רחוקה ממקומות ומצמתים, כדי שהלחיצה לא תתפוס אותם
function easy(S, s) { const far = [...S.all(s), ...[...s.jl.keys()].map(n => point(S, n))], l = []; for (const r of s.roads) if (r.k === 1 && S.load(s, r) > .75) r.path.slice(1).forEach((n, i) => { const p = { x: (S.X(n) + S.X(r.path[i])) / 2, y: (S.Y(n) + S.Y(r.path[i])) / 2 }; l.push([Math.min(...far.map(o => S.D(o, p))), p]); }); return l.sort((a, b) => b[0] - a[0])[0]?.[1]; }
const rush = { from: 7.7, to: 8.3 }; // בצעדי הפקק השעון נשאר בשעת העומס
// מכוונים את מספר הנסיעות לעומס הרצוי, בכל רשת שהשחקן סלל. assign מתכנס בהדרגה, ולכן חוזרים עליו
const settle = (S, s) => { for (let i = 0; i < 24; i++) S.assign(s); };
function crowd(S, s, busy, want) { settle(S, s); for (let i = 0; i < 4; i++) { S.rule.demand *= want / Math.max(.05, busy()); settle(S, s); } }
export const STEPS = [
  { text: 'גרור את האצבע מנהלל אל אזור התעשייה. הכביש מסתדר לבד', hint: (S, s) => ({ from: get(S, s, A), to: get(S, s, WORK) }), done: (S, s) => on(S, s, A, WORK) },
  { text: 'בבוקר נוסעים לעבודה, ואחר הצהריים חוזרים. בסוף כל יום הנסיעות הופכות לכסף', glow: 'money', fast: 2, wait: 2.5, enter: (S, s) => { s.time = Math.floor(s.time / DAY) * DAY + 7 / 24 * DAY; }, done: (S, s, w) => s.days > w.days },
  { text: 'נפתח יישוב: כפר יהושע. חבר אותו לכביש הקיים. לכפר יש חיבור אחד בלבד, ולכן כדאי להתחבר בדרך', enter: (S, s) => S.addPlace(s, B), hint: (S, s) => ({ from: get(S, s, B), to: nearRoad(S, s, B) }), done: (S, s) => on(S, s, A, B, WORK) },
  { text: 'לאן רוצים לנסוע? לחץ על כפר יהושע והחזק. החיצים מראים את היעדים', tap: true, enter: (S, s) => { S.rule.demand = 1; }, hint: (S, s) => ({ at: get(S, s, B) }), done: (S, s, w) => w.held === B },
  { text: 'עכשיו לבד: חבר את רמת ישי ואת בית שערים', enter: (S, s) => { S.rule.demand = 1; S.addPlace(s, C); S.addPlace(s, TOUR); }, late: 14, hint: (S, s) => on(S, s, C) ? { from: get(S, s, TOUR), to: get(S, s, C) } : { from: get(S, s, C), to: nearRoad(S, s, C) }, done: (S, s) => on(S, s, A, B, C, WORK, TOUR) },
  { text: 'התנועה גדלה, והכבישים האדומים פקוקים. פקק מוריד את שביעות הרצון. לחץ על הכביש המסומן ובחר "אזורי"', tap: true, glow: 'sat', rush, enter: (S, s) => crowd(S, s, () => S.load(s, roads(S, s)[0]), 1.3), hint: (S, s) => ({ at: easy(S, s) }), done: (S, s) => s.roads.some(r => r.k > 1) },
  { text: 'גם צומת יכול להיסתם. לחץ על הצומת המסומן ובחר מעגל או רמזור', tap: true, rush, skip: (S, s) => !junc(S, s), enter: (S, s) => crowd(S, s, () => junc(S, s)[1].l, 1.25), hint: (S, s) => ({ at: point(S, junc(S, s)[0]) }), done: (S, s) => [...s.jl.values()].some(j => j.t !== 'plain') || !junc(S, s) },
  { text: 'זורם שוב. הנסיעות מתקצרות, והתושבים מרוצים יותר', glow: 'sat', wait: 5, enter: (S, s) => crowd(S, s, () => Math.max(S.load(s, roads(S, s)[0]), junc(S, s)?.[1].l || 0), .6), done: () => true },
];
const point = (S, n) => ({ x: S.X(n), y: S.Y(n) });
