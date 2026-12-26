import { json } from '@codemirror/lang-json';
import CodeMirror, { EditorView } from '@uiw/react-codemirror';
import { type ReactNode, createContext, useContext, useEffect, useRef } from 'react';
import { type Row, row } from './lib/types';

export const Theme = createContext<'light' | 'dark'>('light');

const PATHS = {
  plus: 'M8 3v10M3 8h10',
  close: 'M4 4l8 8M12 4l-8 8',
  play: 'M5 3l8 5-8 5z',
  stop: 'M4 4h8v8H4z',
  up: 'M8 13V3M4 7l4-4 4 4',
  down: 'M8 3v10M4 9l4 4 4-4',
  chevron: 'M6 4l4 4-4 4',
  copy: 'M6 6h7v7H6zM10 6V3H3v7h3',
  trash: 'M3 5h10M6 5V3h4v2M4.5 5l.5 8h6l.5-8',
  check: 'M3 8.5l3.5 3.5L13 5',
  sun: 'M8 5.5a2.5 2.5 0 100 5 2.5 2.5 0 000-5zM8 1.5v1.5M8 13v1.5M1.5 8H3M13 8h1.5M3.4 3.4l1 1M11.6 11.6l1 1M12.6 3.4l-1 1M4.4 11.6l-1 1',
  moon: 'M13 9.5A5.5 5.5 0 016.5 3 5.5 5.5 0 1013 9.5z',
};

export const Icon = ({ name }: { name: keyof typeof PATHS }) => (
  <svg className="icon" viewBox="0 0 16 16" aria-hidden="true">
    <path d={PATHS[name]} />
  </svg>
);

export const IconButton = (p: { icon: keyof typeof PATHS; label: string; onClick: () => void; disabled?: boolean }) => (
  <button type="button" className="icon-button" aria-label={p.label} title={p.label} onClick={p.onClick} disabled={p.disabled}>
    <Icon name={p.icon} />
  </button>
);

export const Method = ({ name }: { name: string }) => <span className={`method m-${name.toLowerCase()}`}>{name === 'DELETE' ? 'DEL' : name.slice(0, 5)}</span>;

export function Tabs<T extends string>(p: { label: string; tabs: { id: T; name: string; count?: number }[]; value: T; onChange: (id: T) => void; children?: ReactNode }) {
  return (
    <div className="tabs">
      <div role="group" aria-label={p.label}>
        {p.tabs.map((t) => (
          <button key={t.id} type="button" aria-pressed={t.id === p.value} onClick={() => p.onChange(t.id)}>
            {t.name}
            {!!t.count && <small>{t.count}</small>}
          </button>
        ))}
      </div>
      {p.children}
    </div>
  );
}

/** Names and values, with an empty line at the end to add one */
export function Rows({ rows, onChange, label, secret }: { rows: Row[]; onChange: (rows: Row[]) => void; label: string; secret?: (key: string) => boolean }) {
  const spare = useRef(row());
  if (rows.some((r) => r.id === spare.current.id)) spare.current = row();
  const set = (id: string, change: Partial<Row>) =>
    onChange(id === spare.current.id ? [...rows, { ...spare.current, ...change }] : rows.map((r) => (r.id === id ? { ...r, ...change } : r)));
  return (
    <div className="rows">
      {[...rows, spare.current].map((r, i) => {
        const last = i === rows.length;
        const name = r.key || `line ${i + 1}`;
        return (
          <div key={r.id} className={r.on ? '' : 'off'}>
            <input type="checkbox" checked={r.on} disabled={last} aria-label={`Use ${name}`} onChange={(e) => set(r.id, { on: e.target.checked })} />
            <input value={r.key} placeholder={last ? `Add ${label}` : 'Name'} aria-label={`Name, ${label} ${i + 1}`} spellCheck={false} onChange={(e) => set(r.id, { key: e.target.value })} />
            <input
              value={r.value}
              placeholder="Value"
              type={secret?.(r.key) ? 'password' : 'text'}
              autoComplete="off"
              aria-label={`Value of ${name}`}
              spellCheck={false}
              onChange={(e) => set(r.id, { value: e.target.value })}
            />
            {last ? <span /> : <IconButton icon="close" label={`Remove ${name}`} onClick={() => onChange(rows.filter((x) => x.id !== r.id))} />}
          </div>
        );
      })}
    </div>
  );
}

const jsonExtensions = [json(), EditorView.lineWrapping];
const textExtensions = [EditorView.lineWrapping];

export function Code({ value, onChange, language, label }: { value: string; onChange?: (value: string) => void; language: 'json' | 'text'; label: string }) {
  const theme = useContext(Theme);
  return (
    <CodeMirror
      className="code"
      value={value}
      theme={theme}
      height="100%"
      readOnly={!onChange}
      extensions={language === 'json' ? jsonExtensions : textExtensions}
      basicSetup={{ highlightActiveLine: !!onChange, highlightActiveLineGutter: false }}
      onChange={onChange}
      aria-label={label}
    />
  );
}

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog ref={ref} aria-label={title} onCancel={(e) => (e.preventDefault(), onClose())} onMouseDown={(e) => e.target === ref.current && onClose()}>
      <div>
        <header>
          <h2>{title}</h2>
          <IconButton icon="close" label="Close" onClick={onClose} />
        </header>
        {children}
      </div>
    </dialog>
  );
}
