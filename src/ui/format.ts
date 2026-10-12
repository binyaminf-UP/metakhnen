const nf = new Intl.NumberFormat('he-IL', { maximumFractionDigits: 0 });

export const num = (n: number) => nf.format(Math.round(n));

// Numbers are wrapped in a left-to-right isolate so that a sign stays next to the digits in RTL text.
const LRI = '\u2066', PDI = '\u2069';

export function money(n: number, compact = false, plus = false): string {
  if (!Number.isFinite(n)) return 'ללא הגבלה';
  const sign = n < 0 ? '-' : plus && n > 0 ? '+' : '';
  const a = Math.abs(n);
  let body: string, unit = '₪';
  if (compact && a >= 1_000_000) { body = (a / 1_000_000).toFixed(a >= 10_000_000 ? 1 : 2); unit = 'מיליון ₪'; }
  else if (compact && a >= 10_000) { body = nf.format(Math.round(a / 1000)); unit = 'אלף ₪'; }
  else body = nf.format(Math.round(a));
  return `${LRI}${sign}${body}${PDI} ${unit}`;
}

export function signedMoney(n: number): string {
  return money(n, true, true);
}

export function dateLabel(year: number, month: number) {
  return `שנה ${year}, חודש ${month}`;
}

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, any> = {}, ...children: (Node | string | null | undefined | false)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
    else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
    else if (k === 'html') e.innerHTML = v;
    else e.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children) if (c !== null && c !== undefined && c !== false) e.append(c);
  return e;
}

export const ICONS = {
  undo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14l-5-5 5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/></svg>',
  bulldoze: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M5 5l14 14M19 5L5 19"/></svg>',
  layers: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M12 3l9 5-9 5-9-5 9-5z"/><path d="M3 13l9 5 9-5"/></svg>',
  menu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
  hand: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v20M2 12h20M12 2l-3 3M12 2l3 3M12 22l-3-3M12 22l3-3M2 12l3-3M2 12l3 3M22 12l-3-3M22 12l-3 3"/></svg>',
  road: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"><path d="M3 19L21 5"/></svg>',
};
