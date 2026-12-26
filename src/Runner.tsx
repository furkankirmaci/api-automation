import { useState } from 'react';
import { time } from './lib/log';
import { type ApiRequest, type Result, succeeded } from './lib/types';
import { Icon, IconButton, Method } from './ui';

export interface Step {
  id: string;
  requestId: string;
  result?: Result;
}

interface Props {
  steps: Step[];
  requests: Map<string, ApiRequest>;
  running: boolean;
  current?: string;
  delay: number;
  stopOnFailure: boolean;
  onSteps: (steps: Step[]) => void;
  onDelay: (seconds: number) => void;
  onStopOnFailure: (on: boolean) => void;
  onOpen: (step: Step) => void;
  onRun: () => void;
  onStop: () => void;
}

export function Runner(p: Props) {
  const { steps, running } = p;
  const [dragged, setDragged] = useState<string>();
  const done = steps.filter((s) => s.result);
  const good = done.filter((s) => succeeded(s.result!)).length;
  const move = (from: number, to: number) => {
    if (from < 0 || to < 0 || to >= steps.length || from === to) return;
    const next = [...steps];
    next.splice(to, 0, ...next.splice(from, 1));
    p.onSteps(next);
  };

  return (
    <aside className="runner" aria-label="Run">
      <header>
        <h2>Run</h2>
        {running ? (
          <button type="button" className="danger" onClick={p.onStop}>
            <Icon name="stop" /> Stop
          </button>
        ) : (
          <button type="button" className="primary" disabled={!steps.length} onClick={p.onRun}>
            <Icon name="play" /> Run all
          </button>
        )}
      </header>
      {!steps.length ? (
        <p className="quiet">Add requests with the plus sign, in the order in which they should run. Put a login first: its token is used for the rest.</p>
      ) : (
        <>
          <div className="summary" aria-live="polite">
            <div className="bar">
              {steps.map((s) => (
                <i key={s.id} className={s.id === p.current ? 'now' : s.result ? (succeeded(s.result) ? 'good' : 'bad') : ''} />
              ))}
            </div>
            <p>{done.length ? `${good} passed, ${done.length - good} failed, ${steps.length - done.length} not run` : `${steps.length} ${steps.length === 1 ? 'request' : 'requests'}, not run yet`}</p>
          </div>
          <ol>
            {steps.map((s, i) => {
              const r = p.requests.get(s.requestId);
              if (!r) return null;
              const state = s.id === p.current ? 'now' : s.result ? (succeeded(s.result) ? 'good' : 'bad') : '';
              return (
                <li
                  key={s.id}
                  className={`${state} ${dragged === s.id ? 'dragged' : ''}`}
                  draggable={!running}
                  onDragStart={(e) => {
                    e.dataTransfer.effectAllowed = 'move';
                    setDragged(s.id);
                  }}
                  onDragEnd={() => setDragged(undefined)}
                  onDragOver={(e) => {
                    if (!dragged) return;
                    e.preventDefault();
                    move(steps.findIndex((x) => x.id === dragged), i);
                  }}
                >
                  <span className="mark">{state === 'good' ? <Icon name="check" /> : state === 'bad' ? <Icon name="close" /> : i + 1}</span>
                  <button type="button" className="open" onClick={() => p.onOpen(s)}>
                    <span>{r.name}</span>
                    <small>
                      <Method name={r.method} />
                      {state === 'now' ? ' running…' : s.result ? ` ${s.result.answer ? `${s.result.answer.status}, ${time(s.result.answer.ms)}` : s.result.error}` : ''}
                    </small>
                  </button>
                  {!running && (
                    <span className="actions">
                      <IconButton icon="up" label={`Move ${r.name} up`} disabled={!i} onClick={() => move(i, i - 1)} />
                      <IconButton icon="down" label={`Move ${r.name} down`} disabled={i === steps.length - 1} onClick={() => move(i, i + 1)} />
                      <IconButton icon="close" label={`Remove ${r.name} from the run`} onClick={() => p.onSteps(steps.filter((x) => x !== s))} />
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
        </>
      )}
      <footer>
        <label>
          Pause between requests
          <select value={p.delay} onChange={(e) => p.onDelay(Number(e.target.value))}>
            {[0, 0.5, 1, 2, 5].map((s) => (
              <option key={s} value={s}>
                {s ? `${s} s` : 'None'}
              </option>
            ))}
          </select>
        </label>
        <label>
          <input type="checkbox" checked={p.stopOnFailure} onChange={(e) => p.onStopOnFailure(e.target.checked)} />
          Stop at the first failure
        </label>
        {!!steps.length && !running && (
          <button type="button" onClick={() => p.onSteps([])}>
            Empty the list
          </button>
        )}
      </footer>
    </aside>
  );
}
