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
    const saved = await use<Saved | undefined>('readonly', (store) => store.get(KEY));
    // Version 2.0 kept it in localStorage, which has little room
    return saved ?? JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {};
  } catch {
    return {};
  }
}

/** Tokens and answers are not kept. False if the browser could not store it. */
export async function save(value: Saved): Promise<boolean> {
  try {
    await use('readwrite', (store) => store.put(value, KEY));
    localStorage.removeItem(KEY);
    return true;
  } catch {
    return false;
  }
}
