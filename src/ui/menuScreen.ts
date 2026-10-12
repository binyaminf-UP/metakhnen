import { BALANCE } from '../config/balance';
import { createWorld, dateOf, population } from '../game/world';
import { deleteSlot, lastSlot, loadSlot, SLOTS, type SaveFile, type SlotId } from '../storage/save';
import { dateLabel, el, money, num } from './format';

export interface MenuActions {
  play(slot: SlotId, save: SaveFile | null, newWorld?: ReturnType<typeof createWorld>): void;
}

export async function showMenu(host: HTMLElement, actions: MenuActions) {
  const saves = new Map<SlotId, SaveFile | null>();
  for (const s of SLOTS) saves.set(s, await loadSlot(s));
  const last = await lastSlot();

  const inner = el('div', { class: 'menu-inner' });
  inner.append(el('div', { class: 'logo' },
    el('img', { src: import.meta.env.BASE_URL + 'icon-192.png', alt: '' }),
    el('div', {}, el('h1', {}, 'מתכנן'), el('p', {}, 'משחק תכנון עירוני'))));

  const lastSave = last ? saves.get(last) : null;
  if (last && lastSave) {
    inner.append(el('button', { class: 'btn primary wide', style: { minHeight: '52px', fontSize: '17px' }, onclick: () => actions.play(last, lastSave) },
      `המשך – ${slotTitle(last)}`));
  }

  const card = el('div', { class: 'card' }, el('h2', {}, 'משחק חופשי'));
  for (const s of SLOTS) {
    const f = saves.get(s);
    const meta = el('div', { class: 'meta' }, el('b', {}, slotTitle(s)));
    if (f) {
      const d = dateOf(f.world.day);
      meta.append(el('span', {}, `${dateLabel(d.year, d.month)} · ${num(population(f.world))} תושבים · ${f.world.unlimited ? 'ללא הגבלה' : money(f.world.budget, true)}`));
      card.append(el('div', { class: 'slot' }, meta,
        el('button', { class: 'btn primary', onclick: () => actions.play(s, f) }, 'פתח'),
        el('button', { class: 'btn danger', onclick: async () => {
          if (!confirm(`למחוק את ${slotTitle(s)}? אי אפשר לשחזר.`)) return;
          await deleteSlot(s);
          showMenu(host, actions);
        } }, 'מחק')));
    } else {
      meta.append(el('span', {}, 'ריק'));
      card.append(el('div', { class: 'slot' }, meta, el('button', { class: 'btn', onclick: () => chooseBudget(host, s, actions) }, 'חדש')));
    }
  }
  inner.append(card);

  inner.append(el('div', { class: 'card' },
    el('h2', {}, 'תרחישים'),
    el('div', { class: 'note' }, 'תרחישים עם יעדים, שלבים וציון יתווספו בשלב הבא של הפיתוח.')));

  inner.append(el('div', { class: 'card note' },
    el('b', {}, 'איך משחקים: '),
    'בחר "דרכים" וגרור כדי לסלול. בחר מבנה – הוא נצמד אוטומטית לרחוב הקרוב, ואז "בנה". גרירה באצבע אחת מזיזה את המפה, צביטה משנה זום. מבנים צריכים גישה לדרך, חשמל ומים כדי להתאכלס. גנים, בתי ספר, פארקים ומסחר בקרבת מקום מעלים את האטרקטיביות. לחיצה ארוכה על מבנה מציגה את המצב שלו.'));

  host.replaceChildren(el('div', { class: 'menu' }, inner));
}

function slotTitle(s: SlotId) {
  return `משבצת ${SLOTS.indexOf(s) + 1}`;
}

function chooseBudget(host: HTMLElement, slot: SlotId, actions: MenuActions) {
  const back = el('div', { class: 'modal-back' });
  const modal = el('div', { class: 'modal' }, el('h2', {}, 'תקציב התחלתי'));
  const labels = ['צנוע', 'נדיב', 'ללא הגבלה'];
  BALANCE.startBudgets.forEach((b, i) => {
    modal.append(el('button', { class: 'btn wide' + (i === 0 ? ' primary' : ''), onclick: () => { back.remove(); actions.play(slot, null, createWorld(b)); } },
      `${labels[i]}${Number.isFinite(b) ? ' – ' + money(b, true) : ''}`));
  });
  modal.append(el('button', { class: 'btn wide', onclick: () => back.remove() }, 'ביטול'));
  back.append(modal);
  back.addEventListener('click', (e) => { if (e.target === back) back.remove(); });
  host.firstElementChild?.append(back);
}
