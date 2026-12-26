import { useState } from 'react';
import { download } from './lib/download';
import { pretty, size, time } from './lib/log';
import { type Answer, type Result, succeeded } from './lib/types';
import { Code, Method, Tabs } from './ui';

export const Status = ({ result: r }: { result: Result }) => (
  <span className={`status ${succeeded(r) ? 'good' : 'bad'}`}>{r.answer ? `${r.answer.status} ${r.answer.statusText}` : 'No answer'}</span>
);

const Headers = ({ list }: { list: [string, string][] }) => (
  <dl className="headers">
    {list.map(([k, v], i) => (
      <div key={i}>
        <dt>{k}</dt>
        <dd>{v}</dd>
      </div>
    ))}
  </dl>
);

function Binary({ answer, data }: { answer: Answer; data: string }) {
  const type = answer.headers.find(([k]) => k.toLowerCase() === 'content-type')?.[1].split(';')[0].trim() || 'application/octet-stream';
  const name = decodeName(new URL(answer.url).pathname.split('/').pop() ?? '') || 'response';
  const save = () => download(name, Uint8Array.from(atob(data), (c) => c.charCodeAt(0)), type);
  return (
    <div className="binary">
      <p>
        {type}, {size(answer.size)}
      </p>
      <button type="button" onClick={save}>
        Save file
      </button>
      {type.startsWith('image/') && <img src={`data:${type};base64,${data}`} alt="The picture in the response" />}
    </div>
  );
}

function decodeName(text: string) {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

interface Props {
  results: Result[];
  shown?: Result;
  busy: boolean;
  onShow: (id: string) => void;
  onClear: () => void;
  onCopy: (text: string, what: string) => void;
  onExport: () => void;
  onCopyLog: () => void;
}

export function Response({ results, shown: r, busy, onShow, onClear, onCopy, onExport, onCopyLog }: Props) {
  const [tab, setTab] = useState<'body' | 'headers' | 'sent' | 'log'>('body');
  const a = r?.answer;
  const text = a ? pretty(a.body) : '';
  const isJson = /^\s*[[{]/.test(text);
  return (
    <section className="response" aria-label="Response">
      <Tabs
        label="Parts of the response"
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'body', name: 'Response' },
          { id: 'headers', name: 'Headers', count: a?.headers.length },
          { id: 'sent', name: 'Sent' },
          { id: 'log', name: 'Log', count: results.length },
        ]}
      >
        <div className="tools" aria-live="polite">
          {tab === 'log' ? (
            !!results.length && (
              <>
                <button type="button" onClick={onCopyLog}>Copy log</button>
                <button type="button" onClick={onExport}>Export</button>
                <button type="button" onClick={onClear}>Clear</button>
              </>
            )
          ) : busy ? (
            <span className="quiet">Waiting for the answer…</span>
          ) : (
            r && (
              <>
                <Status result={r} />
                {a && <span className="quiet">{`${time(a.ms)}, ${size(a.size)}`}</span>}
                {tab === 'body' && text && (
                  <button type="button" onClick={() => onCopy(text, 'Response copied')}>Copy</button>
                )}
              </>
            )
          )}
        </div>
      </Tabs>
      <div className="pane">
        {tab === 'log' ? (
          results.length ? (
            <ol className="log">
              {results.toReversed().map((x) => (
                <li key={x.id}>
                  <button type="button" aria-current={x.id === r?.id} onClick={() => (onShow(x.id), setTab('body'))}>
                    <time>{new Date(x.at).toLocaleTimeString()}</time>
                    <Method name={x.sent.method} />
                    <span>{x.name}</span>
                    <Status result={x} />
                    <span className="quiet">{x.answer ? time(x.answer.ms) : ''}</span>
                  </button>
                </li>
              ))}
            </ol>
          ) : (
            <p className="quiet">Every request that you send is listed here.</p>
          )
        ) : !r ? (
          <p className="quiet">Send the request to see the response.</p>
        ) : tab === 'sent' ? (
          <div className="sent">
            <p className="url">
              <Method name={r.sent.method} /> {r.sent.url}
            </p>
            {a?.redirects.map((x, i) => (
              <p className="quiet" key={i}>{`${x.status} redirect from ${x.url}`}</p>
            ))}
            <Headers list={r.sent.headers} />
            {r.sent.body && <pre>{pretty(r.sent.body)}</pre>}
          </div>
        ) : r.error ? (
          <p className="problem">{r.error}</p>
        ) : tab === 'headers' ? (
          <Headers list={a!.headers} />
        ) : a!.binary ? (
          <Binary answer={a!} data={a!.binary} />
        ) : text ? (
          <Code label="Response body" language={isJson ? 'json' : 'text'} value={text} />
        ) : (
          <p className="quiet">The response is empty.</p>
        )}
      </div>
    </section>
  );
}
