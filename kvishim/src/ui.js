/* ממשק, מגע וציור. הכללים עצמם נמצאים ב-sim.js */
import { REGIONS } from './regions.js';
import { FOLK, EVENTS } from './content.js';
import { DAY, KIND, RAIL, JUNC, GROUND, BUS, TRAINS, TYPES } from './balance.js';
import { createSim } from './sim.js';
import { LESSON, STEPS } from './lesson.js';

const $ = i => document.getElementById(i), cv = $('c'), esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]), num = n => `\u2066${n}\u2069`, signed = n => num((n > 0 ? '+' : '') + n);
let g = cv.getContext('2d'), boom = null, chips = '', railIcon = ''; const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
/* צבעים לפי מקרא תשריט: מגורים כתום, מסחר אפור, תעסוקה סגול, מבני ציבור חום, שטח פתוח ירוק */
const COL = { work: '#7d3cb5', study: '#7a4a21', shop: '#8d9299', fun: '#3c9a47', health: '#b07a4a', tour: '#12a3b4', air: '#2b4c8f' }, HOME = '#f28c1e', INK = '#2b3340';
const NAME = { work: 'תעסוקה', study: 'לימודים', shop: 'מסחר', fun: 'בילוי', health: 'בריאות', tour: 'תיירות', air: 'שדה תעופה' }, LEVEL = ['', 'כפר', 'עיירה', 'עיר'], ROAD = ['', 'כביש מקומי', 'כביש אזורי', 'כביש מהיר', 'מסילה'], boats = () => S.rule.ferry, kind = k => k === RAIL && boats() ? 'קו מעבורת' : ROAD[k];
const JN = { plain: 'צומת', round: 'מעגל', light: 'רמזור', over: 'גשר מעל', inter: 'מחלף' };
const JI = { plain: '<path d="M14 4v20M4 14h20"/>', round: '<circle cx="14" cy="14" r="5.5"/><path d="M14 3v5.5M14 19.5V25M3 14h5.5M19.5 14H25"/>', light: '<rect x="9" y="3" width="10" height="22" rx="4"/><path d="M14 8v.1M14 14v.1M14 20v.1" stroke-width="4"/>', over: '<path d="M14 3v7M14 18v7M3 11h22M3 17h22"/>', inter: '<path d="M14 3v22M3 14h22"/><circle cx="8.5" cy="8.5" r="4"/><circle cx="19.5" cy="19.5" r="4"/>', up2: '<path d="M10 25V9M18 25V9M9 7l5-4 5 4"/>', up3: '<path d="M7 25V10M14 25V8M21 25V10M9 6l5-4 5 4"/>', bus: '<rect x="4" y="7" width="20" height="13" rx="3"/><path d="M4 14h20M9 20v3M19 20v3"/>', train: '<rect x="7" y="3" width="14" height="17" rx="4"/><path d="M7 12h14M9 25l3-5M19 25l-3-5"/>',ferry: '<path d="M4 17h20l-3 6H7zM8 17v-6h12v6M14 11V5M3 26c2-1.500 4-1.500 6 0s4 1.500 6 0 4-1.500 6 0"/>', dry: '<path d="M3 12h22M6 12c2 7 14 7 16 0M8 12v9M20 12v9M3 24c2-1.500 4-1.500 6 0s4 1.500 6 0 4-1.500 6 0"/>', fix: '<path d="M5 23l9-9M17 4a6 6 0 00-4 9l2 2a6 6 0 009-4l-4 1-3-3z"/>', del: '<path d="M6 8h16M11 8V5h6v3M8 8l1 16h10l1-16"/>' };
const svg = p => `<svg viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
const PI = { pause: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>', one: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5l11 7-11 7z"/></svg>', two: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M3 5l9 7-9 7zM12 5l9 7-9 7z"/></svg>' };

let S, s, W, H, N, X, Y, key, undo = [], tool = 0, speed = 1, paused = true, cars = [], hold = null, mark = null, draft = null, sayT = 0, connected = false, spawnAcc = 0, paidDays = 0, gain = null, fresh = [], cam = { x: 20, y: 45, u: 24 }, goal = null, newProj = false, stepAt = -1, OX = 0, OY = 0, CW = 1, CH = 1, M = 1, R = 1, arrows = [], sheetOn = false;
const say = (t, ms = 4500) => { $('say').textContent = t; if (t) $('info').innerHTML = ''; sayT = performance.now() + ms; };

/* ----- התקדמות ושמירה: כל שלב נשמר לבד ----- */
const KEY = 'road-lab-4', read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* אין אחסון */ } };
const prog = { stars: {}, all: false, cur: LESSON.id, tips: {}, ...read(KEY) }, learning = () => !!S.region.learn;
const at = () => REGIONS.findIndex(r => r.id === S.region.id), nextStage = () => REGIONS[at() + 1], unlocked = i => i === 0 || prog.all || prog.stars[REGIONS[i].id] > 0 || (prog.stars[REGIONS[i - 1].id] || 0) > 0;
function save() { if (!s) return; if (s.stars > (prog.stars[S.region.id] || 0)) prog.stars[S.region.id] = s.stars; prog.cur = S.region.id; write(KEY, prog); if (connected && !learning()) write(`${KEY}:${S.region.id}`, S.pack(s)); }
function open(id, anew) {
  if (s && !anew) save(); const region = id === LESSON.id ? LESSON : REGIONS.find(r => r.id === id) || REGIONS[0]; S = createSim(region); ({ W, H, N, X, Y, key } = S);
  stepAt = -1; $('teach').textContent = ''; const d = anew || region.learn ? null : S.unpack(read(`${KEY}:${region.id}`)); s = d || S.fresh(Math.floor(Math.random() * 1e9)); connected = s.roads.length > 0; undo = []; cars = []; fresh = []; newProj = false; hold = mark = draft = goal = gain = down = null; tool = connected ? 0 : 1; paidDays = s.days; paused = true; free(); boom = null;
  hide(); $('info').innerHTML = ''; say(''); close(); fit(); if (anew) try { localStorage.removeItem(`${KEY}:${region.id}`); } catch { /* אין אחסון */ } prog.cur = region.id; write(KEY, prog); ui();
  if (s.ask) asked(); else if (connected) say('המשחק נשמר. לחץ על המשולש כדי להמשיך', 5000); else intro();
}
function fit() { const l = learning() ? S.PLACES : S.all(s), xs = l.map(t => t.x), ys = l.map(t => t.y), a = Math.min(...xs), b = Math.max(...xs), c = Math.min(...ys), d = Math.max(...ys); cam = { x: (a + b) / 2, y: (c + d) / 2, u: Math.max(minU(), Math.min(26, CW / (b - a + 5), CH / (d - c + 6))) }; clampCam(); }

/* ----- חלונות ----- */
function sheet(title, html, buttons) {
  $('card').innerHTML = `<h2>${esc(title)}</h2>${html}<div class="btns"></div>`; const box = $('card').querySelector('.btns');
  buttons.filter(Boolean).forEach(([t, f, alt]) => { const b = document.createElement('button'); b.className = 'btn' + (alt ? ' alt' : ''); b.textContent = t; b.onclick = f; box.append(b); }); $('sheet').className = 'sheet on'; sheetOn = true; free(); box.querySelector('button')?.focus({ preventScroll: true });
}
// אצבע שהדפדפן לא דיווח על הרמתה הייתה משאירה את המפה במצב צביטה, ואז אי אפשר לסלול
function free() { pts.clear(); pinch = draft = down = hold = todo = null; }
function close() { $('sheet').className = 'sheet'; sheetOn = false; }
const run = () => { close(); if (connected) paused = false; ui(); };
const toNext = () => { const n = nextStage(); if (n) open(n.id); };
const nextBtn = (alt = true) => nextStage() ? [`לשלב הבא: ${nextStage().name}`, toNext, alt] : null;
const goalsHtml = () => `<ul class="goals">${S.goals(s).map(q => `<li class="${!q.wait && q.v >= q.max ? 'ok' : ''}"><span>${esc(q.t)}</span><b>${q.wait ? num(q.max) : num(q.v + '/' + q.max)}</b></li>`).join('')}</ul>`;
function rulesHtml() {
  const r = S.rule, l = []; if (r.noRail) l.push('אין רכבות. נתיב אוטובוסים מגדיל את קיבולת הכביש ב-50%.'); if (r.ferry) l.push('בין האיים עוברים רק במעבורת, שיוצאת ממקום שליד הים. סערה עוצרת את כל המעבורות.'); if (r.floodAll) l.push('שיטפון סוגר כל כביש שחוצה נחל. לחיצה על הכביש מאפשרת לבנות בו גשר נחל.'); if (r.railCap < 1) l.push(`הרכבות צפופות: כל רכבת מכילה ${Math.round(r.railCap * 100)}% מהרגיל. אפשר להוסיף עד ${S.trainsMax} רכבות לקו.`); if (S.GATES.length) l.push('אפשר לעבור בין המדינות רק במעבר גבול פתוח, והוא נסתם.'); if (S.region.borderNote) l.push(`${S.region.borderName}: ${S.region.borderNote}.`); if (r.tunnels) l.push(`רכס הרים חוסם. מנהרה עולה פי ${GROUND.tunnel} ממשבצת רגילה.`); if (r.reserveAnger) l.push('כביש או מסילה שצמודים לשמורה מעלים בכל יום את סיכון הפסילה.');
  l.push(`שביעות רצון מתחת ל-${Math.round(r.satMin * 100)}% או קופה במינוס מעלות את סיכון הפסילה.`); if (r.deadline) l.push(`יש לסיים את השלב עד יום ${r.deadline}. אחר כך הסיכון עולה.`); l.push(`מחיקה מחזירה ${Math.round(r.refund * 100)}%.` + (r.undo < 40 ? ` ביטול: ${r.undo === 1 ? 'רק הפעולה האחרונה' : 'עד ' + r.undo + ' פעולות'}, ומיד אחריה.` : '')); return `<p>${l.map(esc).join('<br>')}</p>`;
}
function intro() { const r = S.region; if (r.learn) { sheet('שלב 0: לימוד', '<p>כשתי דקות בעמק יזרעאל. נסלול יחד את הכבישים הראשונים, ואז נעבור לשלב 1.</p><p>בלי לחץ: כאן אי אפשר להיפסל, ואפשר לדלג בכל רגע.</p>', [['להתחיל', () => { close(); enter(0); }], ['לדלג', leave, true]]); return; } sheet(`שלב ${at() + 1}: ${r.name}`, `<p>${esc(r.trait)}.</p>${goalsHtml()}${rulesHtml()}`, [['להתחיל', () => { close(); say('גרור מיישוב אל יעד. הכביש מסתדר לבד', 1e9); }]]); }
const lines = l => l.map(t => `<p class="fact">${esc(t)}.</p>`).join('');
const projectsHtml = () => { const l = (S.region.projects || []).filter(p => s.offers[p.id] === 'yes'); return l.length ? `<h3>פרויקטים שקידמת</h3>${l.map(p => { const i = S.projectInfo(s, p); return `<p class="fact"><b>${esc(p.name)}</b>, ${i.state === 'work' ? `בעבודות, עוד ${i.left} שעות` : 'פעיל'}</p>${lines(i.lines)}`; }).join('')}` : ''; };
/* פרויקטים לאומיים: כפתור קבוע בצד המפה. בלי מועד אחרון ובלי קנס */
function projectsSheet() {
  newProj = false; const l = S.choices(s), more = S.later(s);
  sheet('פרויקטים לאומיים', `<p>בקופה: ${Math.floor(s.cash)}. אפשר לקדם עכשיו או לחזור לכאן בכל זמן.</p>${l.map(p => `<div class="proj"><b>${esc(p.name)}</b><p>${esc(p.text)}</p>${lines(S.projectInfo(s, p).lines)}<button class="btn" data-p="${p.id}" ${p.cost > s.cash ? 'disabled' : ''}>${p.cost > s.cash ? `מחיר ${p.cost}, חסרים ${Math.ceil(p.cost - s.cash)}` : `לקדם: ${p.cost}`}</button></div>`).join('') || '<p>אין כרגע פרויקט חדש לקדם.</p>'}${more ? `<p>${more === 1 ? 'עוד פרויקט אחד ייפתח' : `עוד ${more} פרויקטים ייפתחו`} ${s.plan.length ? 'כשייפתחו עוד יישובים' : 'אחרי שתקדם את אלה'}.</p>` : ''}${projectsHtml()}`, [['לחזור למשחק', () => { close(); ui(); }, true]]);
  $('card').querySelectorAll('[data-p]').forEach(b => b.onclick = () => { const p = l.find(q => q.id === b.dataset.p); if (!S.promote(s, p.id)) return; undo = []; save(); run(); const i = S.projectInfo(s, p); if (i.o) fly(i.o); say(`העבודות התחילו: ${p.name}. ייפתח בעוד ${i.left} שעות${i.o ? ', והאזור מסומן בכתום' : ''}`, 7000); });
}
function built(id) { const p = S.region.projects.find(q => q.id === id), i = S.projectInfo(s, p); paused = true; say(''); ui(); sheet(`נפתח: ${p.name}`, `<p>${esc(p.done)}.</p>${lines(i.lines)}<p class="fact">הנתונים האלה נשארים במסך הפרויקטים, בכפתור עם החץ למעלה.</p>`, [['להמשיך', run], i.o ? ['להראות על המפה', () => { run(); fly(i.o); }, true] : null]); }
function goalsSheet() { sheet('יעדי השלב', `${goalsHtml()}<div>סיכון פסילה: ${num(Math.round(s.risk) + '%')}</div><div class="risk"><i style="width:${s.risk}%"></i></div>${rulesHtml()}`, [['לחזור למשחק', close], s.stars ? nextBtn() : null]); }
function stagesSheet() {
  sheet('השלבים', `<ul class="stages"><li><button data-id="${LESSON.id}" aria-current="${learning()}"><b>0. ${LESSON.name}</b> ${prog.stars[LESSON.id] ? '✓' : ''}<small>${LESSON.trait}</small></button></li>${REGIONS.map((r, i) => `<li><button data-id="${r.id}" ${unlocked(i) ? '' : 'disabled'} aria-current="${r.id === S.region.id}"><b>${i + 1}. ${esc(r.name)}</b> ${'★'.repeat(prog.stars[r.id] || 0)}<small>${esc(r.trait)}</small></button></li>`).join('')}</ul><label class="row"><input type="checkbox" id="allopen" ${prog.all ? 'checked' : ''}>מצב ניסוי: כל השלבים פתוחים</label>`, [['לחזור למשחק', close], ['להתחיל את השלב מחדש', () => sheet('להתחיל מחדש?', '<p>המפה הנוכחית של השלב תימחק.</p>', [['להתחיל מחדש', () => open(S.region.id, true)], ['לא', stagesSheet, true]]), true]]);
  $('allopen').onchange = e => { prog.all = e.target.checked; write(KEY, prog); stagesSheet(); }; $('card').querySelectorAll('[data-id]').forEach(b => b.onclick = () => b.dataset.id === S.region.id ? close() : open(b.dataset.id));
}
function asked() { // המשחק עצר ומחכה לתשובה
  save(); paused = true; ui(); const t = s.ask.t, sum = `<p>${s.towns.length} יישובים, ${num(Math.round(s.towns.reduce((a, q) => a + q.pop, 0) * 10).toLocaleString('en'))} תושבים, ${num(Math.round(s.sat * 100) + '%')} שביעות רצון.</p>`, go = () => { S.go(s); save(); run(); };
  if (t === 'base') sheet('האזור שלך מבוסס כרגע', `${sum}<p>האם תרצה להמשיך לפיתוח נוסף שלו? ייפתחו עוד ${S.region.second.flat().length} יישובים ויעדים, תקבל מענק של ${S.rule.bonus}, ותוכל לקדם פרויקטים לאומיים.</p>`, [['להמשיך לפתח', go], nextBtn()]);
  else if (t === 'done') sheet('סיימת את השלב', `${sum}<p>לא יוקמו בו עוד יישובים. האם תרצה לעבור לשלב הבא או להמשיך? אם תמשיך, האירועים יהיו תכופים יותר, ותמיד תוכל לעבור לשלב הבא מהכפתור למעלה.</p>`, [nextBtn(false), ['להמשיך כאן', () => { s.ask = null; save(); run(); }, !!nextStage()]]);
  else sheet('השלב נפסל', `${sum}<p>${s.cash < 0 ? 'הקופה הייתה במינוס.' : S.late(s) ? 'הזמן לסיום השלב עבר.' : s.sat < S.rule.satMin ? 'שביעות הרצון הייתה נמוכה מדי, לאורך זמן מדי.' : 'סיכון הפסילה הגיע ל-100%.'}</p>`, [['לנסות שוב', () => open(S.region.id, true)], s.stars || prog.all ? nextBtn() : null]);
}
$('proj').onclick = projectsSheet; $('menu').onclick = () => { stagesSheet(); }; $('goal').onclick = () => { if (!learning()) goalsSheet(); }; $('next').onclick = () => { if (learning()) leave(); else if (nextStage()) sheet(`לעבור ל${nextStage().name}?`, '<p>השלב הזה נשמר, ואפשר לחזור אליו ממסך השלבים.</p>', [['לעבור', toNext], ['להישאר', close, true]]); };
function ui() { $('pause').innerHTML = PI.pause; $('pause').setAttribute('aria-pressed', paused); $('speed').innerHTML = speed > 1 ? PI.two : PI.one; $('speed').setAttribute('aria-pressed', !paused); document.querySelectorAll('[data-t]').forEach(b => b.setAttribute('aria-pressed', +b.dataset.t === tool)); $('undo').disabled = !undo.length; $('railtool').hidden = !s.rail; if ($('railtool').dataset.boat !== String(!!boats())) { $('railtool').dataset.boat = !!boats(); railIcon ||= $('railtool').innerHTML; $('railtool').innerHTML = boats() ? svg(JI.ferry) : railIcon; $('railtool').setAttribute('aria-label', kind(RAIL)); } document.querySelectorAll('[data-t="2"],[data-t="3"]').forEach(b => b.hidden = learning()); $('next').textContent = learning() ? 'לדלג' : 'לשלב הבא'; $('next').hidden = !learning() && !(nextStage() && (s.stars || prog.stars[S.region.id])); strip(); }
function strip() { if (learning()) { const i = Math.max(0, Math.min(STEPS.length - 1, stepAt)); $('goal').innerHTML = `<span>שלב לימוד</span><b>${num(i + 1 + '/' + STEPS.length)}</b><div class="risk learn"><i style="width:${(i + 1) / STEPS.length * 100}%"></i></div>`; return; } const l = S.goals(s), q = l.find(a => !a.wait && a.v < a.max) || l.find(a => a.wait) || l[0], done = s.phase === 2; $('goal').innerHTML = `<span>${done ? 'השלב הושלם' : esc(q.t.replace(' שביעות רצון', ' רצון'))}</span><b>${done ? '' : q.wait ? num(q.max) : num(q.v + '/' + q.max)}</b><div class="risk"><i style="width:${s.risk}%"></i></div>`; }
$('pause').onclick = () => { paused = true; ui(); }; $('speed').onclick = () => { if (connected) say(''); if (paused) paused = false; else speed = speed > 1 ? 1 : 2.5; ui(); };
document.querySelectorAll('[data-t]').forEach(b => { b.onpointerdown = () => choose(b); b.onclick = e => { if (!e.detail) choose(b); }; });
function choose(b) { const t = +b.dataset.t; tool = tool === t && connected ? 0 : t; hide(); mark = null; $('info').innerHTML = ''; say(tool === 9 ? 'לחץ על מקטע כדי למחוק רק אותו' : tool === RAIL ? `${kind(RAIL)}: ${+S.railPrice(s).toFixed(1)} למשבצת. גרור בין שני מקומות${boats() ? ' שליד הים' : ''}` : tool ? `${ROAD[tool]}: ${KIND[tool].cost} למשבצת` + (tool === 3 ? '. חיבור אליו דורש מחלף' : '') : '', 3500); ui(); }
/* כל פעולה זוכרת את המצב שלפניה, כדי שאפשר יהיה לבטל אותה */
const snap = () => ({ roads: s.roads.map(r => ({ ...r, path: [...r.path] })), junc: structuredClone(s.junc), thru: structuredClone(s.thru), rid: s.rid, cash: s.cash, time: s.time });
function act(fn) { const u = snap(); if (fn() === false) { say('חסר תקציב', 2500); return false; } u.delta = u.cash - s.cash; undo.push(u); while (undo.length > S.rule.undo) undo.shift(); after(); return true; }
const fly = o => { goal = { x: o.x, y: o.y, u: Math.max(20, Math.min(26, cam.u)) }; };
function after() { cars = cars.filter(c => c.path.every((n, i) => !i || s.edges.has(key(c.path[i - 1], n)))); S.assign(s); save(); ui(); }
$('undo').onclick = () => { const u = undo.pop(); if (!u) return; s.roads = u.roads; s.junc = u.junc; s.thru = u.thru; s.rid = u.rid; s.cash += u.delta; S.index(s); cars = []; hide(); after(); };
$('money').onclick = () => {
  const i = S.income(s), rows = [['קבוע לכל יום', S.rule.base], ...(s.grant ? [['מענק מפרויקטים לאומיים', signed(s.grant)]] : []), [`${num(Math.round(i.trips * 10))} נסיעות טובות היום`, signed(i.extra)], ['תחזוקת כבישים ומסילות', signed(-i.keep)], ['ייכנס בסוף היום', signed(i.sum)], ['כביש מקומי / אזורי / מהיר, למשבצת', `${KIND[1].cost} / ${KIND[2].cost} / ${KIND[3].cost}`], ...(S.rule.noRail ? [] : [[`${kind(RAIL)}, למשבצת`, +S.railPrice(s).toFixed(1)]]), ['בהר', `פי ${GROUND.hill}`], ['ליד שמורה', `פי ${S.rule.nearReserve}`], ...(S.rule.tunnels ? [['מנהרה', `פי ${GROUND.tunnel * s.tunnelCost}`]] : []), ['גשר מעל נחל', `כמו ${GROUND.bridge} משבצות`], ['מעגל / רמזור', `${JUNC.round.cost} / ${JUNC.light.cost}`], ['גשר מעל כביש / מחלף', `${JUNC.over.cost} / ${JUNC.inter.cost}`], ['מחיקה מחזירה', num(Math.round(S.rule.refund * 100) + '%')]];
  sheet('תקציב', `<p>נסיעה ליעד מועדף ובלי תחנות בדרך משלמת יותר. כל תחנה בדרך מורידה מהתשלום ומשביעות הרצון.</p><dl>${rows.map(r => `<dt>${r[0]}</dt><dd>${r[1]}</dd>`).join('')}</dl>`, [['סגור', close]]);
};

/* ----- תפריט של מקטע או צומת ----- */
const hide = () => { $('pop').className = ''; mark = null; };
function popup(x, y, items) {
  const p = $('pop'); p.innerHTML = ''; for (const it of items) { const b = document.createElement('button'); b.innerHTML = svg(JI[it.i]) + `<span>${it.l}</span><b>${it.c}</b>`; b.disabled = !!it.off; if (it.on) b.setAttribute('aria-pressed', 'true'); b.onclick = () => { hide(); it.f(); }; p.append(b); }
  p.className = 'on'; const w = p.offsetWidth, h = p.offsetHeight; p.style.left = Math.max(6, Math.min(CW - w - 6, x - w / 2)) + 'px'; p.style.top = (y - h - 26 > 0 ? y - h - 26 : Math.min(CH - h - 6, y + 26)) + 'px';
}
function openJunction(n, p) { const j = s.jl.get(n), cur = j.t, was = JUNC[cur].cost; popup(p.sx, p.sy, S.juncOptions(s.jx.get(n)).map(t => { const c = Math.max(0, JUNC[t].cost - was); return { i: t, l: JN[t], c: t === cur ? '✓' : c || 'חינם', on: t === cur, off: t !== cur && c > s.cash, f: () => { if (t !== cur) act(() => S.setJunc(s, n, t)); } }; })); say(j.fast ? 'על כביש מהיר אפשר רק גשר או מחלף' : j.pk > 1 ? 'הצומת הזה נסתם בשעות העומס' : j.pk > .6 ? 'הצומת מתחיל להתמלא' : 'הצומת זורם', 4000); }
const endName = n => S.places(s).get(n)?.name || 'צומת';
function openRoad(r, p) {
  const l = S.busy(s, r), it = [], cur = () => s.roads.find(q => q.id === r.id); if (r.broken) { const c = S.fixCost(s, r); it.push({ i: 'fix', l: 'תיקון', c, off: c > s.cash, f: () => { if (act(() => S.fix(s, cur()))) say('הכביש תוקן ונפתח לתנועה', 4000); } }); }
  if (r.k === RAIL) { if (r.trains < S.trainsMax) { const c = S.trainCost(r); it.push({ i: boats() ? 'ferry' : 'train', l: boats() ? 'עוד מעבורות' : 'עוד רכבות', c, off: c > s.cash, f: () => act(() => S.addTrains(s, cur())) }); } }
  else { for (let k = r.k + 1; k <= 3; k++) { const c = S.upCost(s, r, k); it.push({ i: 'up' + k, l: ROAD[k].slice(5), c, off: c > s.cash, f: () => act(() => S.upgrade(s, cur(), k)) }); } if (r.k > 1 && !r.bus) { const c = S.busCost(s, r); it.push({ i: 'bus', l: 'נתיב אוטובוס', c, off: c > s.cash, f: () => act(() => S.addBus(s, cur())) }); } if (S.rule.floodAll && r.wet && !r.dry) { const c = S.dryCost(r); it.push({ i: 'dry', l: 'גשר נחל', c, off: c > s.cash, f: () => { if (act(() => S.addDry(s, cur()))) say('נבנה גשר נחל. שיטפון לא יסגור את הכביש הזה', 4000); } }); } }
  it.push({ i: 'del', l: 'מחיקה', c: signed(S.refund(r)), f: () => act(() => S.remove(s, cur())) }); popup(p.sx, p.sy, it); mark = r;
  say(`${kind(r.k)}${r.bus ? ' עם נתיב אוטובוסים' : ''}${r.dry && r.wet ? ' עם גשר נחל' : ''}, ${endName(r.path[0])} – ${endName(r.path.at(-1))}: ` + (r.broken ? 'הרוס, אי אפשר לנסוע בו. לחץ על "תיקון"' : S.stopped(s, r) ? 'חסום זמנית' : l < .05 ? 'כמעט ריק' : l < .7 ? 'זורם' : l < 1 ? 'כמעט מלא בשעות העומס' : r.k === RAIL ? (boats() ? 'צפוף, צריך עוד מעבורות' : 'צפוף, צריך עוד רכבות') : 'פקוק בשעות העומס'), 5000);
}

/* ----- מגע ----- */
const minU = () => Math.min(CW / (W + 1), CH / (H + 1)); let sized = false;
const size = () => { const r = cv.getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2); CW = r.width || 1; CH = r.height || 1; cv.width = CW * d; cv.height = CH * d; if (s && !sized) fit(); sized = !!s && CW > 1; }; new ResizeObserver(size).observe(cv);
const clampCam = () => { cam.u = Math.max(minU(), Math.min(48, cam.u)); const mx = Math.min(W / 2, CW / cam.u / 2 - 1), my = Math.min(H / 2, CH / cam.u / 2 - 1); cam.x = Math.max(mx - 1, Math.min(W - mx, cam.x)); cam.y = Math.max(my - 1, Math.min(H - my, cam.y)); };
function view() { OX = CW / 2 - cam.x * cam.u; OY = CH / 2 - cam.y * cam.u; }
const pos = e => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left - OX) / cam.u, y: (e.clientY - r.top - OY) / cam.u, sx: e.clientX - r.left, sy: e.clientY - r.top }; };
const px = (n, m = .9) => Math.max(m, n / cam.u);
const nearPlace = p => { let b = null, bd = 1e9; for (const o of S.all(s)) { const d = S.D(o, p); if (d < px(25) && d < bd) { bd = d; b = o; } } return b; };
function nearIn(list, p, r) { let b = -1, bd = r; for (const n of list) { const d = Math.hypot(X(n) - p.x, Y(n) - p.y); if (d < bd) { bd = d; b = n; } } return b; }
const nodes = () => { const l = new Set(); for (const r of s.roads) if (r.k !== RAIL) for (const n of r.path) l.add(n); return l; }, nearJunc = (p, r = px(19)) => nearIn(s.jl.keys(), p, r);
function nearSeg(p, r = px(17)) { let b = null, bd = r; for (const q of s.roads) for (let i = 1; i < q.path.length; i++) { const ax = X(q.path[i - 1]), ay = Y(q.path[i - 1]), dx = X(q.path[i]) - ax, dy = Y(q.path[i]) - ay, t = Math.max(0, Math.min(1, ((p.x - ax) * dx + (p.y - ay) * dy) / (dx * dx + dy * dy))), d = Math.hypot(ax + dx * t - p.x, ay + dy * t - p.y); if (d < bd - 1e-6) { bd = d; b = q; } } return b; }
const anchor = p => { const o = nearPlace(p); if (o) return o.n; if (tool === RAIL) return -1; const j = nearJunc(p); return j >= 0 ? j : nearIn(nodes(), p, px(19)); };
const pts = new Map(); let pinch = null, down = null;
// חיפוש מסלול ארוך יכול להימשך יותר מפריים: לא מתחילים חדש לפני שעבר זמן דומה, וזוכרים רק את האחרון
let todo = null, planAt = 0; const planNow = () => { const f = todo, t = performance.now(); todo = null; if (f && (draft || down)) f(); planAt = performance.now() * 2 - t; };
const plan = f => { todo = f; if (performance.now() >= planAt) planNow(); };
cv.onpointerdown = e => {
  try { cv.setPointerCapture(e.pointerId); } catch { /* מגע מדומה */ } if (e.isPrimary) free(); const p = pos(e); pts.set(e.pointerId, p); goal = todo = null; hide(); $('info').innerHTML = '';
  if (pts.size === 2) { draft = down = hold = null; const [a, b] = [...pts.values()], mx = (a.sx + b.sx) / 2, my = (a.sy + b.sy) / 2; pinch = { d: Math.hypot(a.sx - b.sx, a.sy - b.sy), u: cam.u, wx: (mx - OX) / cam.u, wy: (my - OY) / cam.u }; return; } if (pts.size > 2) return;
  down = { p, moved: false, x: cam.x, y: cam.y }; const f = arrows.find(a => Math.hypot(a.x - p.sx, a.y - p.sy) < 28); if (f) { down.fly = f.o; return; }
  if (tool > 0 && tool < 9) { const n = anchor(p); if (n >= 0) draft = { from: n, to: -1, path: null, p, trace: [p] }; else say(tool === RAIL ? 'התחל את הגרירה מיישוב או מיעד' : 'התחל את הגרירה מיישוב, מיעד או מכביש קיים', 3000); return; } if (tool) return;
  const o = nearPlace(p); if (o) { hold = o; describe(o); } else { const r = nearSeg(p); if (r) down.road = r; }
};
cv.onpointermove = e => {
  if (!pts.has(e.pointerId)) return; const p = pos(e); pts.set(e.pointerId, p);
  if (pinch && pts.size >= 2) { const [a, b] = [...pts.values()], mx = (a.sx + b.sx) / 2, my = (a.sy + b.sy) / 2; cam.u = Math.max(minU(), Math.min(48, pinch.u * Math.hypot(a.sx - b.sx, a.sy - b.sy) / pinch.d)); cam.x = pinch.wx - (mx - CW / 2) / cam.u; cam.y = pinch.wy - (my - CH / 2) / cam.u; clampCam(); view(); return; }
  if (!down || down.fly) return; if (Math.hypot(p.sx - down.p.sx, p.sy - down.p.sy) > 9) down.moved = true; if (!down.moved) return; hold = null; const gx = Math.max(0, Math.min(W - 1, Math.round(p.x))), gy = Math.max(0, Math.min(H - 1, Math.round(p.y)));
  if (down.road) { const via = S.id(gx, gy); down.p1 = p; if (via !== down.via) { down.via = via; plan(() => { const q = S.reshaped(s, down.road, via); if (q) down.shape = q; }); } return; }
  if (!draft) { cam.x = down.x - (p.sx - down.p.sx) / cam.u; cam.y = down.y - (p.sy - down.p.sy) / cam.u; clampCam(); view(); return; }
  const l = draft.trace.at(-1), steps = Math.ceil(Math.hypot(p.x - l.x, p.y - l.y) / .5); for (let i = 1; i <= steps; i++) draft.trace.push({ x: l.x + (p.x - l.x) * i / steps, y: l.y + (p.y - l.y) * i / steps });
  draft.p = p; const a = anchor(p), snapped = a >= 0 && a !== draft.from, to = snapped ? a : S.id(gx, gy);
  if (to !== draft.to) { draft.to = to; plan(() => { const q = to === draft.from ? {} : tool === RAIL && !snapped ? { path: S.route(s, draft.from, to, { k: RAIL }) } : S.planRoad(s, draft.from, to, tool, draft.trace); draft.path = q.path || null; draft.why = q.why; draft.note = q.note; draft.cost = draft.path ? S.quote(s, draft.path, tool) : 0; draft.snap = snapped; }); } else if (!todo) draft.snap = snapped;
};
cv.onpointerup = cv.onpointercancel = e => {
  if (todo) planNow();
  const p = pos(e); pts.delete(e.pointerId); hold = null; if (pinch) { if (!pts.size) pinch = null; return; } if (!down) return; const d = draft, w = down; draft = down = null; if (e.type === 'pointercancel') return;
  if (w.fly) { fly(w.fly); return; }
  if (w.road && w.moved) { const r = s.roads.find(q => q.id === w.road.id); if (!r || !w.shape || w.shape.path.join() === r.path.join()) say('אי אפשר להעביר את הכביש כאן', 1800); else act(() => S.reshape(s, r, w.shape)); return; }
  if (!w.moved) { tap(p); return; } if (!d) return;
  if (!d.snap || !d.path) { say(d.why || (d.snap ? 'אין מקום לכביש כזה' : tool === RAIL ? 'סיים ביישוב או ביעד' : 'סיים ביישוב, ביעד או על כביש קיים'), 2500); return; }
  if (d.cost > s.cash) { say(`חסר תקציב: צריך ${d.cost}, יש ${Math.floor(s.cash)}`, 3500); return; }
  const k = tool; tool = 0; act(() => S.build(s, d.path, k)); if (d.note) say(`${d.note}: אין חיבור פנוי, אז הכביש התחבר לכביש קיים`, 5000); if (!connected) { connected = true; paused = false; if (!learning()) say(`נוסעים! אפשר לגרור את ${boats() ? 'הקו' : 'הכביש'} עצמו כדי לשנות את צורתו`, 6000); save(); ui(); }
};
function tap(p) {
  if (tool === 9) { const r = nearSeg(p); if (r) { tool = 0; act(() => S.remove(s, r)); } return; } const o = nearPlace(p); if (o && (S.D(o, p) < .75 * M || !nearSeg(p, px(9)))) return; // מקטע קצר ליד יישוב עדיין לחיץ
  const j = nearJunc(p); if (j >= 0) { openJunction(j, p); return; } const r = nearSeg(p); if (r) { openRoad(r, p); return; }
  const q = S.GATES.find(o => S.D(o, p) < px(24)); if (q) { say(q.name + (s.open.includes(q.name) ? ((s.gateV?.[q.name] || 0) > q.cap ? ': פתוח ופקוק' : ': פתוח') : ': סגור כרגע'), 3500); return; }
  const v = s.reserves.map(i => S.RESERVES[i]).find(o => S.inOval(o, p.x, p.y)); say(v ? `${v.name}. שמורה או יער${v.by ? ` (${v.by})` : ''}: אסור לסלול כאן` : '', 4000);
}
const stopsText = l => { const q = l.reduce((a, t) => a + t.q, 0), st = Math.round(l.reduce((a, t) => a + t.q * t.stops, 0) / q); return l.some(t => !t.ok) ? 'אין דרך' : l.every(t => t.local) ? 'בתוך העיר' : st < 1 ? 'ישיר' : st === 1 ? 'דרך תחנה אחת' : `דרך ${st} תחנות`; };
function describe(o) {
  $('say').textContent = ''; const kids = `${S.links(s, o.n)} מתוך ${S.limit(o)} חיבורי כביש`;
  if (o.use) { const n = s.towns.reduce((a, t) => a + t.trips.filter(q => s.targets[q.i].spot === o).reduce((b, q) => b + q.q, 0), 0); $('info').innerHTML = `<h3>${esc(o.name)}</h3><p>${NAME[o.use]}. ${esc(o.fact)}.</p><p>${num(Math.round(n * 10))} איש רוצים להגיע לכאן. ${kids}.</p>`; return; }
  const fav = Object.keys(TYPES).filter(u => S.favourite(o, u)), rows = fav.map(u => [u, o.trips.filter(t => t.use === u)]).filter(r => r[1].length), miss = [...new Set(o.trips.filter(t => !t.ok).map(t => NAME[t.use]))];
  $('info').innerHTML = `<h3>${esc(o.name)}, ${LEVEL[S.level(o)]}</h3><p>${/^\d/.test(o.year) ? 'הקמה: ' + o.year : esc(o.year)}. ${esc(o.fact)}.</p><p>${FOLK[o.folk].s}. ${rows.map(([u, l]) => `${NAME[u]}: ${stopsText(l)}`).join(', ')}</p><p>${miss.length ? 'אין דרך אל: ' + miss.join(', ') + '. ' : ''}${o.sat > .6 ? 'מרוצים, והיישוב גדל' : o.sat > .35 ? 'הנסיעות ארוכות מדי' : 'תושבים עוזבים'}. ${kids}.</p>`;
}

/* ----- מכוניות: המחשה של הזרם המחושב ----- */
function spawn(dt) {
  spawnAcc += dt; if (spawnAcc < .12) return; const T = spawnAcc, h = S.hour(s); spawnAcc = 0; if (cam.u < 9) return;
  for (const t of s.towns) for (const q of t.trips) { if (!q.ok || q.local || cars.length > 170) continue; const a = S.there(q.use, h), b = S.back(q.use, h); if (Math.random() > q.q * (1 - q.rail) * (a + b + .03) * T * .07) continue; const u = s.targets[q.i], tr = s.trees.get(u.n)?.road; if (!tr || !tr.nx.has(t.n)) continue; const path = [t.n]; let n = t.n, i = 0; while (n !== u.n && i++ < 90) { const e = tr.nx.get(n); if (!e) break; const p = e[1].path, l = p[0] === n % N ? p : [...p].reverse(); path.push(...l.slice(1)); n = e[0]; } if (n !== u.n || path.length < 2) continue; if (Math.random() * (a + b) > a) path.reverse(); cars.push({ path, i: 0, t: .5, col: COL[q.use] }); }
}
function drive(dt) { cars = cars.filter(c => { let left = dt * 2.6; while (left > 1e-6) { const p = c.path, a = c.t < .5 ? p[c.i - 1] : p[c.i], b = c.t < .5 ? p[c.i] : p[c.i + 1]; if (a === undefined || b === undefined) return false; const r = s.edges.get(key(a, b)); if (!r) return false; let v = S.pace(s, r) / (X(a) !== X(b) && Y(a) !== Y(b) ? Math.SQRT2 : 1); const j = s.jl.get(p[c.i]); if (j && j.l > .7 && c.t < .5) v *= Math.max(.12, 1 / (1 + (j.l - .7) * 5)); const room = (c.t < .5 ? .5 : 1) - c.t, st = Math.min(room, v * left); c.t += st; left -= st / v; if (c.t >= 1 - 1e-9) { c.i++; c.t = 0; } } return true; }); }
function carAt(c) { const p = c.path, n = p[c.i], a = p[c.i - 1] ?? n, b = p[c.i + 1] ?? n, x0 = (X(a) + X(n)) / 2, y0 = (Y(a) + Y(n)) / 2, x2 = (X(n) + X(b)) / 2, y2 = (Y(n) + Y(b)) / 2, t = c.t, q = 1 - t; return { x: q * q * x0 + 2 * q * t * X(n) + t * t * x2, y: q * q * y0 + 2 * q * t * Y(n) + t * t * y2, r: Math.atan2(2 * q * (Y(n) - y0) + 2 * t * (y2 - Y(n)), 2 * q * (X(n) - x0) + 2 * t * (x2 - X(n))) }; }
/* ----- ציור ----- */
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t)), GREY = [74, 82, 97], RED = [217, 45, 32], heat = l => `rgb(${mix(GREY, RED, Math.max(0, Math.min(1, (l - .75) / .5)))})`;
const WIDTH = [0, .17, .29, .46, .24], width = r => WIDTH[r.k] * R; // רוחב קבוע לכל סוג כביש. העומס מוצג רק בצבע.
const trace = q => { g.beginPath(); g.moveTo(X(q[0]), Y(q[0])); for (let i = 1; i < q.length - 1; i++) g.quadraticCurveTo(X(q[i]), Y(q[i]), (X(q[i]) + X(q[i + 1])) / 2, (Y(q[i]) + Y(q[i + 1])) / 2); g.lineTo(X(q.at(-1)), Y(q.at(-1))); }, smooth = q => { trace(q); g.stroke(); };
const poly = l => { g.beginPath(); l.forEach((q, i) => i ? g.lineTo(...q) : g.moveTo(...q)); g.closePath(); }, curve = r => { g.beginPath(); g.moveTo(...r[0]); for (let i = 1; i < r.length - 1; i++) g.quadraticCurveTo(...r[i], (r[i][0] + r[i + 1][0]) / 2, (r[i][1] + r[i + 1][1]) / 2); g.lineTo(...r.at(-1)); g.stroke(); };
function drawRoad(r) {
  const p = r.path, c = heat(S.load(s, r)); if (r.wet) { g.strokeStyle = '#fff'; g.lineWidth = width(r) + .28 * R; for (let i = 1; i < p.length; i++) if (S.wet(p[i - 1], p[i])) { g.beginPath(); g.moveTo(X(p[i - 1]), Y(p[i - 1])); g.lineTo(X(p[i]), Y(p[i])); g.stroke(); } }
  g.strokeStyle = c; g.lineWidth = width(r); if (r.k === RAIL && boats()) { g.strokeStyle = S.load(s, r) > .75 ? c : '#2b6ea8'; g.lineWidth = width(r) * .6; g.setLineDash([.5 * R, .42 * R]); smooth(p); g.setLineDash([]); return; } if (r.k === RAIL) { smooth(p); g.lineCap = 'butt'; g.setLineDash([.28 * R, .28 * R]); g.strokeStyle = '#fff'; g.lineWidth = width(r) * .55; smooth(p); g.setLineDash([]); g.lineCap = 'round'; } else { smooth(p); if (cam.u > 9) { if (r.k > 1) { g.strokeStyle = r.k === 3 ? '#ffd35c' : '#fafafa'; g.lineWidth = (r.k === 3 ? .09 : .06) * R; smooth(p); } if (r.bus) { g.strokeStyle = '#37c6d6'; g.lineWidth = .1 * R; g.setLineDash([.5 * R, .3 * R]); smooth(p); g.setLineDash([]); } } }
  if (r.dry) { const i = r.path.findIndex((n, i) => i && S.wet(p[i - 1], n)); if (i > 0) { const x = (X(p[i - 1]) + X(p[i])) / 2, y = (Y(p[i - 1]) + Y(p[i])) / 2; g.save(); g.translate(x, y); g.rotate(Math.atan2(Y(p[i]) - Y(p[i - 1]), X(p[i]) - X(p[i - 1]))); g.scale(R, R); g.strokeStyle = '#1f7fc4'; g.lineWidth = .13; g.beginPath(); for (const q of [-.36, .36]) { g.moveTo(-.62, q * 1.35); g.lineTo(-.42, q); g.lineTo(.42, q); g.lineTo(.62, q * 1.35); } g.stroke(); g.restore(); } }
  if (r.tunnel) { g.strokeStyle = '#d8cdb8'; g.lineWidth = width(r) * 1.25; g.setLineDash([.18, .42]); g.lineCap = 'butt'; for (let i = 1; i < p.length; i++) if (S.TN[p[i]] || S.TN[p[i - 1]]) { g.beginPath(); g.moveTo(X(p[i - 1]), Y(p[i - 1])); g.lineTo(X(p[i]), Y(p[i])); g.stroke(); } g.setLineDash([]); g.lineCap = 'round'; }
}
function upperAt(n) { const j = s.junc[n], l = j.up.map(i => s.roads.find(r => r.id === i)).filter(Boolean); if (l.length < 2) return; const side = r => { const m = r.path[0] === n ? r.path[1] : r.path.at(-2); return [(X(n) + X(m)) / 2, (Y(n) + Y(m)) / 2]; }, [a, b] = l.map(side); g.lineCap = 'butt'; for (const [w, c] of [[width(l[0]) + .24 * R, '#fff'], [width(l[0]), heat(S.load(s, l[0]))]]) { g.beginPath(); g.moveTo(...a); g.quadraticCurveTo(X(n), Y(n), ...b); g.lineWidth = w; g.strokeStyle = c; g.stroke(); } g.lineCap = 'round'; }
function trains() { for (const r of s.roads) if (r.k === RAIL && r.v > .05) for (let k = 0; k < r.trains; k++) { const n = r.path.length - 1; let t = (s.time * S.pace(s, r) * .5 / r.len + k * 2 / r.trains) % 2; if (t > 1) t = 2 - t; const f = Math.min(n - 1e-6, t * n), i = Math.floor(f), a = r.path[i], b = r.path[i + 1], q = f - i; g.save(); g.translate(X(a) + (X(b) - X(a)) * q, Y(a) + (Y(b) - Y(a)) * q); g.rotate(Math.atan2(Y(b) - Y(a), X(b) - X(a))); g.scale(R, R); if (boats()) { g.fillStyle = '#fff'; g.strokeStyle = '#1d4f7c'; g.lineWidth = .1; g.beginPath(); g.moveTo(-.6, -.24); g.lineTo(.3, -.24); g.quadraticCurveTo(.62, -.1, .72, 0); g.quadraticCurveTo(.62, .1, .3, .24); g.lineTo(-.6, .24); g.closePath(); g.fill(); g.stroke(); g.fillStyle = '#1d4f7c'; g.fillRect(-.4, -.1, .55, .2); g.restore(); continue; } g.fillStyle = '#fff'; g.beginPath(); g.roundRect(-.55, -.23, 1.1, .46, .18); g.fill(); g.fillStyle = '#c2185b'; g.beginPath(); g.roundRect(-.48, -.17, .96, .34, .13); g.fill(); g.restore(); } }
function icon(t, x, y, k) {
  g.save(); g.translate(x, y); g.scale(k, k); g.strokeStyle = g.fillStyle = '#fff'; g.lineWidth = .11; g.lineJoin = 'round'; g.beginPath();
  if (t === 'work') { g.roundRect(-.42, -.2, .84, .58, .08); g.fill(); g.beginPath(); g.roundRect(-.17, -.38, .34, .2, .05); g.stroke(); }
  else if (t === 'study') { g.moveTo(-.5, -.1); g.lineTo(0, -.34); g.lineTo(.5, -.1); g.lineTo(0, .14); g.fill(); g.beginPath(); g.moveTo(-.27, .08); g.lineTo(-.27, .26); g.quadraticCurveTo(0, .42, .27, .26); g.lineTo(.27, .08); g.stroke(); }
  else if (t === 'shop') { g.moveTo(-.36, -.12); g.lineTo(.36, -.12); g.lineTo(.42, .42); g.lineTo(-.42, .42); g.fill(); g.beginPath(); g.arc(0, -.12, .2, Math.PI, 0); g.stroke(); }
  else if (t === 'health') { g.fillRect(-.13, -.4, .26, .8); g.fillRect(-.4, -.13, .8, .26); }
  else if (t === 'tour') { g.arc(0, 0, .42, Math.PI, 0); g.fill(); g.beginPath(); g.moveTo(0, 0); g.lineTo(0, .42); g.stroke(); }
  else if (t === 'air') { g.rotate(.785); g.moveTo(0, -.52); g.lineTo(.1, -.12); g.lineTo(.5, .14); g.lineTo(.1, .1); g.lineTo(.07, .34); g.lineTo(.2, .48); g.lineTo(-.2, .48); g.lineTo(-.07, .34); g.lineTo(-.1, .1); g.lineTo(-.5, .14); g.lineTo(-.1, -.12); g.fill(); }
  else { g.moveTo(-.32, -.3); g.lineTo(.22, -.3); g.lineTo(.15, .36); g.lineTo(-.25, .36); g.fill(); g.beginPath(); g.arc(.24, -.03, .15, -1.3, 1.5); g.stroke(); }
  g.restore();
}
const disc = (x, y, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }, spot = (t, x, y, r) => { disc(x, y, r, COL[t]); icon(t, x, y, r * 1.2); };
function marker(t) { const l = S.level(t); g.save(); g.translate(t.x, t.y); g.scale(M, M); disc(0, 0, .58 + l * .08, '#fff'); g.strokeStyle = HOME; g.lineWidth = .13; g.beginPath(); g.arc(0, 0, .56 + l * .08, 0, 7); g.stroke(); g.fillStyle = '#d97200'; const hs = (x, y, k) => { g.beginPath(); g.moveTo(x - .24 * k, y); g.lineTo(x, y - .24 * k); g.lineTo(x + .24 * k, y); g.lineTo(x + .17 * k, y); g.lineTo(x + .17 * k, y + .24 * k); g.lineTo(x - .17 * k, y + .24 * k); g.lineTo(x - .17 * k, y); g.fill(); }; if (l === 1) hs(0, 0, 1.2); else if (l === 2) { hs(-.22, .05, .95); hs(.24, .05, .95); } else { g.fillRect(-.4, -.1, .22, .42); g.fillRect(-.11, -.42, .24, .74); g.fillRect(.2, -.22, .22, .54); } if (l > 1) spot('shop', -.95, .55, .32); if (l > 2) spot('work', .95, .55, .32); face(.72, -.7, t.sat); g.restore(); }
function face(x, y, v) { g.fillStyle = v > .6 ? '#fff' : v > .35 ? '#ffd35c' : '#ff9a90'; g.strokeStyle = INK; g.lineWidth = .055; g.beginPath(); g.arc(x, y, .32, 0, 7); g.fill(); g.stroke(); const m = (v - .5) * .3; g.beginPath(); g.moveTo(x - .13, y + .1 - m * .3); g.quadraticCurveTo(x, y + .1 + m, x + .13, y + .1 - m * .3); g.moveTo(x - .1, y - .09); g.lineTo(x - .1, y - .05); g.moveTo(x + .1, y - .09); g.lineTo(x + .1, y - .05); g.stroke(); }
const ground = document.createElement('canvas'); let groundSig = [];
function terrain(d, u, x0, y0, x1, y1, see, SEA, lay) {
  g.setTransform(d, 0, 0, d, 0, 0); g.fillStyle = S.LANDS.length ? SEA : '#fafafa'; g.fillRect(0, 0, CW, CH); g.setTransform(d * u, 0, 0, d * u, d * OX, d * OY); g.lineCap = g.lineJoin = 'round';
  g.fillStyle = '#fafafa'; for (const l of S.LANDS) { poly(l); g.fill(); }
  for (const h of S.HILLS) { g.fillStyle = '#efeae0'; g.beginPath(); g.ellipse(h.x, h.y, h.rx, h.ry, h.r, 0, 7); g.fill(); }
  for (const l of S.RIDGES) { g.strokeStyle = '#d8cdb8'; g.lineWidth = 1.7; curve(l); }
  g.strokeStyle = '#cfc4b0'; g.lineWidth = .1; g.fillStyle = '#ddd2bd'; const tent = (x, y, k) => { g.beginPath(); g.moveTo(x - .5 * k, y + .34 * k); g.lineTo(x, y - .46 * k); g.lineTo(x + .5 * k, y + .34 * k); g.closePath(); g.fill(); g.stroke(); }; for (let n = 0; n < N; n++) if (S.PK[n] && see(X(n), Y(n))) tent(X(n), Y(n), 1);
  g.fillStyle = '#c3b496'; g.strokeStyle = '#a8977a'; for (let n = 0; n < N; n++) if (S.TN[n] && (X(n) + Y(n)) % 2 === 0 && see(X(n), Y(n))) tent(X(n), Y(n), 1.15);
  g.fillStyle = SEA; for (const l of [...S.SEAS, ...S.LAKES]) { poly(l); g.fill(); } g.strokeStyle = '#b5d8ea'; g.lineWidth = .3 * R; S.RIVERS.forEach(curve);
  if (u > 11) { const a = lay ? 2.4 : 1; for (const five of [0, 1]) { g.strokeStyle = `rgba(43,51,64,${(five ? .075 : .035) * a})`; g.lineWidth = 1 / u; g.beginPath(); for (let x = Math.max(0, Math.ceil(x0)); x <= Math.min(W - 1, x1); x++) if ((x % 5 === 0) == five) { g.moveTo(x, Math.max(0, y0)); g.lineTo(x, Math.min(H - 1, y1)); } for (let y = Math.max(0, Math.ceil(y0)); y <= Math.min(H - 1, y1); y++) if ((y % 5 === 0) == five) { g.moveTo(Math.max(0, x0), y); g.lineTo(Math.min(W - 1, x1), y); } g.stroke(); } }
  // שמורות: בדיוק המשבצות שאסור לסלול בהן
  for (let n = 0; n < N; n++) if (s.block[n] && see(X(n), Y(n))) disc(X(n), Y(n), .74, '#cfe8c9'); for (let n = 0; n < N; n++) if (s.block[n] && see(X(n), Y(n))) { const x = X(n), y = Y(n), k = (n * 7 % 5) / 12; disc(x - .2 + k, y - .12, .26, '#86c086'); disc(x + .22, y + .2 - k, .2, '#9ccf9a'); }
  if (S.BORDER.length) { g.strokeStyle = '#a03a5b'; g.lineWidth = .13 * R; g.setLineDash([.6 * R, .3 * R, .1 * R, .3 * R]); g.beginPath(); S.BORDER.forEach((q, i) => i ? g.lineTo(...q) : g.moveTo(...q)); g.stroke(); g.setLineDash([]); }
}
/* ----- פגעים ועבודות: כל אחד בצבע ובסימן משלו, עם תווית ----- */
let tags = [];
function badge(x, y, t, k) {
  g.save(); g.translate(x, y); g.scale(k, k); disc(0, 0, .72, '#fff'); disc(0, 0, .6, FXCOL[t]); g.strokeStyle = '#fff'; g.lineWidth = .13; g.beginPath();
  if (t === 'quake') { g.moveTo(-.27, -.27); g.lineTo(.27, .27); g.moveTo(.27, -.27); g.lineTo(-.27, .27); } else if (t === 'flood' || t === 'storm') for (const q of [-.2, .02, .24]) { g.moveTo(-.34, q); g.quadraticCurveTo(-.17, q - .17, 0, q); g.quadraticCurveTo(.17, q + .17, .34, q); }
  else if (t === 'snow') for (let i = 0; i < 3; i++) { const a = i * Math.PI / 3; g.moveTo(-Math.cos(a) * .36, -Math.sin(a) * .36); g.lineTo(Math.cos(a) * .36, Math.sin(a) * .36); } else if (t === 'project') { g.moveTo(-.3, .28); g.lineTo(.3, .28); g.moveTo(-.18, .22); g.lineTo(0, -.34); g.lineTo(.18, .22); } else if (t === 'strike') { g.moveTo(-.12, -.26); g.lineTo(-.12, .26); g.moveTo(.12, -.26); g.lineTo(.12, .26); } else { g.moveTo(0, -.32); g.lineTo(0, .08); g.moveTo(0, .3); g.lineTo(0, .31); }
  g.stroke(); g.restore();
}
function troubles(now) {
  tags = []; const on = t => s.fx.some(f => f.t === t), pulse = still ? .5 : .5 + .5 * Math.sin(now / 260), flood = on('flood'), snow = on('snow');
  const halo = (r, c, a, w) => { g.globalAlpha = a; g.strokeStyle = c; g.lineWidth = width(r) + w * R; smooth(r.path); g.globalAlpha = 1; };
  for (const p of S.region.projects || []) { if (s.offers[p.id] !== 'yes') continue; const w = s.fx.some(f => f.id === p.id), b = p.boost, c = w ? FXCOL.project : '#2f8f5b'; if (!b) continue;
    g.strokeStyle = c; g.lineWidth = .16 * R; g.setLineDash(w ? [.5 * R, .4 * R] : []); let o; if (b.line) { const l = S.P(b.line); if (!w) g.strokeStyle = '#1f7fc4'; g.lineWidth = .24 * R; curve(l); o = l[l.length >> 1]; } else { o = S.at(b.lat, b.lon); g.globalAlpha = w ? .12 : .07; disc(...o, b.km / S.region.km, c); g.globalAlpha = .8; g.strokeStyle = c; g.stroke(); g.globalAlpha = 1; } g.setLineDash([]);
    if (w) badge(...o, 'project', M); tags.push([w ? `עבודות: ${p.name}` : p.name + (b.mul ? `, +${Math.round((b.mul - 1) * 100)}% קיבולת` : ''), o[0], o[1] + (w ? .8 * M : 0), w ? '#a86400' : '#1f6b42']); }
  for (const r of s.roads) {
    const m = r.path[r.path.length >> 1], t = r.broken ? 'quake' : r.until > s.time ? (flood && S.floods(r) ? 'flood' : 'crash') : r.k === RAIL ? (on('strike') ? 'strike' : on('storm') ? 'storm' : '') : snow && r.hill && !r.tunnel ? 'snow' : ''; if (!t) continue;
    if (t === 'quake') { halo(r, '#d92d20', .25 + .35 * pulse, 1); halo(r, '#fff', 1, .14); g.strokeStyle = '#d92d20'; g.lineWidth = width(r) + .06 * R; g.lineCap = 'butt'; g.setLineDash([.55 * R, .4 * R]); smooth(r.path); g.setLineDash([]); g.lineCap = 'round'; }
    else halo(r, FXCOL[t], t === 'snow' ? .4 : .3 + .25 * pulse, t === 'snow' ? .5 : .75);
    badge(X(m), Y(m), t, M * (t === 'quake' ? 1.15 + .12 * pulse : t === 'snow' ? .7 : 1)); if (t !== 'snow') tags.push([{ quake: 'הרוס: לחץ לתיקון', flood: 'מוצף', crash: 'תאונה', strike: 'שביתה', storm: 'לא יוצאת' }[t], X(m), Y(m) + .8 * M, FXCOL[t]]);
  }
  for (const f of s.fx) if (f.t === 'festival' && f.x !== undefined) { g.strokeStyle = FXCOL.festival; g.lineWidth = .16 * M; g.globalAlpha = .4 + .6 * pulse; g.beginPath(); g.arc(f.x, f.y, (1.15 + .2 * pulse) * M, 0, 7); g.stroke(); g.globalAlpha = 1; tags.push(['אירוע גדול', f.x, f.y - 1.9 * M, FXCOL.festival]); }
  if (boom) { const a = (now - boom.at) / 3500; if (a >= 1) boom = null; else if (a >= 0) { g.strokeStyle = FXCOL[boom.t]; g.lineWidth = .2 * M; for (const k of [0, .33, .66]) { const q = (a * 2 + k) % 1; g.globalAlpha = (1 - q) * (1 - a); g.beginPath(); g.arc(boom.o.x, boom.o.y, (1 + q * 4.5) * M, 0, 7); g.stroke(); } g.globalAlpha = 1; } }
}
function weather(now) { // גשם בשיטפון ושלג בהרים, קל ומעל המפה
  const rain = s.fx.some(f => f.t === 'flood' || f.t === 'storm'), snow = !rain && s.fx.some(f => f.t === 'snow'); if (still || !rain && !snow) return; const t = now / 1000; g.beginPath();
  for (let i = 0; i < 46; i++) { const v = rain ? 420 + i % 5 * 60 : 45 + i % 5 * 12, x = (i * 97.3 + (snow ? Math.sin(t + i) * 12 : -t * 60)) % CW, y = (i * 61.7 + t * v) % CH, q = x < 0 ? x + CW : x; if (rain) { g.moveTo(q, y); g.lineTo(q - 3, y + 13); } else { g.moveTo(q + 2.4, y); g.arc(q, y, 2.4, 0, 7); } }
  if (rain) { g.strokeStyle = '#1f7fc466'; g.lineWidth = 1.5; g.stroke(); } else { g.fillStyle = '#9db4cf'; g.fill(); }
}
function draw(now) {
  if (goal) { for (const k of ['x', 'y', 'u']) cam[k] += (goal[k] - cam[k]) * .1; clampCam(); if (Math.hypot(goal.x - cam.x, goal.y - cam.y) < .1 && Math.abs(goal.u - cam.u) < .2) goal = null; }
  view(); const u = cam.u, d = cv.width / CW, x0 = -OX / u, y0 = -OY / u, x1 = x0 + CW / u, y1 = y0 + CH / u, see = (x, y, m = 2) => x > x0 - m && x < x1 + m && y > y0 - m && y < y1 + m, SEA = '#d3e8f3'; M = Math.max(1, 14 / u); R = Math.max(1, 12 / u);
  // הרקע הקבוע מצויר פעם אחת, ומועתק עד שהמצלמה, השמורות או כלי הסלילה משתנים
  const lay = u > 11 && tool > 0 && tool < 9, sig = [S, s.block, cam.x, cam.y, u, cv.width, cv.height, lay];
  if (sig.some((q, i) => q !== groundSig[i])) { groundSig = sig; if (ground.width !== cv.width || ground.height !== cv.height) { ground.width = cv.width; ground.height = cv.height; } const main = g; g = ground.getContext('2d'); terrain(d, u, x0, y0, x1, y1, see, SEA, lay); g = main; }
  g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(ground, 0, 0); g.setTransform(d * u, 0, 0, d * u, d * OX, d * OY); g.lineCap = g.lineJoin = 'round';
  for (const t of s.towns) disc(t.x, t.y, S.radius(t), '#fbdcb8');
  const moving = down && down.shape ? down.road : null; if (mark && s.roads.some(r => r.id === mark.id)) { g.strokeStyle = '#ffd35c'; g.lineWidth = width(mark) + .34 * R; smooth(mark.path); }
  for (const rail of [false, true]) for (const r of s.roads) if ((r.k === RAIL) === rail) { if (moving && r.id === moving.id) g.globalAlpha = .25; drawRoad(r); g.globalAlpha = 1; }
  if (moving) { g.strokeStyle = down.shape.cost <= s.cash ? INK : '#d92d20'; g.lineWidth = width(moving); smooth(down.shape.path); }
  troubles(now);
  for (const [n, j] of s.jl) { const x = X(n), y = Y(n), c = heat(j.l); if (!see(x, y)) continue; if (j.t === 'over') { upperAt(n); continue; } g.save(); g.translate(x, y); g.scale(R, R); if (j.t === 'plain') { disc(0, 0, .24, c); if (j.pk > .9) { g.lineWidth = .07; g.strokeStyle = '#d92d20'; g.beginPath(); g.arc(0, 0, .55, 0, 7); g.stroke(); } } else { disc(0, 0, j.t === 'inter' ? .6 : .42, '#fafafa'); g.lineWidth = .14; g.strokeStyle = c; g.beginPath(); g.arc(0, 0, j.t === 'inter' ? .6 : .42, 0, 7); g.stroke(); if (j.t === 'round') disc(0, 0, .13, c); else if (j.t === 'light') ['#d92d20', '#f0b400', '#22a35a'].forEach((q, i) => disc(0, -.2 + i * .2, .085, q)); else { g.beginPath(); g.moveTo(-.6, 0); g.lineTo(.6, 0); g.moveTo(0, -.6); g.lineTo(0, .6); g.stroke(); } } g.restore(); }
  if (u >= 9) for (const c of cars) { const p = carAt(c); if (!see(p.x, p.y)) continue; g.save(); g.translate(p.x, p.y); g.rotate(p.r); g.scale(R, R); g.translate(0, .08); g.fillStyle = '#fff'; g.beginPath(); g.roundRect(-.22, -.135, .44, .27, .1); g.fill(); g.fillStyle = c.col; g.beginPath(); g.roundRect(-.18, -.1, .36, .2, .07); g.fill(); g.restore(); }
  trains(); for (const q of S.GATES) { const on = s.open.includes(q.name), full = on && (s.gateV?.[q.name] || 0) > q.cap; g.save(); g.translate(q.x, q.y); g.scale(M, M); g.fillStyle = '#fff'; g.strokeStyle = full ? '#d92d20' : on ? '#a03a5b' : '#b9bec6'; g.lineWidth = .12; g.beginPath(); g.roundRect(-.5, -.5, 1, 1, .2); g.fill(); g.stroke(); g.beginPath(); g.moveTo(-.28, .25); g.lineTo(-.28, -.1); if (on) g.lineTo(.2, -.34); else { g.moveTo(-.28, -.1); g.lineTo(.3, -.1); } g.stroke(); g.restore(); }
  for (const q of s.spots) { disc(q.x, q.y, .82 * M, '#fafafa'); spot(q.use, q.x, q.y, .7 * M); } for (const t of s.towns) marker(t);
  for (const o of S.all(s)) { const a = (s.time - o.born) / 6; if (o.born && a < 1 && a >= 0) { g.strokeStyle = `rgba(43,51,64,${1 - a})`; g.lineWidth = .1 * M; g.beginPath(); g.arc(o.x, o.y, (1 + (a * 3 % 1) * 1.6) * M, 0, 7); g.stroke(); } }
  // לאן רוצים להגיע: רק כשלוחצים על מקום
  if (hold) { g.setLineDash([.4 * R, .4 * R]); for (const t of s.towns) for (const q of t.trips) { const z = s.targets[q.i]; if (!z || q.local || !(hold === t || hold === z.spot)) continue; g.strokeStyle = g.fillStyle = COL[q.use]; g.lineWidth = Math.min(.5, .1 + q.q * .02) * R; g.beginPath(); g.moveTo(t.x, t.y); g.lineTo(z.x, z.y); g.stroke(); const a = Math.atan2(z.y - t.y, z.x - t.x), k = 1.05 * M, hx = z.x - Math.cos(a) * k, hy = z.y - Math.sin(a) * k; g.beginPath(); g.moveTo(hx, hy); g.lineTo(hx - Math.cos(a - .45) * .7 * R, hy - Math.sin(a - .45) * .7 * R); g.lineTo(hx - Math.cos(a + .45) * .7 * R, hy - Math.sin(a + .45) * .7 * R); g.fill(); } g.setLineDash([]); }
  const live = draft && draft.path, ok = live && draft.cost <= s.cash; if (live) { g.strokeStyle = ok ? INK : '#d92d20'; g.globalAlpha = draft.snap ? .9 : .4; g.lineWidth = WIDTH[tool] * R; smooth(draft.path); if (draft.snap) { g.lineWidth = .1 * R; g.beginPath(); g.arc(X(draft.path.at(-1)), Y(draft.path.at(-1)), 1.05 * M, 0, 7); g.stroke(); } g.globalAlpha = 1; }
  if (learning() && !sheetOn) hand(now);
  // טקסט: שמות יישובים, יעדים ושמורות, בלי חפיפות
  g.setTransform(d, 0, 0, d, 0, 0); g.textAlign = 'center'; g.textBaseline = 'middle'; g.direction = 'rtl';
  if (u > 8) { const used = [], put = (t, x, y, font, col) => { if (x < -60 || y < -20 || x > CW + 60 || y > CH + 20) return; g.font = font; const w = g.measureText(t).width / 2 + 2; if (used.some(q => Math.abs(q.x - x) < q.w + w && Math.abs(q.y - y) < 14)) return; used.push({ x, y, w }); g.lineWidth = 3.5; g.strokeStyle = '#fafafad9'; g.strokeText(t, x, y); g.fillStyle = col; g.fillText(t, x, y); }, F = 'Rubik,system-ui,sans-serif';
    for (const t of [...s.towns].sort((a, b) => b.pop - a.pop)) put(t.name, OX + t.x * u, OY + (t.y + 1.05 * M) * u + 10, `600 13px ${F}`, INK); if (u > 14) for (const t of s.spots) put(t.name, OX + t.x * u, OY + (t.y + .85 * M) * u + 9, `12px ${F}`, COL[t.use]); if (u > 11) for (const i of s.reserves) { const v = S.RESERVES[i]; put(v.name, OX + v.x * u, OY + v.y * u, `600 12px ${F}`, '#2c6b34'); } if (u > 11) for (const q of S.GATES) if (s.open.includes(q.name)) put(q.name, OX + q.x * u, OY + (q.y - .7 * M) * u - 9, `600 12px ${F}`, '#a03a5b'); }
  weather(now); g.font = '700 13px Rubik,system-ui,sans-serif'; for (const [t, tx, ty, c] of tags) { const w = g.measureText(t).width + 14, x = OX + tx * u, y = OY + ty * u + 12; if (x < -w || x > CW + w || y < -20 || y > CH + 20) continue; g.fillStyle = c; g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.roundRect(x - w / 2, y - 11, w, 22, 11); g.fill(); g.stroke(); g.fillStyle = '#fff'; g.fillText(t, x, y + 1); }
  arrows = []; fresh = fresh.filter(f => { const x = OX + f.o.x * u, y = OY + f.o.y * u; if (x > 10 && y > 10 && x < CW - 10 && y < CH - 10) return false; if (now > f.until) return false; const a = { o: f.o, x: Math.max(30, Math.min(CW - 30, x)), y: Math.max(30, Math.min(CH - 70, y)) }; while (arrows.some(q => Math.hypot(q.x - a.x, q.y - a.y) < 50)) a.y = a.y > 90 ? a.y - 52 : a.y + 104; arrows.push(a); const t = Math.atan2(y - a.y, x - a.x), c = f.o.use ? COL[f.o.use] : HOME; g.fillStyle = c; g.beginPath(); g.moveTo(a.x + Math.cos(t) * 29, a.y + Math.sin(t) * 29); g.arc(a.x, a.y, 21, t + .55, t - .55 + 6.283); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 2; g.stroke(); if (f.o.use) icon(f.o.use, a.x, a.y, 21); else { g.fillStyle = '#fff'; g.beginPath(); g.moveTo(a.x - 9, a.y); g.lineTo(a.x, a.y - 9); g.lineTo(a.x + 9, a.y); g.lineTo(a.x + 6, a.y); g.lineTo(a.x + 6, a.y + 8); g.lineTo(a.x - 6, a.y + 8); g.lineTo(a.x - 6, a.y); g.fill(); } return true; });
  const tag = (t, p, good) => { g.font = '700 20px Rubik,system-ui,sans-serif'; g.direction = 'ltr'; const w = Math.max(88, g.measureText(t).width + 24), x = Math.max(w / 2 + 4, Math.min(CW - w / 2 - 4, p.sx)), y = p.sy > 110 ? p.sy - 72 : p.sy + 72; g.fillStyle = good ? INK : '#d92d20'; g.beginPath(); g.roundRect(x - w / 2, y - 20, w, 40, 20); g.fill(); g.fillStyle = '#fff'; g.fillText(t, x, y + 1); };
  if (live) tag(`${draft.cost} / ${Math.floor(s.cash)}`, draft.p, ok); else if (moving && down.shape.cost && down.p1) tag(`${down.shape.cost} / ${Math.floor(s.cash)}`, down.p1, down.shape.cost <= s.cash);
}
const FX = { flood: 'שיטפון', snow: 'שלג', crash: 'תאונה', quake: 'רעידת אדמה', strike: 'שביתת רכבות', storm: 'סערה בים', festival: 'אירוע גדול', project: 'עבודות' };
const FXCOL = { flood: '#1f7fc4', snow: '#6f8fb3', crash: '#d98200', quake: '#d92d20', strike: '#5b6472', storm: '#3d5f8a', festival: '#7d3cb5', project: '#d98200' };
const fxName = f => f.t === 'project' ? S.region.projects.find(p => p.id === f.id)?.name : f.name, fxSpot = f => f.t === 'project' ? S.projectInfo(s, S.region.projects.find(p => p.id === f.id)).o : f.x === undefined ? null : f;
$('fx').onpointerdown = e => { const f = s.fx[e.target.closest('button')?.dataset.i]; if (!f) return; const o = fxSpot(f); if (o) fly(o); say(f.t === 'project' ? S.projectInfo(s, S.region.projects.find(p => p.id === f.id)).lines[0] || fxName(f) : (S.rule.floodAll && EVENTS[f.t].textAll || EVENTS[f.t].text).replace('%', f.name || ''), 7000); };
function news() {
  for (const n of s.news.splice(0)) {
    if (n.kind === 'grown') say(`${n.o.name} גדלה: עכשיו ${LEVEL[S.level(n.o)]}, עד ${S.limit(n.o)} חיבורים`, 3500);
    else if (n.kind === 'rail') { say('הקווים מתמלאים. מעכשיו אפשר לבנות מסילות רכבת, בין יישובים ויעדים', 8000); ui(); }
    else if (n.kind === 'offer') { newProj = true; say(`אפשר לקדם פרויקט לאומי: ${S.region.projects.find(p => p.id === n.id).name}. לחץ על הכפתור עם החץ למעלה`, 8000); }
    else if (n.kind === 'built') { if (s.ask) say(n.text, 7000); else built(n.id); }
    else if (n.kind === 'event') { say(n.text, 9000); if (n.o) { fresh.push({ o: n.o, until: performance.now() + 20000 }); if (n.t) boom = { o: n.o, t: n.t, at: performance.now() }; } if (n.t === 'quake' && !still) cv.animate([0, -7, 6, -5, 5, -3, 2, 0].map(x => ({ transform: `translate(${x}px,${-x / 2}px)` })), { duration: 900 }); }
    else { fresh.push({ o: n.o, until: performance.now() + 40000 }); if (!n.quiet) say(n.o.use ? `נפתח: ${n.o.name}, ${NAME[n.o.use]}. ${n.o.fact}` : `נפתח: ${n.o.name}. ${/^\d/.test(n.o.year) ? 'הקמה: ' + n.o.year : n.o.year}. ${n.o.fact}`, 8000); }
  }
}
/* ----- שלב 0: צעדים, אצבע שמדגימה והדגשת כפתורים ----- */
const watch = {}; let heldAt = 0;
function enter(i) { stepAt = i; while (STEPS[stepAt]?.skip?.(S, s)) stepAt++; const q = STEPS[stepAt]; if (!q) { finished(); return; } s.cash = Math.max(s.cash, 60); if (q.rush) s.time = (Math.floor(s.time / DAY) + q.rush.from / 24) * DAY; q.enter?.(S, s); s.news.length = 0; S.assign(s); Object.assign(watch, { at: performance.now(), days: s.days, held: '' }); hide(); say(''); $('info').innerHTML = ''; $('teach').textContent = q.text; ui(); }
function leave() { prog.stars[LESSON.id] ||= 0; open(REGIONS[0].id); }
function finished() {
  prog.stars[LESSON.id] = 1; write(KEY, prog); $('teach').textContent = ''; glow(null); paused = true; ui();
  sheet('זהו, אפשר לצאת לדרך', '<p>שלושה דברים שיעזרו בהמשך:</p><p class="fact"><b>יעדי השלב</b> כתובים בשורה למעלה. לחיצה עליה מסבירה את הכללים.</p><p class="fact"><b>טעית?</b> החץ העגול למטה מבטל, והמחק מוחק מקטע אחד.</p><p class="fact"><b>קופה במינוס או תושבים כועסים</b> לאורך זמן פוסלים את השלב.</p><p>רכבות, אירועים ופרויקטים יוסברו כשיגיעו.</p>', [[`לשלב 1: ${REGIONS[0].name}`, leave], ['לתרגל שוב', () => open(LESSON.id, true), true]]);
}
function glow(e) { document.querySelectorAll('.glow').forEach(b => b !== e && b.classList.remove('glow')); e?.classList.add('glow'); }
function teach(now) {
  const q = STEPS[stepAt]; if (!q || sheetOn) return; if (hold) { heldAt ||= now; if (now - heldAt > 700) watch.held = hold.name; } else heldAt = 0;
  if (q.rush && S.hour(s) > q.rush.to) s.time -= (q.rush.to - q.rush.from) / 24 * DAY; if (s.cash < 25) s.cash = 60;
  glow(connected && paused ? $('speed') : q.tap || q.glow ? q.glow === 'sat' ? $('sat').parentNode : q.glow ? $(q.glow) : null : tool ? null : document.querySelector('[data-t="1"]'));
  if (q.tap && tool && !draft) { tool = 0; ui(); } if (!draft && !down && !$('pop').className && now - watch.at > (q.wait || .8) * 1000 && q.done(S, s, watch)) enter(stepAt + 1);
}
function hand(now) { // מדגים את הפעולה על המפה, ונעלם ברגע שהשחקן נוגע
  const q = STEPS[stepAt]; if (!q?.hint || draft || down || $('pop').className || (!q.tap && !tool) || now - watch.at < (q.late || 0) * 1000) return; const h = q.hint(S, s), k = M; if (!h.at && !(h.from && h.to)) return;
  let p = h.at, press = 1; if (!p) { const t = still ? 1 : now / 2200 % 1, m = Math.max(0, Math.min(1, (t - .15) / .65)), e = m * m * (3 - 2 * m); p = { x: h.from.x + (h.to.x - h.from.x) * e, y: h.from.y + (h.to.y - h.from.y) * e }; g.strokeStyle = '#1668d8'; g.lineWidth = .14 * k; g.setLineDash([.3 * k, .35 * k]); g.beginPath(); g.moveTo(h.from.x, h.from.y); g.lineTo(p.x, p.y); g.stroke(); g.setLineDash([]); } else press = still ? 1 : .5 + .5 * Math.sin(now / 300);
  g.strokeStyle = '#1668d8'; g.lineWidth = .12 * k; g.globalAlpha = .9; g.beginPath(); g.arc(p.x, p.y, (h.at ? .9 + .35 * press : .55) * k, 0, 7); g.stroke(); g.globalAlpha = 1;
  g.save(); g.translate(p.x, p.y + (h.at ? .25 * (1 - press) : 0) * k); g.scale(k, k); g.fillStyle = '#fff'; g.strokeStyle = INK; g.lineWidth = .1; g.beginPath(); g.moveTo(-.2, .15); g.arc(0, .1, .2, Math.PI, 0); g.lineTo(.2, .85); g.lineTo(.75, 1); g.quadraticCurveTo(1, 1.08, .95, 1.4); g.lineTo(.8, 2.1); g.lineTo(-.15, 2.1); g.lineTo(-.65, 1.35); g.quadraticCurveTo(-.6, 1.05, -.2, 1.3); g.closePath(); g.fill(); g.stroke(); g.restore();
}
/* הסבר חד-פעמי, ברגע שהמצב קורה לראשונה בשלב רגיל */
let tipT = 0;
function tips(now) {
  if (now < tipT || $('say').textContent) return; tipT = now + 1000; const show = (id, t, o) => { prog.tips[id] = 1; write(KEY, prog); say(t, 9000); if (o) fresh.push({ o, until: now + 20000 }); tipT = now + 15000; return true; };
  if (!prog.tips.junc) for (const [n, j] of s.jl) if (j.t === 'plain' && j.pk > 1.1) return show('junc', 'צומת נסתם. לחיצה עליו מאפשרת להחליף למעגל או לרמזור', { x: X(n), y: Y(n) });
  if (!prog.tips.keep && s.last && s.last.sum < 0) return show('keep', 'התחזוקה גבוהה מההכנסה. לחיצה על הקופה מראה את הפירוט');
  if (!prog.tips.sat && s.days > 1 && s.sat < .5) return show('sat', 'שביעות הרצון יורדת. לחיצה ארוכה על יישוב עצוב מראה לאן אין לו דרך טובה');
}
let last = performance.now(), uiT = 0, saveT = 0;
function frame(now) {
  const real = Math.min(.05, (now - last) / 1000); last = now;
  if (!paused && !sheetOn && !document.hidden) { const dt = real * speed * (learning() && STEPS[stepAt]?.fast || 1); S.step(s, dt); spawn(dt); drive(dt); news(); if (S.rule.undo < 40 && undo.length && s.time - undo.at(-1).time > 14) { undo = []; ui(); } if (s.days > paidDays) { paidDays = s.days; gain = now + 2500; } if (s.ask) asked(); }
  if (learning()) teach(now); else if (!paused && !sheetOn) tips(now);
  if (now > sayT && $('say').textContent) $('say').textContent = '';
  if (now > uiT) { uiT = now + 200; $('cash').textContent = gain && now < gain && s.last ? `${Math.floor(s.cash)} (${s.last.sum < 0 ? '' : '+'}${s.last.sum})` : Math.floor(s.cash); $('sat').textContent = Math.round(s.sat * 100) + '%'; $('day').textContent = Math.floor(s.time / DAY) + 1; const b = (s.sat - .5) * 9; $('mouth').setAttribute('d', `M8 ${15 - b * .3}q4 ${b} 8 0`); const h = S.hour(s), a = h / 12 * Math.PI * 2, dark = S.night(h); $('hand').setAttribute('d', `M12 12L${12 + Math.sin(a) * 6.5} ${12 - Math.cos(a) * 6.5}`); $('dial').setAttribute('fill', dark ? INK : '#fff'); $('hand').setAttribute('stroke', dark ? '#fff' : INK); strip(); const can = S.choices(s), n = can.filter(p => p.cost <= s.cash).length; $('proj').hidden = learning() || s.phase < 1 || !can.length && !Object.keys(s.proj).length; $('proj').dataset.n = n || ''; $('proj').classList.toggle('glow', newProj && !paused); const html = s.fx.map((f, i) => { const n = fxName(f); return `<button data-i="${i}" style="--c:${FXCOL[f.t]}">${FX[f.t]}${n ? ': ' + esc(n) : ''}, עוד ${Math.max(1, Math.ceil((f.until - s.time) / DAY * 24))} שעות</button>`; }).join(''); if (html !== chips) $('fx').innerHTML = chips = html; }
  if (now > saveT) { saveT = now + 15000; if (connected) save(); }
  if (todo && performance.now() >= planAt) planNow(); draw(now); requestAnimationFrame(frame);
}
addEventListener('pagehide', save); document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
S = createSim(REGIONS[0]); ({ W, H, N, X, Y, key } = S); size(); open(prog.cur);
window.lab = { get hint() { return STEPS[stepAt]?.hint?.(S, s); }, get s() { return s; }, get S() { return S; }, get cars() { return cars; }, open, get cam() { return cam; }, xy: (x, y) => [OX + x * cam.u, OY + y * cam.u] }; requestAnimationFrame(frame);
