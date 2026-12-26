/** Only one tab at a time may have the collection open, or each would store over the edits of the other. */
const NAME = 'api-automation';
/** A tab that does not answer in this time is stuck */
const PATIENCE = 2000;

const channel = new BroadcastChannel(NAME);
let release: (() => void) | undefined;

/** Resolves to false if another tab has it */
function hold(options: LockOptions, onLost: () => void): Promise<boolean> {
  return new Promise((resolve) => {
    navigator.locks
      .request(NAME, options, (lock) => {
        resolve(!!lock);
        return lock ? new Promise<void>((done) => (release = done)) : undefined;
      })
      // Another tab took it by force, or the wait was too long
      .catch(() => (release ? onLost() : resolve(false)));
  });
}

export const claim = (onLost: () => void) => hold({ ifAvailable: true }, onLost);

/** Asks the other tab to store its edits and let go */
export async function takeOver(onLost: () => void) {
  channel.postMessage('let go');
  if (!(await hold({ signal: AbortSignal.timeout(PATIENCE) }, onLost))) await hold({ steal: true }, onLost);
}

/** Calls `leave` when another tab wants it, and lets go when that is done */
export function onRequest(leave: () => Promise<void>) {
  channel.onmessage = async () => {
    if (!release) return;
    await leave();
    release();
    release = undefined;
  };
}
