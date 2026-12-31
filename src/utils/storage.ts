import type { PersistedState } from '../types/browser';

const DB_NAME = 'framemuse_storage_v1';
const STORE_NAME = 'state_kv';
const STATE_KEY = 'workspace_state';
const LS_FALLBACK_KEY = 'framemuse_state_fallback_v1';

let dbPromise: Promise<IDBDatabase> | null = null;
let saveTimer: number | null = null;

function isIndexedDbAvailable(): boolean {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

function openDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const request = window.indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('IndexedDB open failed'));
    });
  }
  return dbPromise;
}

export async function loadPersistedState(): Promise<Partial<PersistedState> | null> {
  if (isIndexedDbAvailable()) {
    try {
      const db = await openDb();
      const result = await new Promise<Partial<PersistedState> | null>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(STATE_KEY);
        req.onsuccess = () => resolve((req.result as Partial<PersistedState>) ?? null);
        req.onerror = () => reject(req.error ?? new Error('IndexedDB read failed'));
      });
      if (result) {
        return result;
      }
    } catch {
      // Fall back to localStorage when IndexedDB is unavailable or restricted.
    }
  }

  try {
    const raw = window.localStorage.getItem(LS_FALLBACK_KEY);
    if (!raw) {
      return null;
    }
    return JSON.parse(raw) as Partial<PersistedState>;
  } catch {
    return null;
  }
}

async function writePersistedStateNow(state: PersistedState): Promise<void> {
  if (isIndexedDbAvailable()) {
    try {
      const db = await openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(state, STATE_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('IndexedDB write failed'));
      });
      return;
    } catch {
      // Fall through to localStorage backup.
    }
  }

  try {
    window.localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(state));
  } catch {
    // Storage quota full or unavailable; keep runtime state in memory.
  }
}

export function schedulePersistState(state: PersistedState): void {
  if (typeof window === 'undefined') {
    return;
  }
  if (saveTimer !== null) {
    window.clearTimeout(saveTimer);
  }
  saveTimer = window.setTimeout(() => {
    saveTimer = null;
    void writePersistedStateNow(state);
  }, 180);
}

export async function clearPersistedState(): Promise<void> {
  if (saveTimer !== null) {
    window.clearTimeout(saveTimer);
    saveTimer = null;
  }
  if (isIndexedDbAvailable()) {
    try {
      const db = await openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(STATE_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('IndexedDB clear failed'));
      });
    } catch {
      // Continue clearing localStorage fallback as well.
    }
  }
  try {
    window.localStorage.removeItem(LS_FALLBACK_KEY);
  } catch {
    // Ignore storage denial.
  }
}
