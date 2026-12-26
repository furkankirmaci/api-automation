import { type ApiRequest, type BodyType, type Collection, type Row, newId, row } from './types';

type Json = Record<string, any>;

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
  const names = new Set<string>();

  const walk = (items: Json[], folders: string[], auth: Json | undefined) => {
    for (const item of items) {
      if (item?.event?.some((e: Json) => e?.script?.exec?.join?.('').trim())) warnings.add('Scripts are not run.');
      if (Array.isArray(item?.item)) {
        walk(item.item, [...folders, String(item.name ?? 'Folder')], item.auth ?? auth);
      } else if (item?.request) {
        const request = readRequest(item, folders, auth, warnings);
        const base = request.name;
        const taken = () => names.has([...folders, request.name].join('\n'));
        for (let n = 2; taken(); n++) request.name = `${base} (${n})`;
        names.add([...folders, request.name].join('\n'));
        requests.push(request);
      }
    }
  };
  walk(data.item, [], data.auth);
  if (!requests.length) throw new Error('This collection has no requests.');

  const variables = rows(data.variable);
  return { collection: { name: String(data.info?.name ?? 'Collection'), requests, variables }, warnings: [...warnings] };
}

function readRequest(item: Json, folders: string[], inherited: Json | undefined, warnings: Set<string>): ApiRequest {
  const r: Json = typeof item.request === 'string' ? { url: item.request } : item.request;
  const raw = typeof r.url === 'string' ? r.url : (r.url?.raw ?? joinUrl(r.url));
  const { url, params } = splitQuery(raw);
  const query = Array.isArray(r.url?.query) ? rows(r.url.query) : params;
  const headers = Array.isArray(r.header) ? rows(r.header) : [];

  const auth = r.auth === null ? undefined : (r.auth ?? inherited);
  const field = (kind: string, key: string): string => {
    const list = auth?.[kind];
    const value = Array.isArray(list) ? list.find((x: Json) => x.key === key)?.value : list?.[key];
    return value == null ? '' : String(value);
  };
  const has = (name: string) => headers.some((h) => h.key.toLowerCase() === name.toLowerCase());
  if (auth?.type === 'bearer') {
    if (!has('Authorization')) headers.push(row('Authorization', `Bearer ${field('bearer', 'token')}`));
  } else if (auth?.type === 'apikey') {
    const key = row(field('apikey', 'key'), field('apikey', 'value'));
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
    if (b.formdata?.some((x: Json) => x.type === 'file')) warnings.add('File fields in forms are left out.');
    form = rows(b.formdata?.filter((x: Json) => x.type !== 'file'));
  } else if (b?.mode === 'graphql') {
    bodyType = 'json';
    let variables = {};
    try {
      variables = JSON.parse(b.graphql?.variables || '{}');
    } catch {
      warnings.add('GraphQL variables that are not JSON are left out.');
    }
    body = JSON.stringify({ query: b.graphql?.query ?? '', variables }, null, 2);
  } else if (b?.mode === 'file') {
    warnings.add('Files as a body are left out.');
  }

  const method = String(r.method ?? 'GET').toUpperCase();
  return { id: newId(), name: String(item.name ?? url), folders, method, url: pathVariables(url, r.url), headers, params: query, bodyType, body, form };
}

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

/** Postman writes path variables as /users/:id */
function pathVariables(text: string, url: Json | undefined): string {
  for (const v of Array.isArray(url?.variable) ? url.variable : []) {
    if (v?.key && v.value) text = text.replace(new RegExp(`/:${v.key.replace(/\W/g, '\\$&')}(?=/|$)`), () => `/${v.value}`);
  }
  return text;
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

/** Writes format 2.1, with all edits */
export function exportCollection(c: Collection): string {
  const pairs = (list: Row[]) => list.filter((r) => r.key).map(({ key, value, on }) => ({ key, value, ...(on ? {} : { disabled: true }) }));
  const root: Json[] = [];
  for (const r of c.requests) {
    let level = root;
    for (const name of r.folders) {
      let folder = level.find((x) => x.item && x.name === name);
      if (!folder) level.push((folder = { name, item: [] }));
      level = folder.item;
    }
    const query = pairs(r.params);
    const shown = r.params.filter((p) => p.on && p.key).map((p) => `${encode(p.key)}=${encode(p.value)}`);
    const [, protocol, host = '', path = ''] = r.url.match(/^(?:(\w+):\/\/)?([^/]*)\/?(.*)$/) ?? [];
    const body: Json | undefined =
      r.bodyType === 'json' || r.bodyType === 'text'
        ? { mode: 'raw', raw: r.body, options: { raw: { language: r.bodyType } } }
        : r.bodyType === 'urlencoded'
          ? { mode: 'urlencoded', urlencoded: pairs(r.form) }
          : r.bodyType === 'form'
            ? { mode: 'formdata', formdata: pairs(r.form).map((p) => ({ ...p, type: 'text' })) }
            : undefined;
    level.push({
      name: r.name,
      request: {
        // The logins of folders are already in the headers
        auth: { type: 'noauth' },
        method: r.method,
        header: pairs(r.headers),
        ...(body && { body }),
        url: {
          raw: r.url + (shown.length ? `?${shown.join('&')}` : ''),
          ...(protocol && { protocol }),
          host: host.includes('{{') ? [host] : host.split('.'),
          path: path ? path.split('/') : [],
          ...(query.length && { query }),
        },
      },
      response: [],
    });
  }
  const schema = 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json';
  return JSON.stringify({ info: { name: c.name, schema }, item: root, variable: pairs(c.variables) }, null, 2);
}

/** Percent-encodes, but keeps {{variables}} readable */
export const encode = (text: string) =>
  text
    .split(/(\{\{[^}]+\}\})/)
    .map((part, i) => (i % 2 ? part : encodeURIComponent(part)))
    .join('');
