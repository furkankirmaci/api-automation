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

export function load(): Saved {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {};
  } catch {
    return {};
  }
}

/** Tokens and answers are not kept. False if the browser has no room. */
export function save(value: Saved): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
