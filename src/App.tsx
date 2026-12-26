import { useEffect, useMemo, useRef, useState } from 'react';
import demo from '../demo/collection.json?raw';
import { Editor } from './Editor';
import { Response } from './Response';
import { Runner, type Step } from './Runner';
import { Sidebar } from './Sidebar';
import { clearCookies, send } from './lib/api';
import { toText } from './lib/log';
import { type Imported, exportCollection, importCollection } from './lib/postman';
import { build, findTokens } from './lib/request';
import { load, save } from './lib/storage';
import { type ApiRequest, type Collection, type Result, type Tokens, newId, succeeded } from './lib/types';
import { Dialog, IconButton, Rows, Theme } from './ui';

const LOG_LIMIT = 200;
const saved = load();
const noTokens: Tokens = { bearer: '', xsrf: '' };
const blank = (): ApiRequest => ({ id: newId(), name: 'New request', folders: [], method: 'GET', url: '', headers: [], params: [], bodyType: 'none', body: '', form: [] });

type Open = { dialog: 'variables' | 'remove' } | { dialog: 'import'; found: Imported } | undefined;

export function App() {
  const [collection, setCollection] = useState<Collection | undefined>(saved.collection);
  const [selected, setSelected] = useState(saved.selected);
  const [steps, setSteps] = useState<Step[]>(() => (saved.steps ?? []).map((requestId) => ({ id: newId(), requestId })));
  const [delay, setDelay] = useState(saved.delay ?? 0.5);
  const [stopOnFailure, setStopOnFailure] = useState(saved.stopOnFailure ?? false);
  const [verifyTls, setVerifyTls] = useState(saved.verifyTls ?? false);
  const [theme, setTheme] = useState(saved.theme ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
  const [tokens, setTokens] = useState(noTokens);
  const [results, setResults] = useState<Result[]>([]);
  const [shownId, setShownId] = useState<string>();
  const [busy, setBusy] = useState<string>();
  const [current, setCurrent] = useState<string>();
  const [running, setRunning] = useState(false);
  const [open, setOpen] = useState<Open>();
  const [message, setMessage] = useState<{ text: string; bad?: boolean }>();
  const [dropping, setDropping] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const abort = useRef<AbortController>(undefined);
  // A run takes a while, and must see edits and tokens that came in the meantime
  const live = useRef({ collection, tokens, verifyTls, delay, stopOnFailure });
  Object.assign(live.current, { collection, verifyTls, delay, stopOnFailure });

  const requests = useMemo(() => new Map(collection?.requests.map((r) => [r.id, r])), [collection]);
  const request = selected ? requests.get(selected) : undefined;
  const shown = results.find((r) => r.id === shownId);

  const say = (text: string, bad = false) => setMessage({ text, bad });
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(undefined), message.bad ? 8000 : 3500);
    return () => clearTimeout(timer);
  }, [message]);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  useEffect(() => {
    const timer = setTimeout(() => {
      const ok = save({ collection, selected, steps: steps.map((s) => s.requestId), delay, stopOnFailure, verifyTls, theme });
      if (!ok) say('The browser has no room to keep this collection. Export it before you close the page.', true);
    }, 300);
    return () => clearTimeout(timer);
  }, [collection, selected, steps, delay, stopOnFailure, verifyTls, theme]);

  const keepTokens = (value: Tokens) => {
    live.current.tokens = value;
    setTokens(value);
  };

  const select = (id: string) => {
    setSelected(id);
    setShownId(results.findLast((r) => r.requestId === id)?.id);
  };

  /** Never throws: what goes wrong is in the result */
  async function execute(r: ApiRequest, signal: AbortSignal): Promise<Result> {
    const result: Result = { id: newId(), at: Date.now(), requestId: r.id, name: r.name, sent: { method: r.method, url: r.url, headers: {} } };
    try {
      const { request: outgoing, missing } = build(r, live.current.collection?.variables ?? [], live.current.tokens);
      result.sent = outgoing;
      if (missing.length) say(`Without a value: ${missing.join(', ')}`, true);
      result.answer = await send(outgoing, live.current.verifyTls, signal);
      if (succeeded(result)) {
        const found = findTokens(result.answer.headers, result.answer.body);
        if (found.bearer || found.xsrf) keepTokens({ ...live.current.tokens, ...found });
      }
    } catch (error) {
      result.error = (error as Error).message;
    }
    setResults((all) => [...all, result].slice(-LOG_LIMIT));
    setShownId(result.id);
    return result;
  }

  async function sendOne() {
    if (!request || running) return;
    abort.current = new AbortController();
    setBusy(request.id);
    await execute(request, abort.current.signal);
    setBusy(undefined);
  }

  async function run() {
    const { signal } = (abort.current = new AbortController());
    const list = steps.map((s) => ({ ...s, result: undefined }));
    setSteps(list);
    setRunning(true);
    for (const [i, step] of list.entries()) {
      const r = live.current.collection?.requests.find((x) => x.id === step.requestId);
      if (!r) continue;
      if (i && live.current.delay) await pause(live.current.delay * 1000, signal);
      if (signal.aborted) break;
      setCurrent(step.id);
      setSelected(r.id);
      const result = await execute(r, signal);
      if (signal.aborted) break;
      setSteps((all) => all.map((s) => (s.id === step.id ? { ...s, result } : s)));
      if (!succeeded(result) && live.current.stopOnFailure) break;
    }
    setCurrent(undefined);
    setRunning(false);
  }

  function readFile(text: string) {
    try {
      setOpen({ dialog: 'import', found: importCollection(text) });
    } catch (error) {
      say((error as Error).message, true);
    }
  }

  function reset(next?: Collection) {
    abort.current?.abort();
    setCollection(next);
    setSelected(next?.requests[0]?.id);
    setSteps([]);
    setResults([]);
    setShownId(undefined);
    keepTokens(noTokens);
    clearCookies().catch(() => {});
    setOpen(undefined);
  }

  function add(r: ApiRequest, after?: string) {
    const base = collection ?? { name: 'My collection', requests: [], variables: [] };
    const at = base.requests.findIndex((x) => x.id === after);
    setCollection({ ...base, requests: at < 0 ? [...base.requests, r] : base.requests.toSpliced(at + 1, 0, r) });
    setSelected(r.id);
    setShownId(undefined);
  }

  const change = (id: string, edit: Partial<ApiRequest>) =>
    setCollection((c) => c && { ...c, requests: c.requests.map((r) => (r.id === id ? { ...r, ...edit } : r)) });

  function remove(r: ApiRequest) {
    if (running) return say('Stop the run first.', true);
    const rest = collection!.requests.filter((x) => x.id !== r.id);
    setCollection({ ...collection!, requests: rest });
    setSteps(steps.filter((s) => s.requestId !== r.id));
    setSelected(rest[Math.min(collection!.requests.indexOf(r), rest.length - 1)]?.id);
    setShownId(undefined);
  }

  const queue = (ids: string[]) => {
    if (running) return say('Stop the run first.', true);
    setSteps([...steps, ...ids.map((requestId) => ({ id: newId(), requestId }))]);
  };

  const copy = (text: string, what: string) =>
    navigator.clipboard.writeText(text).then(
      () => say(`${what} copied`),
      () => say('The browser did not allow copying.', true),
    );

  const missing = !!collection && collection.variables.some((v) => v.on && v.key && !v.value && !/token/i.test(v.key));

  return (
    <Theme.Provider value={theme}>
      <div
        className="app"
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes('Files')) return;
          e.preventDefault();
          setDropping(true);
        }}
        onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setDropping(false)}
        onDrop={(e) => {
          if (!e.dataTransfer.files[0]) return;
          e.preventDefault();
          setDropping(false);
          e.dataTransfer.files[0].text().then(readFile);
        }}
      >
        <header className="top">
          <h1>API Automation</h1>
          {collection && (
            <input
              className="collection"
              aria-label="Name of the collection"
              value={collection.name}
              onChange={(e) => setCollection({ ...collection, name: e.target.value })}
            />
          )}
          <div className="actions">
            {collection && (
              <>
                <span className={`login ${tokens.bearer || tokens.xsrf ? 'yes' : ''}`} title="Tokens from responses are added to the next requests">
                  {tokens.bearer && tokens.xsrf ? 'Token and XSRF set' : tokens.bearer ? 'Token set' : tokens.xsrf ? 'XSRF set' : 'No token'}
                </span>
                <button type="button" onClick={() => setOpen({ dialog: 'variables' })}>
                  Variables{missing && <b className="dot" title="A variable has no value" />}
                </button>
                <button type="button" onClick={() => download(`${collection.name}.json`, exportCollection(collection), 'application/json')}>
                  Export
                </button>
                <button type="button" onClick={() => setOpen({ dialog: 'remove' })}>
                  Remove
                </button>
              </>
            )}
            <button type="button" className={collection ? '' : 'primary'} onClick={() => file.current!.click()}>
              Import
            </button>
            <IconButton icon={theme === 'dark' ? 'sun' : 'moon'} label={theme === 'dark' ? 'Light colours' : 'Dark colours'} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} />
          </div>
          <input
            ref={file}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(e) => {
              e.target.files?.[0]?.text().then(readFile);
              e.target.value = '';
            }}
          />
        </header>

        {collection ? (
          <main>
            <Sidebar requests={collection.requests} selected={selected} onSelect={select} onQueue={queue} onNew={() => add(blank())} />
            <div className="work">
              {request ? (
                <Editor
                  key={request.id}
                  request={request}
                  busy={!!busy || running}
                  onChange={(edit) => change(request.id, edit)}
                  onSend={sendOne}
                  onCancel={() => abort.current?.abort()}
                  onQueue={() => queue([request.id])}
                  onCopy={() => add({ ...structuredClone(request), id: newId(), name: `${request.name} copy` }, request.id)}
                  onDelete={() => remove(request)}
                />
              ) : (
                <p className="quiet pick">Choose a request on the left, or make a new one.</p>
              )}
              <Response
                results={results}
                shown={shown}
                busy={!!busy}
                onShow={(id) => {
                  const r = results.find((x) => x.id === id)!;
                  if (requests.has(r.requestId)) setSelected(r.requestId);
                  setShownId(id);
                }}
                onClear={() => (setResults([]), setShownId(undefined))}
                onCopy={copy}
                onCopyLog={() => copy(toText(results), 'Log')}
                onExport={() => download(`api-log-${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}.txt`, toText(results), 'text/plain')}
              />
            </div>
            <Runner
              steps={steps}
              requests={requests}
              running={running}
              current={current}
              delay={delay}
              stopOnFailure={stopOnFailure}
              onSteps={setSteps}
              onDelay={setDelay}
              onStopOnFailure={setStopOnFailure}
              onOpen={(s) => {
                setSelected(s.requestId);
                setShownId(s.result?.id ?? results.findLast((r) => r.requestId === s.requestId)?.id);
              }}
              onRun={run}
              onStop={() => abort.current?.abort()}
            />
          </main>
        ) : (
          <main className="welcome">
            <div>
              <h2>Run your Postman collection</h2>
              <p>Drop a collection file here. Send its requests one by one, or line them up and run them all. Logins carry over from one request to the next.</p>
              <div className="actions">
                <button type="button" className="primary" onClick={() => file.current!.click()}>
                  Import a collection
                </button>
                <button type="button" onClick={() => readFile(demo)}>
                  Try the example
                </button>
                <button type="button" onClick={() => add(blank())}>
                  Start empty
                </button>
              </div>
              <p className="quiet">
                The example needs its demo API: run <code>npm run demo</code> in a second terminal.
              </p>
            </div>
          </main>
        )}

        {open?.dialog === 'import' && <ImportDialog found={open.found} replaces={!!collection} onClose={() => setOpen(undefined)} onImport={reset} />}
        {open?.dialog === 'variables' && collection && (
          <Dialog title="Variables" onClose={() => setOpen(undefined)}>
            <p className="quiet">
              Use them as <code>{'{{name}}'}</code> in URLs, headers and bodies. An empty <code>authToken</code> or <code>xsrf_token</code> is filled from the last login.
            </p>
            <Rows label="variable" rows={collection.variables} onChange={(variables) => setCollection({ ...collection, variables })} secret={(k) => /token|secret|password|api.?key/i.test(k)} />
            <label className="check">
              <input type="checkbox" checked={verifyTls} onChange={(e) => setVerifyTls(e.target.checked)} />
              Check TLS certificates. Leave this off for test servers with their own certificate.
            </label>
            <footer>
              <button
                type="button"
                disabled={running}
                onClick={() => {
                  keepTokens(noTokens);
                  clearCookies().then(() => say('Tokens and cookies cleared'), (e: Error) => say(e.message, true));
                }}
              >
                Clear tokens and cookies
              </button>
              <button type="button" className="primary" onClick={() => setOpen(undefined)}>
                Done
              </button>
            </footer>
          </Dialog>
        )}
        {open?.dialog === 'remove' && (
          <Dialog title="Remove the collection?" onClose={() => setOpen(undefined)}>
            <p>Your edits, the run and the log go with it. Export the collection first if you want to keep the edits.</p>
            <footer>
              <button type="button" onClick={() => setOpen(undefined)}>
                Keep it
              </button>
              <button type="button" className="danger" onClick={() => reset()}>
                Remove
              </button>
            </footer>
          </Dialog>
        )}
        {dropping && <div className="drop">Drop the collection to import it</div>}
        <div className={`message ${message?.bad ? 'bad' : ''}`} role="status" hidden={!message}>
          {message?.text}
        </div>
      </div>
    </Theme.Provider>
  );
}

const TOP = 'Not in a folder';

function ImportDialog({ found, replaces, onClose, onImport }: { found: Imported; replaces: boolean; onClose: () => void; onImport: (c: Collection) => void }) {
  const { collection, warnings } = found;
  const counts = new Map<string, number>();
  for (const r of collection.requests) counts.set(r.folders[0] ?? TOP, (counts.get(r.folders[0] ?? TOP) ?? 0) + 1);
  const [chosen, setChosen] = useState(new Set(counts.keys()));
  const requests = collection.requests.filter((r) => chosen.has(r.folders[0] ?? TOP));
  const toggle = (name: string) => {
    const next = new Set(chosen);
    if (!next.delete(name)) next.add(name);
    setChosen(next);
  };
  return (
    <Dialog title={`Import ${collection.name}`} onClose={onClose}>
      <div className="choices">
        {[...counts].map(([name, count]) => (
          <label key={name}>
            <input type="checkbox" checked={chosen.has(name)} onChange={() => toggle(name)} />
            <span>{name}</span>
            <small>{count}</small>
          </label>
        ))}
      </div>
      {counts.size > 1 && (
        <button type="button" onClick={() => setChosen(chosen.size === counts.size ? new Set() : new Set(counts.keys()))}>
          {chosen.size === counts.size ? 'Select none' : 'Select all'}
        </button>
      )}
      {!!warnings.length && (
        <ul className="warnings">
          {warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}
      {replaces && <p>This replaces the open collection, with your edits, the run and the log.</p>}
      <footer>
        <button type="button" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className="primary" disabled={!requests.length} onClick={() => onImport({ ...collection, requests })}>
          Import {requests.length} {requests.length === 1 ? 'request' : 'requests'}
        </button>
      </footer>
    </Dialog>
  );
}

const pause = (ms: number, signal: AbortSignal) =>
  new Promise<void>((done) => {
    const timer = setTimeout(done, ms);
    signal.addEventListener('abort', () => (clearTimeout(timer), done()), { once: true });
  });

function download(name: string, text: string, type: string) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([text], { type }));
  link.download = name.replace(/[\\/:*?"<>|]/g, '-');
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
