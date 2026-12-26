import { useState } from 'react';
import { pretty } from './lib/log';
import { splitQuery } from './lib/postman';
import { pathNames } from './lib/request';
import { type ApiRequest, type BodyType, METHODS, row } from './lib/types';
import { Code, IconButton, Rows, Tabs } from './ui';

const BODIES: [BodyType, string][] = [
  ['none', 'No body'],
  ['json', 'JSON'],
  ['text', 'Text'],
  ['urlencoded', 'Form, URL-encoded'],
  ['form', 'Form, multipart'],
];

interface Props {
  request: ApiRequest;
  busy: boolean;
  onChange: (change: Partial<ApiRequest>) => void;
  onSend: () => void;
  onCancel: () => void;
  onQueue: () => void;
  onCopy: () => void;
  onDelete: () => void;
}

export function Editor({ request: r, busy, onChange, onSend, onCancel, onQueue, onCopy, onDelete }: Props) {
  const names = pathNames(r.url);
  const pathValue = (name: string) => r.pathVars?.find((v) => v.key === name)?.value ?? '';
  const setPath = (name: string, value: string) => {
    const old = r.pathVars ?? [];
    onChange({ pathVars: old.some((v) => v.key === name) ? old.map((v) => (v.key === name ? { ...v, value } : v)) : [...old, row(name, value)] });
  };
  const unfilled = names.filter((name) => !pathValue(name)).length;
  const [tab, setTab] = useState<'params' | 'headers' | 'body'>(unfilled ? 'params' : r.bodyType !== 'none' ? 'body' : r.params.length ? 'params' : 'headers');
  // A pasted query moves to the parameters
  const moveQuery = () => {
    if (!r.url.includes('?')) return;
    const { url, params } = splitQuery(r.url);
    onChange({ url, params: [...r.params, ...params] });
  };
  const on = (rows: ApiRequest['params']) => rows.filter((x) => x.on && x.key).length;

  return (
    <section className="editor" aria-label="Request">
      <div className="title">
        <input value={r.name} aria-label="Name of the request" onChange={(e) => onChange({ name: e.target.value })} />
        {!!r.folders.length && <span className="quiet">{r.folders.join(' / ')}</span>}
        <IconButton icon="copy" label="Duplicate request" onClick={onCopy} />
        <IconButton icon="trash" label="Delete request" onClick={onDelete} />
      </div>
      <form
        className="address"
        onSubmit={(e) => {
          e.preventDefault();
          if (busy) onCancel();
          else onSend();
        }}
      >
        <select className={`m-${r.method.toLowerCase()}`} aria-label="Method" value={r.method} onChange={(e) => onChange({ method: e.target.value })}>
          {(METHODS.includes(r.method) ? METHODS : [r.method, ...METHODS]).map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
        <input value={r.url} aria-label="URL" placeholder="https://api.example.com/users or {{baseUrl}}/users" spellCheck={false} onChange={(e) => onChange({ url: e.target.value })} onBlur={moveQuery} />
        <button type="submit" className="primary">
          {busy ? 'Cancel' : 'Send'}
        </button>
        <button type="button" onClick={onQueue}>
          Add to run
        </button>
      </form>
      <Tabs
        label="Parts of the request"
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'params', name: names.length ? 'Path and query' : 'Query', count: names.length + on(r.params) },
          { id: 'headers', name: 'Headers', count: on(r.headers) },
          { id: 'body', name: 'Body', count: r.bodyType === 'none' ? 0 : r.bodyType === 'json' || r.bodyType === 'text' ? undefined : on(r.form) },
        ]}
      >
        {tab === 'body' && (
          <div className="tools">
            {r.bodyType === 'json' && (
              <button type="button" onClick={() => onChange({ body: pretty(r.body) })}>
                Format
              </button>
            )}
            <select aria-label="Type of the body" value={r.bodyType} onChange={(e) => onChange({ bodyType: e.target.value as BodyType })}>
              {BODIES.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </div>
        )}
      </Tabs>
      <div className="pane">
        {tab === 'params' && (
          <>
            {!!names.length && (
              <div className="path">
                {names.map((name) => (
                  <label key={name}>
                    <span>:{name}</span>
                    <input value={pathValue(name)} placeholder="Needs a value" spellCheck={false} onChange={(e) => setPath(name, e.target.value)} />
                  </label>
                ))}
              </div>
            )}
            <Rows label="parameter" rows={r.params} onChange={(params) => onChange({ params })} />
          </>
        )}
        {tab === 'headers' && (
          <>
            <Rows label="header" rows={r.headers} onChange={(headers) => onChange({ headers })} />
            <label className="check">
              <input type="checkbox" checked={r.autoToken !== false} onChange={(e) => onChange({ autoToken: e.target.checked })} />
              Send the login: the token and the cookies of this server
            </label>
          </>
        )}
        {tab === 'body' &&
          (r.bodyType === 'none' ? (
            <p className="quiet">This request has no body.</p>
          ) : r.bodyType === 'json' || r.bodyType === 'text' ? (
            <Code label="Body" language={r.bodyType} value={r.body} onChange={(body) => onChange({ body })} />
          ) : (
            <Rows label="field" rows={r.form} onChange={(form) => onChange({ form })} />
          ))}
      </div>
    </section>
  );
}
