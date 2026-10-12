import { BALANCE } from '../config/balance';
import { restoreStructure, snapshotStructure, type Structure, type World } from './world';

interface Entry { before: Structure; budgetDelta: number; label: string }

/** Undo stack. Each entry restores the layout and reverses the money spent/refunded (100%). */
export class History {
  private stack: Entry[] = [];

  /** Call before mutating the world. `budgetDelta` = how much the action changed the budget. */
  begin(w: World): Structure { return snapshotStructure(w); }

  commit(before: Structure, budgetDelta: number, label: string) {
    this.stack.push({ before, budgetDelta, label });
    if (this.stack.length > BALANCE.undoDepth) this.stack.shift();
  }

  get canUndo() { return this.stack.length > 0; }
  get lastLabel() { return this.stack[this.stack.length - 1]?.label; }

  undo(w: World): string | null {
    const e = this.stack.pop();
    if (!e) return null;
    restoreStructure(w, e.before);
    if (!w.unlimited) w.budget -= e.budgetDelta;
    return e.label;
  }

  clear() { this.stack = []; }
}
