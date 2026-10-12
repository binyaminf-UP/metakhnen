import { BALANCE, BUILDINGS, BUILDING_BY_ID, ROADS, type Category, type RoadType } from '../config/balance';
import { addBuilding, checkPlacement, pickBuilding, removeBuilding, type Placement, type PlacementCheck } from '../game/buildings';
import { obbOverlap, pointInOBB, projectOnSegment, segmentOBB, type Vec } from '../game/geom';
import { History } from '../game/history';
import { addRoad, angleSnap, edgeEnds, edgeLength, findSnap, nodeMap, pickEdge, planRoad, removeEdge, type Snap } from '../game/roads';
import { advance, functional, recomputeStructure, type MonthReport } from '../game/sim';
import { buildingOBB, dateOf, population, type World } from '../game/world';
import { Gestures } from '../input/gestures';
import { Camera } from '../render/camera';
import { Renderer, type GhostRoad, type Overlay } from '../render/renderer';
import { Traffic } from '../render/traffic';
import { writeSlot, type SlotId } from '../storage/save';
import { dateLabel, el, ICONS, money, num, signedMoney } from './format';

type Tool =
  | { kind: 'none' }
  | { kind: 'road'; type: RoadType }
  | { kind: 'build'; id: string }
  | { kind: 'bulldoze' };

type CatId = 'roads' | Category;
const CATS: { id: CatId; label: string; color: string }[] = [
  { id: 'roads', label: 'דרכים', color: '#BDB7AB' },
  { id: 'residential', label: 'מגורים', color: '#F2B33D' },
  { id: 'commercial', label: 'מסחר', color: '#E35D7A' },
  { id: 'public', label: 'ציבור', color: '#A0704A' },
  { id: 'utility', label: 'שירותים', color: '#7E95A8' },
  { id: 'park', label: 'פארקים', color: '#6BAF5B' },
];

const OVERLAYS: { id: Overlay; name: string }[] = [
  { id: 'none', name: 'ללא שכבה' },
  { id: 'walk', name: 'נגישות בהליכה' },
  { id: 'utilities', name: 'חשמל ומים' },
];

const SNAP_PX = 22;
const FRONT_SETBACK = ROADS.avenue.width / 2 + 3; // מרחק חזית המבנה מציר הדרך

export class GameScreen {
  private root: HTMLElement;
  private canvas: HTMLCanvasElement;
  private cam = new Camera();
  private renderer: Renderer;
  private traffic = new Traffic();
  private history = new History();

  private tool: Tool = { kind: 'none' };
  private openCat: CatId | null = null;
  private ghost: Placement | null = null;
  private ghostCheck: PlacementCheck | null = null;
  private ghostSnapEdge: number | null = null;
  private ghostGrab: Vec = { x: 0, y: 0 };
  private dragGhost = false;
  private roadStart: Snap | null = null; // מצב הקשה: נקודת התחלה ממתינה
  private roadDrag: { start: Snap } | null = null;
  private ghostRoad: GhostRoad | null = null;
  private selected: { kind: 'b' | 'e'; id: number } | null = null;
  private overlay: Overlay = 'none';
  private speed = 1;
  private structureVersion = 0;
  private lastT = 0;
  private hudT = 0;
  private raf = 0;
  private saveTimer: number | undefined;
  private autosave: number | undefined;
  private negMonths = 0;
  private alive = true;

  // רכיבי ממשק
  private $ = {} as Record<string, HTMLElement>;

  constructor(
    host: HTMLElement,
    private world: World,
    private slot: SlotId,
    camera: { x: number; y: number; scale: number } | null,
    private onExit: () => void,
  ) {
    this.root = el('div', { class: 'game' });
    this.canvas = el('canvas', { id: 'map' });
    this.root.append(this.canvas);
    host.replaceChildren(this.root);
    if (camera) Object.assign(this.cam, camera);
    else { this.cam.x = world.mapSize / 2 + 120; this.cam.y = world.mapSize / 2; this.cam.scale = 0.9; }

    this.renderer = new Renderer(this.canvas, this.cam);
    this.buildHud();
    this.renderer.resize();
    new Gestures(this.canvas, this.cam, {
      tap: (p) => this.onTap(p),
      longPress: (p) => this.onLongPress(p),
      dragStart: (p) => this.onDragStart(p),
      dragMove: (p) => this.onDragMove(p),
      dragEnd: (p) => this.onDragEnd(p),
      dragCancel: () => this.onDragCancel(),
      cameraChanged: () => this.cam.clampTo(this.world.mapSize),
    });

    window.addEventListener('resize', this.onResize);
    document.addEventListener('visibilitychange', this.onVisibility);
    window.addEventListener('pagehide', this.onPageHide);
    this.autosave = window.setInterval(() => this.saveNow(), BALANCE.autosaveSeconds * 1000);

    this.afterStructureChange();
    this.updateHud();
    this.scheduleSave();
    this.lastT = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  destroy() {
    this.alive = false;
    cancelAnimationFrame(this.raf);
    window.removeEventListener('resize', this.onResize);
    document.removeEventListener('visibilitychange', this.onVisibility);
    window.removeEventListener('pagehide', this.onPageHide);
    clearInterval(this.autosave);
    clearTimeout(this.saveTimer);
  }

  // ---------------------------------------------------------------- לולאה
  private frame = (t: number) => {
    if (!this.alive) return;
    const dt = Math.min(0.1, (t - this.lastT) / 1000);
    this.lastT = t;
    if (this.speed > 0) {
      advance(this.world, dt * BALANCE.daysPerSecondAt1x * this.speed, (r) => this.onMonth(r));
      this.traffic.update(this.world, dt * Math.min(this.speed, 2), population(this.world));
    }
    this.renderer.draw(this.world, {
      ghostBuilding: this.ghost && this.ghostCheck ? { ...this.ghost, valid: this.ghostCheck.valid } : null,
      ghostRoad: this.ghostRoad,
      selectedBuilding: this.selected?.kind === 'b' ? this.selected.id : null,
      selectedEdge: this.selected?.kind === 'e' ? this.selected.id : null,
      overlay: this.overlay,
      structureVersion: this.structureVersion,
    }, this.traffic);
    if (t - this.hudT > 250) { this.hudT = t; this.updateHud(); }
    this.raf = requestAnimationFrame(this.frame);
  };

  private onMonth(r: MonthReport) {
    if (r.closed.length || r.opened.length) {
      recomputeStructure(this.world);
      this.structureVersion++;
    }
    for (const n of r.closed) this.toast(`${n} נסגר – אין מספיק לקוחות`, true);
    for (const n of r.opened) this.toast(`${n} נפתח מחדש`);
    if (!this.world.unlimited && this.world.budget < 0) {
      this.negMonths++;
      if (this.negMonths === 1 || this.negMonths % 6 === 0) this.toast('התקציב במינוס', true);
    } else this.negMonths = 0;
    if (this.selected) this.showInfo();
    this.scheduleSave();
  }

  // ---------------------------------------------------------------- שמירה
  private saveNow = () => {
    writeSlot({
      saveVersion: 1,
      slot: this.slot,
      updatedAt: Date.now(),
      camera: { x: this.cam.x, y: this.cam.y, scale: this.cam.scale },
      world: this.world,
    }).catch((e) => console.error('save failed', e));
  };
  private scheduleSave() {
    clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(this.saveNow, 800);
  }
  private onVisibility = () => { if (document.visibilityState === 'hidden') this.saveNow(); };
  private onPageHide = () => this.saveNow();
  private onResize = () => this.renderer.resize();

  // ---------------------------------------------------------------- שינויים בעולם
  private applyChange(label: string, budgetDelta: number, mutate: () => void) {
    const before = this.history.begin(this.world);
    mutate();
    if (!this.world.unlimited) this.world.budget += budgetDelta;
    this.history.commit(before, budgetDelta, label);
    this.afterStructureChange();
    this.scheduleSave();
  }

  private afterStructureChange() {
    recomputeStructure(this.world);
    this.traffic.rebuild(this.world);
    this.structureVersion++;
    if (this.selected) {
      const exists = this.selected.kind === 'b'
        ? this.world.buildings.some((b) => b.id === this.selected!.id)
        : this.world.edges.some((e) => e.id === this.selected!.id);
      if (!exists) this.selected = null;
    }
    if (this.ghost) this.ghostCheck = checkPlacement(this.world, this.ghost);
    this.updateHud();
    this.renderPanels();
  }

  private undo() {
    const label = this.history.undo(this.world);
    if (!label) return;
    this.roadStart = null;
    this.ghostRoad = null;
    this.afterStructureChange();
    this.scheduleSave();
    this.toast(`בוטל: ${label}`);
  }

  // ---------------------------------------------------------------- כלים
  private snapTol() { return SNAP_PX / this.cam.scale; }

  private setTool(t: Tool) {
    this.tool = t;
    this.roadStart = null;
    this.ghostRoad = null;
    if (t.kind !== 'build') { this.ghost = null; this.ghostCheck = null; }
    if (t.kind !== 'none') this.selected = null;
    this.renderPanels();
  }

  private chooseBuilding(id: string) {
    this.openCat = null;
    this.setTool({ kind: 'build', id });
    const g: Placement = { kind: id, x: this.cam.x, y: this.cam.y, rot: 0 };
    this.ghost = g;
    this.autoSnapGhost();
    this.ghostCheck = checkPlacement(this.world, g);
    this.renderPanels();
  }

  /**
   * Align the ghost to a nearby road: front facing the road, set back from its axis.
   * Among nearby roads, prefers the closest one where the building actually fits.
   */
  private autoSnapGhost() {
    const g = this.ghost;
    if (!g) return;
    const def = BUILDING_BY_ID[g.kind];
    const nodes = nodeMap(this.world);
    const reach = def.h / 2 + FRONT_SETBACK + 30;
    const cands: { e: number; d: number; p: Placement }[] = [];
    for (const e of this.world.edges) {
      const [a, b] = edgeEnds(this.world, e, nodes);
      const pr = projectOnSegment(g, a, b);
      if (pr.d >= reach) continue;
      const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      // הזזה לאורך הקטע כך שהמבנה לא יבלוט מעבר לקצוות (אם הקטע ארוך מספיק)
      const m = Math.min(0.5, (def.w / 2 + 2) / len);
      const t = Math.max(m, Math.min(1 - m, pr.t));
      const px = a.x + (b.x - a.x) * t, py = a.y + (b.y - a.y) * t;
      const n = { x: -(b.y - a.y) / len, y: (b.x - a.x) / len };
      const side = (g.x - pr.x) * n.x + (g.y - pr.y) * n.y >= 0 ? 1 : -1;
      const toRoad = { x: -n.x * side, y: -n.y * side };
      const off = FRONT_SETBACK + def.h / 2;
      cands.push({ e: e.id, d: pr.d, p: { kind: g.kind, rot: Math.atan2(-toRoad.x, toRoad.y), x: px + n.x * side * off, y: py + n.y * side * off } });
    }
    cands.sort((p, q) => p.d - q.d);
    let pick = cands.find((c) => checkPlacement(this.world, c.p).valid);
    // אין מקום מתאים לאורך דרך: השאר במקום החופשי אם הוא תקין, אחרת הצג את ההצמדה הקרובה
    if (!pick && cands.length && !checkPlacement(this.world, g).valid) pick = cands[0];
    this.ghostSnapEdge = pick?.e ?? null;
    if (!pick) return;
    g.x = pick.p.x; g.y = pick.p.y; g.rot = pick.p.rot;
  }

  private confirmBuild() {
    const g = this.ghost;
    if (!g) return;
    const check = checkPlacement(this.world, g);
    if (!check.valid) { this.toast(check.reason ?? 'לא ניתן לבנות כאן', true); return; }
    const def = BUILDING_BY_ID[g.kind];
    this.applyChange(`בניית ${def.name}`, -check.cost, () => addBuilding(this.world, g));
    navigator.vibrate?.(15);
    // הזזת הסקיצה למגרש הבא לאורך הרחוב
    const step = def.w + 4;
    const next = { ...g, x: g.x + Math.cos(g.rot) * step, y: g.y + Math.sin(g.rot) * step };
    this.ghost = next;
    if (this.ghostSnapEdge !== null) this.autoSnapGhost();
    this.ghostCheck = checkPlacement(this.world, next);
    this.renderPanels();
  }

  private rotateGhost(deg: number) {
    if (!this.ghost) return;
    this.ghost.rot += (deg * Math.PI) / 180;
    this.ghostCheck = checkPlacement(this.world, this.ghost);
    this.renderPanels();
  }

  private planFor(start: Snap, endWorld: Vec, type: RoadType) {
    let end = findSnap(this.world, endWorld, this.snapTol());
    if (end.kind === 'free') { const p = angleSnap(start, endWorld); end = { kind: 'free', x: p.x, y: p.y }; }
    return { end, plan: planRoad(this.world, start, end, type) };
  }

  private commitRoad(start: Snap, end: Snap, type: RoadType): boolean {
    const plan = planRoad(this.world, start, end, type);
    if (!plan.valid) { this.toast(plan.reason ?? 'לא ניתן לסלול כאן', true); return false; }
    this.applyChange(`סלילת ${ROADS[type].name}`, -plan.cost, () => addRoad(this.world, start, end, type));
    navigator.vibrate?.(10);
    return true;
  }

  private bulldozeAt(w: Vec) {
    const b = pickBuilding(this.world, w);
    if (b) { this.demolishBuilding(b.id); return; }
    const e = pickEdge(this.world, w, 6 / this.cam.scale);
    if (e) this.demolishEdge(e.id);
  }

  private demolishBuilding(id: number) {
    const b = this.world.buildings.find((x) => x.id === id);
    if (!b) return;
    const def = BUILDING_BY_ID[b.kind];
    const refund = Math.round(def.cost * BALANCE.demolishRefund);
    this.applyChange(`הריסת ${def.name}`, refund, () => removeBuilding(this.world, id));
    this.toast(`נהרס: ${def.name} (${signedMoney(refund)})`);
  }

  private demolishEdge(id: number) {
    const e = this.world.edges.find((x) => x.id === id);
    if (!e) return;
    const refund = Math.round(edgeLength(this.world, e) * ROADS[e.type].costPerM * BALANCE.demolishRefund);
    this.applyChange(`הריסת ${ROADS[e.type].name}`, refund, () => removeEdge(this.world, id));
  }

  private convertEdge(id: number, to: RoadType) {
    const e = this.world.edges.find((x) => x.id === id);
    if (!e || e.type === to) return;
    const len = edgeLength(this.world, e);
    const diff = len * (ROADS[to].costPerM - ROADS[e.type].costPerM);
    const cost = diff > 0 ? Math.round(diff) : Math.round(diff * BALANCE.demolishRefund);
    if (to === 'avenue') {
      const [a, b] = edgeEnds(this.world, e);
      const box = segmentOBB(a, b, ROADS.avenue.width - 2);
      if (this.world.buildings.some((bl) => obbOverlap(box, buildingOBB(bl)))) { this.toast('אין מקום לשדרה – מבנה חוסם', true); return; }
      if (!this.world.unlimited && cost > this.world.budget) { this.toast('אין מספיק תקציב', true); return; }
    }
    this.applyChange(`הסבה ל${ROADS[to].name}`, -cost, () => { e.type = to; });
  }

  // ---------------------------------------------------------------- מחוות
  private onTap(p: Vec) {
    const w = this.cam.toWorld(p);
    const t = this.tool;
    if (t.kind === 'road') {
      const snap = findSnap(this.world, w, this.snapTol());
      if (!this.roadStart) {
        this.roadStart = snap;
        this.ghostRoad = { a: snap, b: snap, type: t.type, valid: true, label: 'הקש על נקודת הסיום' };
        return;
      }
      const { end } = this.planFor(this.roadStart, w, t.type);
      if (this.commitRoad(this.roadStart, end, t.type)) {
        this.roadStart = findSnap(this.world, end, 1);
        this.ghostRoad = { a: end, b: end, type: t.type, valid: true, label: 'המשך, או "סיים קו"' };
      }
      return;
    }
    if (t.kind === 'build' && this.ghost) {
      this.ghost.x = w.x; this.ghost.y = w.y;
      this.autoSnapGhost();
      this.ghostCheck = checkPlacement(this.world, this.ghost);
      this.renderPanels();
      return;
    }
    if (t.kind === 'bulldoze') { this.bulldozeAt(w); return; }
    this.selectAt(w);
  }

  private onLongPress(p: Vec) {
    if (this.tool.kind === 'road') return;
    this.setTool({ kind: 'none' });
    this.selectAt(this.cam.toWorld(p));
    navigator.vibrate?.(8);
  }

  private selectAt(w: Vec) {
    const b = pickBuilding(this.world, w);
    if (b) this.selected = { kind: 'b', id: b.id };
    else {
      const e = pickEdge(this.world, w, 6 / this.cam.scale);
      this.selected = e ? { kind: 'e', id: e.id } : null;
    }
    this.openCat = null;
    this.renderPanels();
  }

  private onDragStart(p: Vec): 'pan' | 'custom' {
    const w = this.cam.toWorld(p);
    if (this.tool.kind === 'road') {
      const start = this.roadStart ?? findSnap(this.world, w, this.snapTol());
      this.roadDrag = { start };
      return 'custom';
    }
    if (this.tool.kind === 'build' && this.ghost) {
      const def = BUILDING_BY_ID[this.ghost.kind];
      const pad = 24 / this.cam.scale;
      const box = { cx: this.ghost.x, cy: this.ghost.y, hw: def.w / 2 + pad, hh: def.h / 2 + pad, rot: this.ghost.rot };
      if (pointInOBB(w, box)) {
        this.dragGhost = true;
        this.ghostGrab = { x: w.x - this.ghost.x, y: w.y - this.ghost.y };
        return 'custom';
      }
    }
    return 'pan';
  }

  private onDragMove(p: Vec) {
    const w = this.cam.toWorld(p);
    if (this.roadDrag && this.tool.kind === 'road') {
      const { end, plan } = this.planFor(this.roadDrag.start, w, this.tool.type);
      const label = plan.valid ? `${money(plan.cost, true)} · ${num(plan.length)} מ'` : plan.reason ?? '';
      this.ghostRoad = { a: this.roadDrag.start, b: end, type: this.tool.type, valid: plan.valid, label };
      return;
    }
    if (this.dragGhost && this.ghost) {
      this.ghost.x = w.x - this.ghostGrab.x;
      this.ghost.y = w.y - this.ghostGrab.y;
      this.autoSnapGhost();
      this.ghostCheck = checkPlacement(this.world, this.ghost);
    }
  }

  private onDragEnd(p: Vec) {
    if (this.roadDrag && this.tool.kind === 'road') {
      const { end } = this.planFor(this.roadDrag.start, this.cam.toWorld(p), this.tool.type);
      const ok = this.commitRoad(this.roadDrag.start, end, this.tool.type);
      this.roadDrag = null;
      this.roadStart = null;
      this.ghostRoad = null;
      if (!ok) return;
    }
    if (this.dragGhost) { this.dragGhost = false; this.renderPanels(); }
  }

  private onDragCancel() {
    this.roadDrag = null;
    this.ghostRoad = this.roadStart ? this.ghostRoad : null;
    this.dragGhost = false;
  }

  // ---------------------------------------------------------------- ממשק
  private buildHud() {
    const top = el('div', { class: 'hud-top' });
    this.$.budget = el('div', { class: 'v' });
    this.$.balance = el('div', { class: 'k' });
    this.$.pop = el('div', { class: 'v' });
    this.$.date = el('div', { class: 'k' });
    this.$.speeds = el('div', { class: 'speeds' });
    BALANCE.speeds.forEach((s) => {
      const b = el('button', { 'aria-label': s === 0 ? 'השהה' : `מהירות ${s}`, onclick: () => { this.speed = s; this.updateHud(); } }, s === 0 ? 'II' : `×${s}`);
      b.dataset.s = String(s);
      this.$.speeds.append(b);
    });
    this.$.undoBtn = el('button', { class: 'icon-btn', 'aria-label': 'בטל', html: ICONS.undo, onclick: () => this.undo() });
    this.$.layersBtn = el('button', { class: 'icon-btn', 'aria-label': 'שכבות', html: ICONS.layers, onclick: () => this.cycleOverlay() });
    const menuBtn = el('button', { class: 'icon-btn', 'aria-label': 'תפריט', html: ICONS.menu, onclick: () => this.openMenu() });
    top.append(
      el('div', { class: 'hud-row' },
        el('div', { class: 'pill grow' }, this.$.budget, this.$.balance),
        el('div', { class: 'pill' }, this.$.pop, this.$.date),
        menuBtn),
      el('div', { class: 'hud-row' }, this.$.speeds, el('div', { style: { flex: '1' } }), this.$.undoBtn, this.$.layersBtn),
    );

    this.$.toasts = el('div', { class: 'toasts' });
    const bottom = el('div', { class: 'hud-bottom' });
    this.$.legend = el('div', { class: 'legend hidden' });
    this.$.panel = el('div', {});
    this.$.toolbar = el('div', { class: 'toolbar' });
    bottom.append(this.$.legend, this.$.panel, this.$.toolbar);
    this.root.append(top, this.$.toasts, bottom);
    this.renderPanels();
  }

  private updateHud() {
    const w = this.world;
    this.$.budget.textContent = w.unlimited ? 'תקציב ללא הגבלה' : money(w.budget, true);
    this.$.budget.className = 'v' + (!w.unlimited && w.budget < 0 ? ' neg' : '');
    const bal = w.lastIncome - w.lastExpense;
    this.$.balance.innerHTML = '';
    this.$.balance.append('מאזן חודשי: ', el('span', { class: bal >= 0 ? 'pos' : 'neg' }, signedMoney(bal)));
    this.$.pop.textContent = `${num(population(w))} תושבים`;
    const d = dateOf(w.day);
    this.$.date.textContent = dateLabel(d.year, d.month);
    for (const b of this.$.speeds.children) (b as HTMLElement).classList.toggle('on', Number((b as HTMLElement).dataset.s) === this.speed);
    (this.$.undoBtn as HTMLButtonElement).disabled = !this.history.canUndo;
  }

  private renderPanels() {
    if (!this.$.toolbar) return;
    this.renderToolbar();
    const panel = this.$.panel;
    panel.replaceChildren();
    if (this.selected && this.tool.kind === 'none') { this.showInfo(); return; }
    if (this.tool.kind === 'build' && this.ghost) panel.append(this.confirmBar());
    else if (this.tool.kind === 'road') panel.append(this.roadBar(this.tool.type));
    else if (this.tool.kind === 'bulldoze') panel.append(el('div', { class: 'confirm' }, el('div', { class: 'msg' }, 'הקש על מבנה או דרך כדי להרוס (החזר 25%). "בטל" מחזיר הכול.')));
    if (this.openCat && !(this.tool.kind === 'build' && this.dragGhost)) panel.prepend(this.drawer(this.openCat));
  }

  private renderToolbar() {
    const tb = this.$.toolbar;
    tb.replaceChildren();
    const isOn = (c: CatId) => this.openCat === c
      || (this.tool.kind === 'road' && c === 'roads')
      || (this.tool.kind === 'build' && BUILDING_BY_ID[this.tool.id].cat === c);
    tb.append(el('button', { class: 'tool' + (this.tool.kind === 'none' && !this.openCat ? ' on' : ''), onclick: () => { this.openCat = null; this.selected = null; this.setTool({ kind: 'none' }); } },
      el('span', { class: 'sw', html: ICONS.hand }), 'הזזה'));
    for (const c of CATS) {
      tb.append(el('button', {
        class: 'tool' + (isOn(c.id) ? ' on' : ''),
        onclick: () => { this.selected = null; this.openCat = this.openCat === c.id ? null : c.id; this.renderPanels(); },
      }, c.id === 'roads'
        ? el('span', { class: 'sw', html: ICONS.road })
        : el('span', { class: 'sw', style: { background: c.color } }), c.label));
    }
    tb.append(el('div', { class: 'sep' }));
    tb.append(el('button', { class: 'tool' + (this.tool.kind === 'bulldoze' ? ' on' : ''), onclick: () => { this.openCat = null; this.setTool(this.tool.kind === 'bulldoze' ? { kind: 'none' } : { kind: 'bulldoze' }); } },
      el('span', { class: 'sw', html: ICONS.bulldoze }), 'הריסה'));
    this.$.layersBtn.classList.toggle('on', this.overlay !== 'none');
  }

  private drawer(cat: CatId) {
    const d = el('div', { class: 'drawer' });
    if (cat === 'roads') {
      for (const r of Object.values(ROADS)) {
        const on = this.tool.kind === 'road' && this.tool.type === r.id;
        d.append(el('button', { class: 'item' + (on ? ' on' : ''), onclick: () => { this.openCat = null; this.setTool({ kind: 'road', type: r.id }); } },
          el('div', { class: 'sw', style: { background: r.color, height: r.id === 'avenue' ? '26px' : '16px', marginTop: r.id === 'avenue' ? '0' : '5px', marginBottom: r.id === 'avenue' ? '6px' : '11px' } }),
          el('b', {}, r.name), el('span', {}, `${num(r.costPerM)} ₪ למטר`)));
      }
      return d;
    }
    for (const b of BUILDINGS.filter((x) => x.cat === cat)) {
      const on = this.tool.kind === 'build' && this.tool.id === b.id;
      const sub = b.units ? `${b.units} יח"ד` : b.jobs ? `${b.jobs} משרות` : b.power ? `חשמל ל-${num(b.power)}` : b.water ? `מים ל-${num(b.water)}` : '';
      d.append(el('button', { class: 'item' + (on ? ' on' : ''), onclick: () => this.chooseBuilding(b.id) },
        el('div', { class: 'sw', style: { background: b.color } }),
        el('b', {}, b.name),
        el('span', {}, money(b.cost, true)),
        sub ? el('span', { style: { display: 'block' } }, sub) : null));
    }
    return d;
  }

  private confirmBar() {
    const g = this.ghost!;
    const def = BUILDING_BY_ID[g.kind];
    const c = this.ghostCheck;
    const msg = c && !c.valid
      ? el('div', { class: 'msg bad' }, c.reason ?? '')
      : el('div', { class: 'msg' }, el('b', {}, def.name), ' · ', money(def.cost, true));
    return el('div', { class: 'confirm' },
      msg,
      el('button', { class: 'btn', 'aria-label': 'סובב', onclick: () => this.rotateGhost(90) }, '↻ 90°'),
      el('button', { class: 'btn', 'aria-label': 'סובב מעט', onclick: () => this.rotateGhost(15) }, '15°'),
      el('button', { class: 'btn', onclick: () => { this.openCat = null; this.setTool({ kind: 'none' }); } }, '✕'),
      el('button', { class: 'btn primary', disabled: !(c?.valid), onclick: () => this.confirmBuild() }, 'בנה'),
    );
  }

  private roadBar(type: RoadType) {
    return el('div', { class: 'confirm' },
      el('div', { class: 'msg' }, el('b', {}, ROADS[type].name), ' · גרור לשרטוט, או הקש התחלה וסוף'),
      this.roadStart ? el('button', { class: 'btn', onclick: () => { this.roadStart = null; this.ghostRoad = null; this.renderPanels(); } }, 'סיים קו') : null,
      el('button', { class: 'btn', onclick: () => { this.openCat = null; this.setTool({ kind: 'none' }); } }, '✕'),
    );
  }

  private showInfo() {
    const panel = this.$.panel;
    panel.replaceChildren();
    const s = this.selected;
    if (!s) return;
    const close = el('button', { class: 'btn', onclick: () => { this.selected = null; this.renderPanels(); } }, '✕');
    if (s.kind === 'b') {
      const b = this.world.buildings.find((x) => x.id === s.id);
      if (!b) return;
      const def = BUILDING_BY_ID[b.kind];
      const yes = (v: boolean) => el('span', { class: v ? 'pos' : 'neg' }, v ? 'יש' : 'אין');
      const rows: [string, Node | string][] = [];
      if (def.cat !== 'park') {
        rows.push(['גישה לדרך', yes(b.access)]);
        if (def.cat !== 'utility') { rows.push(['חשמל', yes(b.powered)]); rows.push(['מים', yes(b.watered)]); }
      }
      if (def.units) {
        rows.push(['תפוסה', `${num(b.occupied)} / ${def.units} יח"ד`]);
        rows.push(['תושבים', num(b.occupied * BALANCE.residentsPerUnit)]);
        rows.push(['אטרקטיביות', `${Math.round(b.attract * 100)}%`]);
      }
      if (def.jobs) rows.push(['משרות מאוישות', `${num(b.jobsFilled)} / ${def.jobs}`]);
      if (def.shop) {
        rows.push(['לקוחות בסביבה', `${num(b.customers)} (נדרשים ${num(def.shop.needResidents)})`]);
        rows.push(['מצב', b.open ? 'פתוח' : 'סגור']);
      }
      if (def.power) rows.push(['אספקת חשמל', num(def.power)]);
      if (def.water) rows.push(['אספקת מים', num(def.water)]);
      if (def.service) rows.push(['רדיוס השפעה', `${num(def.service.radius)} מ'`]);
      rows.push(['תחזוקה', `${money(def.upkeep)} לחודש`]);
      const refund = Math.round(def.cost * BALANCE.demolishRefund);
      panel.append(el('div', { class: 'sheet' },
        el('header', {}, el('div', { class: 'sw', style: { background: def.color } }), el('h3', {}, def.name), close),
        functional(b) || def.cat === 'park' ? null : el('div', { class: 'note' }, hint(b)),
        el('div', { class: 'rows' }, ...rows.flatMap(([k, v]) => [el('div', { class: 'k' }, k), el('div', { class: 'v' }, v)])),
        el('div', { class: 'actions' }, el('button', { class: 'btn danger', onclick: () => this.demolishBuilding(b.id) }, `הריסה (${signedMoney(refund)})`)),
      ));
      return;
    }
    const e = this.world.edges.find((x) => x.id === s.id);
    if (!e) return;
    const len = edgeLength(this.world, e);
    const other: RoadType = e.type === 'street' ? 'avenue' : 'street';
    const diff = len * (ROADS[other].costPerM - ROADS[e.type].costPerM);
    const convLabel = other === 'avenue' ? `הסב לשדרה (${money(diff, true)})` : `הסב לרחוב (${signedMoney(-diff * BALANCE.demolishRefund)})`;
    panel.append(el('div', { class: 'sheet' },
      el('header', {}, el('div', { class: 'sw', style: { background: ROADS[e.type].color } }), el('h3', {}, ROADS[e.type].name), close),
      el('div', { class: 'rows' },
        el('div', { class: 'k' }, 'אורך'), el('div', { class: 'v' }, `${num(len)} מ'`),
        el('div', { class: 'k' }, 'תחזוקה'), el('div', { class: 'v' }, `${money(len * ROADS[e.type].upkeepPerM)} לחודש`)),
      el('div', { class: 'actions' },
        el('button', { class: 'btn', onclick: () => this.convertEdge(e.id, other) }, convLabel),
        el('button', { class: 'btn danger', onclick: () => this.demolishEdge(e.id) }, 'הריסה')),
    ));
  }

  private cycleOverlay() {
    const i = OVERLAYS.findIndex((o) => o.id === this.overlay);
    this.overlay = OVERLAYS[(i + 1) % OVERLAYS.length].id;
    const lg = this.$.legend;
    lg.classList.toggle('hidden', this.overlay === 'none');
    if (this.overlay === 'walk') {
      lg.innerHTML = '<b>נגישות בהליכה (400 מ\')</b><span><i style="background:rgba(46,139,87,.16)"></i>שירות אחד</span><span><i style="background:rgba(46,139,87,.52)"></i>5 שירותים: מסחר, גן, בית ספר, פארק, מרפאה</span>';
    } else if (this.overlay === 'utilities') {
      lg.innerHTML = '<b>חשמל ומים</b><span><i style="background:#BFD8B8"></i>מחובר</span><span><i style="background:#F4B6B6"></i>חסר חשמל, מים או גישה</span><span><i style="background:#F2C94C"></i>חשמל</span><span><i style="background:#56A5EC"></i>מים</span>';
    }
    this.toast(OVERLAYS.find((o) => o.id === this.overlay)!.name);
    this.renderPanels();
  }

  private openMenu() {
    const prev = this.speed;
    this.speed = 0;
    const back = el('div', { class: 'modal-back' });
    const resume = () => { back.remove(); this.speed = prev; this.updateHud(); };
    back.append(el('div', { class: 'modal' },
      el('h2', {}, 'תפריט'),
      el('button', { class: 'btn primary wide', onclick: resume }, 'המשך לשחק'),
      el('button', { class: 'btn wide', onclick: () => { this.saveNow(); this.destroy(); this.onExit(); } }, 'שמור וחזור למסך הראשי'),
      el('div', { class: 'note' }, 'המשחק נשמר אוטומטית כל 30 שניות, אחרי כל פעולה, וכשיוצאים מהאפליקציה.'),
    ));
    back.addEventListener('click', (e) => { if (e.target === back) resume(); });
    this.root.append(back);
    this.updateHud();
  }

  private toast(msg: string, bad = false) {
    const t = el('div', { class: 'toast' + (bad ? ' bad' : '') }, msg);
    this.$.toasts.append(t);
    while (this.$.toasts.children.length > 3) this.$.toasts.firstChild!.remove();
    setTimeout(() => t.remove(), 2600);
  }
}

function hint(b: { access: boolean; powered: boolean; watered: boolean }) {
  if (!b.access) return 'המבנה לא צמוד לדרך. הוסף רחוב לידו.';
  const miss = [!b.powered && 'חשמל', !b.watered && 'מים'].filter(Boolean).join(' ו');
  return `חסר ${miss}. בנה מתקן מתאים המחובר לאותה רשת דרכים, או הגדל את האספקה.`;
}
