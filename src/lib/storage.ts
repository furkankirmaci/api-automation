import { upgrade } from './postman';
import type { Collection } from './types';

const KEY = 'api-automation';

export interface Saved {
  collection?: Collection;
  selected?: string;
  steps?: string[];
  delay?: number;
  stopOnFailure?: boolean;
  verifyTls?: boolean;
  theme?: 'light' | 'dark';
}

let database: Promise<IDBDatabase> | undefined;

const connect = () =>
  (database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(KEY, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('state');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }));

async function use<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const transaction = (await connect()).transaction('state', mode);
  const request = work(transaction.objectStore('state'));
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve(request.result);
    transaction.onabort = transaction.onerror = () => reject(transaction.error ?? request.error);
  });
}

export async function load(): Promise<Saved> {
  try {
    const stored = await use<Saved | undefined>('readonly', (store) => store.get(KEY));
    // Version 2.0 kept it in localStorage, which has little room
    const saved: Saved = stored ?? JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {};
    return saved.collection ? { ...saved, collection: upgrade(saved.collection) } : saved;
  } catch {
    return {};
  }
}

let waiting: { value: Saved; onError: () => void; timer: ReturnType<typeof setTimeout> } | undefined;

/** Stores it in a moment, because typing changes it often. Tokens and answers are not kept. */
export function saveSoon(value: Saved, onError: () => void) {
  clearTimeout(waiting?.timer);
  waiting = { value, onError, timer: setTimeout(flush, 300) };
}

/** Stores now what still waits */
export async function flush() {
  if (!waiting) return;
  const { value, onError, timer } = waiting;
  waiting = undefined;
  clearTimeout(timer);
  try {
    await use('readwrite', (store) => store.put(value, KEY));
    localStorage.removeItem(KEY);
  } catch {
    onError();
  }
}
