import { useMemo, useState } from 'react';
import type { ApiRequest } from './lib/types';
import { Icon, IconButton, Method } from './ui';

interface Folder {
  name: string;
  path: string;
  folders: Folder[];
  requests: ApiRequest[];
  count: number;
}

function tree(requests: ApiRequest[]): Folder {
  const root: Folder = { name: '', path: '', folders: [], requests: [], count: 0 };
  for (const r of requests) {
    let at = root;
    at.count++;
    for (const name of r.folders) {
      let next = at.folders.find((f) => f.name === name);
      if (!next) at.folders.push((next = { name, path: `${at.path}\n${name}`, folders: [], requests: [], count: 0 }));
      at = next;
      at.count++;
    }
    at.requests.push(r);
  }
  return root;
}

interface Props {
  requests: ApiRequest[];
  selected?: string;
  onSelect: (id: string) => void;
  onQueue: (ids: string[]) => void;
  onNew: () => void;
}

export function Sidebar({ requests, selected, onSelect, onQueue, onNew }: Props) {
  const [search, setSearch] = useState('');
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const root = useMemo(
    () => tree(requests.filter((r) => words.every((w) => `${r.method} ${r.name} ${r.url} ${r.folders.join(' ')}`.toLowerCase().includes(w)))),
    [requests, search],
  );
  const all = (f: Folder): string[] => [...f.folders.flatMap(all), ...f.requests.map((r) => r.id)];
  const toggle = (path: string) => {
    const next = new Set(closed);
    if (!next.delete(path)) next.add(path);
    setClosed(next);
  };

  const list = (f: Folder) => (
    <ul>
      {f.folders.map((sub) => {
        const open = !!words.length || !closed.has(sub.path);
        return (
          <li key={sub.path}>
            <div className="line folder">
              <button type="button" aria-expanded={open} onClick={() => toggle(sub.path)}>
                <Icon name="chevron" />
                <span>{sub.name}</span>
                <small>{sub.count}</small>
              </button>
              <IconButton icon="plus" label={`Add all of ${sub.name} to the run`} onClick={() => onQueue(all(sub))} />
            </div>
            {open && list(sub)}
          </li>
        );
      })}
      {f.requests.map((r) => (
        <li key={r.id}>
          <div className="line">
            <button type="button" aria-current={r.id === selected} onClick={() => onSelect(r.id)} title={r.name}>
              <Method name={r.method} />
              <span>{r.name}</span>
            </button>
            <IconButton icon="plus" label={`Add ${r.name} to the run`} onClick={() => onQueue([r.id])} />
          </div>
        </li>
      ))}
    </ul>
  );

  return (
    <nav className="sidebar" aria-label="Requests">
      <div className="search">
        <input type="search" placeholder="Search requests" aria-label="Search requests" value={search} onChange={(e) => setSearch(e.target.value)} />
        <IconButton icon="plus" label="New request" onClick={onNew} />
      </div>
      <div className="tree">{root.count ? list(root) : <p className="quiet">No request matches.</p>}</div>
    </nav>
  );
}
