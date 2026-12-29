/* בדיקת נתונים: מקומות שזזו הרבה, שמות חסרים, ויישובים שאי אפשר להגיע אליהם */
import { REGIONS } from '../src/regions.js'; import { createSim } from '../src/sim.js';
for (const r of REGIONS) { const S = createSim(r); console.log(r.id, S.W + 'x' + S.H, S.PLACES.length, 'moved>2.5:', S.PLACES.filter(p => p.moved > 2.5).map(p => `${p.name} ${p.moved.toFixed(1)}`).join(', '));
  const names = [...r.start, ...r.first, ...r.second].flat(), have = S.PLACES.map(p => p.name); console.log('  missing', names.filter(n => !have.includes(n)), 'unused', have.filter(n => !names.includes(n)), 'dup', names.filter((n, i) => names.indexOf(n) !== i));
  for (let seed = 1; seed <= 6; seed++) { const s = S.fresh(seed), a = s.towns[0]; const bad = S.PLACES.filter(q => q.n !== a.n && !S.route({ ...s, roads: [], occ: new Map() }, a.n, q.n)).map(q => q.name); if (bad.length) console.log('  seed', seed, 'unreachable', bad.join(', ')); } }
