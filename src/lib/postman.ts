import { type ApiRequest, type BodyType, type Collection, type Folder, type Json, type Row, newId, row } from './types';

export interface Imported {
  collection: Collection;
  /** Parts of the file that this app cannot use */
  warnings: string[];
}

/** Reads a Postman collection, format 2.0 or 2.1. Throws an Error that a person can read. */
export function importCollection(text: string): Imported {
  let file: Json;
  try {
    file = JSON.parse(text);
  } catch {
    throw new Error('This file is not JSON.');
  }
  // The Postman API wraps the collection
  const data: Json = file?.collection?.item ? file.collection : file;
  if (!Array.isArray(data?.item)) throw new Error('This file is not a Postman collection. Export one from Postman as Collection v2.1.');

  const warnings = new Set<string>();
  const requests: ApiRequest[] = [];
  const folders: Folder[] = [];
  const noteScripts = (x: Json) => {
    if (x?.event?.some?.((e: Json) => [e?.script?.exec ?? ''].flat().join('').trim())) warnings.add('Scripts are not run.');
  };

  const walk = (items: Json[], path: string[], auth: Json | undefined) => {
    // Folders and requests may share a name with each other, but not among themselves
    const names = { folder: new Set<string>(), request: new Set<string>() };
    const unique = (name: string, taken: Set<string>) => {
      let result = name;
      for (let n = 2; taken.has(result); n++) result = `${name} (${n})`;
      taken.add(result);
      return result;
    };
    for (const item of items) {
      noteScripts(item);
      if (Array.isArray(item?.item)) {
        const inner = [...path, unique(String(item.name ?? 'Folder'), names.folder)];
        const { item: children, ...source } = item;
        folders.push({ path: inner, after: requests.at(-1)?.id, source });
        walk(children, inner, item.auth ?? auth);
      } else if (item?.request) {
        const request = readRequest(item, path, auth, warnings);
        requests.push({ ...request, name: unique(request.name, names.request), source: item });
      }
    }
  };
  noteScripts(data);
  walk(data.item, [], data.auth);
  if (!requests.length) throw new Error('This collection has no requests.');

  const { item: _, ...source } = data;
  const collection = { name: String(data.info?.name ?? 'Collection'), requests, variables: rows(data.variable), version: VERSION, source, folders };
  return { collection, warnings: [...warnings] };
}

const VERSION = 2;

/** Adds what an earlier version of the app did not read from the file: user names and passwords of Basic logins */
export function upgrade(c: Collection): Collection {
  if (c.version === VERSION) return c;
  const requests = c.requests.map((r) => {
    if (!r.source || r.headers.some((h) => h.key.toLowerCase() === 'authorization')) return r;
    const login = readRequest(r.source, r.folders, loginAround(c, r.folders)).headers.find((h) => h.fromAuth && /^Basic /.test(h.value));
    return login ? { ...r, headers: [...r.headers, login] } : r;
  });
  return { ...c, requests, version: VERSION };
}

const folderAt = (c: Collection, path: string[]) => c.folders?.find((f) => f.path.length === path.length && f.path.every((x, i) => x === path[i]))?.source;

/** The login settings of the innermost folder that has some, or else of the collection */
function loginAround(c: Collection, path: string[]): Json | undefined {
  let auth: Json | undefined = c.source?.auth;
  path.forEach((_, i) => (auth = folderAt(c, path.slice(0, i + 1))?.auth ?? auth));
  return auth;
}

const requestOf = (item: Json): Json => (typeof item.request === 'string' ? { url: item.request } : item.request);

/** The login settings that count for a request: its own, or those of the folder around it */
const authOf = (r: Json, inherited: Json | undefined): Json | undefined => (r.auth === null ? undefined : (r.auth ?? inherited));

function readRequest(item: Json, folders: string[], inherited: Json | undefined, warnings = new Set<string>()): ApiRequest {
  const r = requestOf(item);
  const raw = typeof r.url === 'string' ? r.url : (r.url?.raw ?? joinUrl(r.url));
  const { url, params } = splitQuery(raw);
  const query = Array.isArray(r.url?.query) ? rows(r.url.query) : params;
  const headers = Array.isArray(r.header) ? rows(r.header) : [];

  const auth = authOf(r, inherited);
  const field = (kind: string, key: string): string => {
    const list = auth?.[kind];
    const value = Array.isArray(list) ? list.find((x: Json) => x.key === key)?.value : list?.[key];
    return value == null ? '' : String(value);
  };
  const has = (name: string) => headers.some((h) => h.key.toLowerCase() === name.toLowerCase());
  if (auth?.type === 'bearer') {
    if (!has('Authorization')) headers.push({ ...row('Authorization', `Bearer ${field('bearer', 'token')}`), fromAuth: true });
  } else if (auth?.type === 'basic') {
    // It is encoded when it is sent, because it may contain variables
    if (!has('Authorization')) headers.push({ ...row('Authorization', `Basic ${field('basic', 'username')}:${field('basic', 'password')}`), fromAuth: true });
  } else if (auth?.type === 'apikey') {
    const key = { ...row(field('apikey', 'key'), field('apikey', 'value')), fromAuth: true };
    if (field('apikey', 'in') === 'query') query.push(key);
    else if (!has(key.key)) headers.push(key);
  } else if (auth?.type && auth.type !== 'noauth') {
    warnings.add(`The login type "${auth.type}" is not supported. Set the Authorization header yourself.`);
  }

  let bodyType: BodyType = 'none';
  let body = '';
  let form: Row[] = [];
  const b: Json | undefined = r.body?.disabled ? undefined : r.body;
  if (b?.mode === 'raw' && b.raw) {
    body = String(b.raw);
    const typed = headers.find((h) => h.key.toLowerCase() === 'content-type')?.value ?? '';
    const language = b.options?.raw?.language;
    bodyType = language === 'json' || /json/i.test(typed) || (!language && !typed && /^\s*[[{]/.test(body)) ? 'json' : 'text';
  } else if (b?.mode === 'urlencoded') {
    bodyType = 'urlencoded';
    form = rows(b.urlencoded);
  } else if (b?.mode === 'formdata') {
    bodyType = 'form';
    if (b.formdata?.some(isFile)) warnings.add('Files in forms are not sent.');
    form = rows(b.formdata?.filter((x: Json) => !isFile(x)));
  } else if (b?.mode === 'graphql') {
    bodyType = 'json';
    let variables = {};
    try {
      variables = JSON.parse(b.graphql?.variables || '{}');
    } catch {
      warnings.add('GraphQL variables that are not JSON are not sent.');
    }
    body = JSON.stringify({ query: b.graphql?.query ?? '', variables }, null, 2);
  } else if (b?.mode === 'file') {
    warnings.add('Files as a body are not sent.');
  }

  return {
    id: newId(),
    name: String(item.name ?? url),
    folders,
    method: String(r.method ?? 'GET').toUpperCase(),
    url,
    headers,
    params: query,
    bodyType,
    body,
    form,
    pathVars: rows(r.url?.variable),
    autoToken: auth?.type !== 'noauth',
  };
}

const isFile = (x: Json) => x?.type === 'file';

const rows = (list: unknown): Row[] =>
  Array.isArray(list)
    ? list
        .filter((x) => x?.key != null || x?.id != null)
        .map((x) => row(String(x.key ?? x.id), x.value == null ? '' : String(x.value), !x.disabled && x.enabled !== false))
    : [];

function joinUrl(url: Json | undefined): string {
  if (!url) return '';
  const join = (x: unknown, by: string) =>
    Array.isArray(x) ? x.map((p) => (typeof p === 'string' ? p : p?.value)).join(by) : String(x ?? '');
  const path = join(url.path, '/').replace(/^\//, '');
  return `${url.protocol ? `${url.protocol}://` : ''}${join(url.host, '.')}${url.port ? `:${url.port}` : ''}${path && `/${path}`}`;
}

export function splitQuery(raw: string): { url: string; params: Row[] } {
  const at = raw.indexOf('?');
  if (at < 0) return { url: raw, params: [] };
  const params = raw
    .slice(at + 1)
    .replace(/#.*$/, '')
    .split('&')
    .filter(Boolean)
    .map((pair) => {
      const i = pair.indexOf('=');
      return i < 0 ? row(decode(pair)) : row(decode(pair.slice(0, i)), decode(pair.slice(i + 1)));
    });
  return { url: raw.slice(0, at), params };
}

function decode(text: string): string {
  try {
    return decodeURIComponent(text.replace(/\+/g, ' '));
  } catch {
    return text;
  }
}

/** Writes format 2.1 with all edits. What was not edited stays as it was in the imported file. */
export function exportCollection(c: Collection): string {
  const root: Json[] = [];
  const open = (path: string[]) => {
    let level = root;
    path.forEach((name, i) => {
      let folder = level.find((x) => x.item && x.name === name);
      if (!folder) level.push((folder = { ...withAuth(folderAt(c, path.slice(0, i + 1))), name, item: [] }));
      level = folder.item;
    });
    return level;
  };
  // This also puts folders without a request in their place
  const openAfter = (id?: string) => c.folders?.filter((f) => f.after === id).forEach((f) => open(f.path));
  openAfter();
  for (const r of c.requests) {
    open(r.folders).push(writeRequest(r, loginAround(c, r.folders)));
    openAfter(r.id);
  }
  // Folders whose request was deleted
  for (const f of c.folders ?? []) open(f.path);

  const schema = 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json';
  const variable = writeRows(c.variables, c.source?.variable);
  return JSON.stringify({ ...withAuth(c.source), info: { ...c.source?.info, name: c.name, schema }, item: root, variable }, null, 2);
}

/** Format 2.0 writes login settings as an object, 2.1 as a list */
function withAuth<T extends Json | undefined>(x: T): T {
  const settings = x?.auth?.[x.auth.type];
  if (!settings || Array.isArray(settings)) return x;
  const list = Object.entries(settings).map(([key, value]) => ({ key, value, type: typeof value === 'string' ? 'string' : 'any' }));
  return { ...x, auth: { ...x.auth, [x.auth.type]: list } };
}

const values = (list: Row[] = []) => JSON.stringify(list.map((r) => [r.key, r.value, r.on]));

/** Takes descriptions and the like over from the rows with the same names in the file */
function writeRows(list: Row[], source: unknown): Json[] {
  const rest: Json[] = Array.isArray(source) ? [...source] : [];
  return list
    .filter((r) => r.key)
    .map(({ key, value, on }) => {
      const at = rest.findIndex((x) => (x?.key ?? x?.id) === key);
      const { disabled: _, enabled: __, ...old } = at < 0 ? {} : rest.splice(at, 1)[0];
      return { ...old, key, value, ...(on ? {} : { disabled: true }) };
    });
}

function writeRequest(r: ApiRequest, inherited: Json | undefined): Json {
  const source: Json = r.source ? requestOf(r.source) : {};
  const before = r.source && readRequest(r.source, r.folders, inherited);

  // A header or parameter that came from the login settings goes back there, unless it was edited
  const login = (x?: ApiRequest) => [...(x?.headers ?? []), ...(x?.params ?? [])].filter((h) => h.fromAuth);
  const sameLogin = !!before && values(login(r)) === values(login(before));
  const own = (list: Row[]) => (sameLogin ? list.filter((h) => !h.fromAuth) : list);
  const headers = own(r.headers);
  const params = own(r.params);

  const type = authOf(source, inherited)?.type;
  const known = !type || ['bearer', 'basic', 'apikey', 'noauth'].includes(type);
  let auth: Json | undefined;
  if (!known || (sameLogin && r.autoToken === before.autoToken)) auth = source.auth;
  else if (r.autoToken === false || (type && type !== 'noauth')) auth = { type: 'noauth' };

  const sameUrl = before && r.url === before.url && values(params) === values(own(before.params)) && values(r.pathVars) === values(before.pathVars);
  const sameHeaders = before && values(headers) === values(own(before.headers));
  const sameBody = before && r.bodyType === before.bodyType && r.body === before.body && values(r.form) === values(before.form);

  const { auth: _, body: __, ...rest } = source;
  const body = sameBody ? source.body : writeBody(r, source.body);
  return {
    response: [],
    ...r.source,
    name: r.name,
    request: withAuth({
      ...rest,
      ...(auth !== undefined && { auth }),
      method: r.method,
      header: sameHeaders && source.header ? source.header : writeRows(headers, source.header),
      ...(body && { body }),
      url: sameUrl ? source.url : writeUrl(r, params, source.url),
    }),
  };
}

function writeBody(r: ApiRequest, source: Json | undefined): Json | undefined {
  if (r.bodyType === 'json' || r.bodyType === 'text') return { mode: 'raw', raw: r.body, options: { raw: { language: r.bodyType } } };
  if (r.bodyType === 'urlencoded') return { mode: 'urlencoded', urlencoded: writeRows(r.form, source?.urlencoded) };
  if (r.bodyType === 'form') {
    const old: Json[] = source?.formdata ?? [];
    const text = writeRows(r.form, old.filter((x) => !isFile(x))).map((x) => ({ type: 'text', ...x }));
    return { mode: 'formdata', formdata: [...text, ...old.filter(isFile)] };
  }
  return undefined;
}

function writeUrl(r: ApiRequest, params: Row[], source: unknown): Json {
  const old = (typeof source === 'object' && source ? source : {}) as Json;
  const query = writeRows(params, old.query);
  const variable = writeRows(r.pathVars ?? [], old.variable);
  const shown = params.filter((p) => p.on && p.key).map((p) => `${encode(p.key)}=${encode(p.value)}`);
  const [, protocol, host = '', path = ''] = r.url.match(/^(?:(\w+):\/\/)?([^/]*)\/?(.*)$/) ?? [];
  return {
    raw: r.url + (shown.length ? `?${shown.join('&')}` : ''),
    ...(protocol && { protocol }),
    host: host.includes('{{') ? [host] : host.split('.'),
    path: path ? path.split('/') : [],
    ...(query.length && { query }),
    ...(variable.length && { variable }),
  };
}

/** Percent-encodes, but keeps {{variables}} readable */
export const encode = (text: string) =>
  text
    .split(/(\{\{[^}]+\}\})/)
    .map((part, i) => (i % 2 ? part : encodeURIComponent(part)))
    .join('');
