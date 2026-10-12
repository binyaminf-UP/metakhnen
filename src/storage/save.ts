import { migrateWorld, type World } from '../game/world';

const DB_NAME = 'metakhnen';
const STORE = 'kv';

export const SLOTS = ['sandbox-1', 'sandbox-2', 'sandbox-3'] as const;
export type SlotId = (typeof SLOTS)[number];

export interface SaveFile {
  saveVersion: 1;
  slot: SlotId;
  updatedAt: number;
  camera: { x: number; y: number; scale: number };
  world: World;
}

let dbp: Promise<IDBDatabase> | null = null;
function db(): Promise<IDBDatabase> {
  if (!dbp) {
    dbp = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbp;
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db();
  return new Promise((resolve, reject) => {
    const t = d.transaction(STORE, mode);
    const req = fn(t.objectStore(STORE));
    t.oncomplete = () => resolve(req.result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

export const kvGet = <T>(key: string) => tx<T | undefined>('readonly', (s) => s.get(key));
export const kvSet = (key: string, value: unknown) => tx('readwrite', (s) => s.put(value, key));
export const kvDel = (key: string) => tx('readwrite', (s) => s.delete(key));

export async function loadSlot(slot: SlotId): Promise<SaveFile | null> {
  const raw = await kvGet<any>('save:' + slot);
  if (!raw) return null;
  try {
    raw.world = migrateWorld(raw.world);
    return raw as SaveFile;
  } catch (e) {
    console.error('failed to load save', slot, e);
    return null;
  }
}

export async function writeSlot(f: SaveFile) {
  await kvSet('save:' + f.slot, f);
  await kvSet('lastSlot', f.slot);
}

export async function deleteSlot(slot: SlotId) {
  await kvDel('save:' + slot);
  if ((await kvGet('lastSlot')) === slot) await kvDel('lastSlot');
}

export const lastSlot = () => kvGet<SlotId>('lastSlot');

/** Ask the browser not to evict our data. Safe to call repeatedly. */
export async function requestPersistence() {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch { /* not supported */ }
}
