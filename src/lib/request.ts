import type { ApiRequest, Login, Outgoing, Row, Tokens } from './types';

/** Names that collections use for the tokens that this app finds by itself */
const BEARER = ['authtoken', 'auth_token', 'token', 'accesstoken', 'access_token', 'bearertoken', 'bearer_token'];
const XSRF = ['xsrf_token', 'xsrftoken', 'xsrf-token', 'csrf_token', 'csrftoken'];

export interface Built {
  request: Outgoing;
  /** Variables without a value */
  missing: string[];
}

/** Names of the parts of the path that need a value: id in /users/:id */
export const pathNames = (url: string): string[] => [...new Set([...url.split(/[?#]/)[0].matchAll(PATH_VARIABLE)].map((m) => m[1]))];

const PATH_VARIABLE = /(?<=\/):([a-z_][\w.-]*)(?=\/|$)/gi;

/** Adds what an answer of a server gave. The newest login is last. */
export function addLogin(logins: Login[], origin: string, found: Partial<Tokens>): Login[] {
  const old = logins.find((l) => l.origin === origin) ?? { origin, bearer: '', xsrf: '' };
  return [...logins.filter((l) => l !== old), { ...old, ...found }];
}

/** Puts the variables and tokens in. Throws an Error that a person can read. */
export function build(r: ApiRequest, variables: Row[], logins: Login[]): Built {
  let origin = '';
  // Who writes {{authToken}} asks for a token, also for one that another server gave, such as a login server
  const token = (kind: keyof Tokens) => logins.find((l) => l.origin === origin)?.[kind] || logins.findLast((l) => l[kind])?.[kind] || '';
  const missing = new Set<string>();
  const values = new Map(variables.filter((v) => v.on && v.key).map((v) => [v.key, v.value]));
  const lookup = (name: string): string | undefined => {
    const own = values.get(name);
    if (own) return own;
    if (BEARER.includes(name.toLowerCase())) return token('bearer');
    if (XSRF.includes(name.toLowerCase())) return token('xsrf');
    return own;
  };
  const fill = (text: string, depth = 0): string =>
    text.replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (_, name: string) => {
      const value = lookup(name);
      if (!value) missing.add(name);
      // A variable may contain others, but not without end
      return value ? (depth < 5 ? fill(value, depth + 1) : value) : '';
    });
  const used = (rows: Row[]) => rows.filter((x) => x.on && x.key.trim()).map((x) => [fill(x.key).trim(), fill(x.value)] as const);

  const [path, ...query] = r.url.trim().split(/(?=[?#])/);
  const filledPath = path.replace(PATH_VARIABLE, (_, name: string) => {
    const value = fill(r.pathVars?.find((v) => v.key === name)?.value ?? '');
    if (!value) throw new Error(`The path needs a value for :${name}. Fill it in under Path and query.`);
    return encodeURI(value).replace(/[?#]/g, encodeURIComponent);
  });
  let url = fill(filledPath + query.join(''));
  if (!url) throw new Error('Enter a URL first.');
  if (!/^[a-z][a-z\d+.-]*:\/\//i.test(url)) {
    if (url.startsWith('/')) throw new Error(`The URL has no server: ${url}. Is a variable such as baseUrl empty?`);
    url = `${/^(localhost|127\.|\[::1\])/.test(url) ? 'http' : 'https'}://${url}`;
  }
  const params = used(r.params).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`);
  if (params.length) url += (url.includes('?') ? '&' : '?') + params.join('&');
  try {
    origin = new URL(url).origin;
  } catch {
    // The server of this app explains what is wrong with it
  }

  // Tokens are added only for the server that gave them, and not to a request that must go without a login
  const own = r.autoToken === false ? undefined : logins.find((l) => l.origin === origin);
  let headers: [string, string][] = used(r.headers).map(([k, v]) => [k, k.toLowerCase() === 'authorization' ? encodeBasic(v) : v]);
  const has = (name: string) => headers.some(([k]) => k.toLowerCase() === name);
  const without = (name: string) => headers.filter(([k]) => k.toLowerCase() !== name);
  headers = headers.filter(([k, v]) => !(k.toLowerCase() === 'authorization' && /^(bearer)?\s*$/i.test(v)) && !(k.toLowerCase() === 'x-xsrf-token' && !v));
  if (own?.bearer && !has('authorization')) headers.push(['Authorization', `Bearer ${own.bearer}`]);
  if (own?.xsrf && !has('x-xsrf-token')) headers.push(['X-XSRF-TOKEN', own.xsrf]);

  let body: string | undefined;
  let type = '';
  if (r.bodyType === 'json' && r.body.trim()) {
    body = fill(r.body);
    type = 'application/json';
    try {
      JSON.parse(body);
    } catch (error) {
      if (missing.size) throw new Error(`The body is not valid JSON, because these variables have no value: ${[...missing].join(', ')}`);
      throw new Error(`The body is not valid JSON: ${(error as Error).message}`);
    }
  } else if (r.bodyType === 'text' && r.body) {
    body = fill(r.body);
    type = 'text/plain';
  } else if (r.bodyType === 'urlencoded') {
    body = new URLSearchParams(used(r.form).map(([k, v]) => [k, v])).toString();
    type = 'application/x-www-form-urlencoded';
  } else if (r.bodyType === 'form') {
    const boundary = `----api-automation-${crypto.randomUUID()}`;
    const name = (k: string) => k.replace(/"/g, '%22').replace(/\r?\n/g, '%0A');
    body = `${used(r.form)
      .map(([k, v]) => `--${boundary}\r\nContent-Disposition: form-data; name="${name(k)}"\r\n\r\n${v}\r\n`)
      .join('')}--${boundary}--\r\n`;
    // The boundary is new each time, so a header from the collection would be wrong
    headers = without('content-type');
    type = `multipart/form-data; boundary=${boundary}`;
  }
  if (type && !has('content-type')) headers.push(['Content-Type', type]);

  return { request: { method: r.method, url, headers, ...(body !== undefined && { body }), ...(r.autoToken === false && { cookies: false }) }, missing: [...missing] };
}

/** Turns `Basic user:password` into what servers expect. Encoded text has no colon. */
function encodeBasic(value: string): string {
  const login = value.match(/^Basic\s+(.*:.*)$/is)?.[1];
  return login === undefined ? value : `Basic ${btoa(String.fromCharCode(...new TextEncoder().encode(login)))}`;
}

/** Finds a login token and an XSRF token in an answer */
export function findTokens(headers: [string, string][], body: string): Partial<Tokens> {
  const found: Partial<Tokens> = {};
  try {
    const json = JSON.parse(body);
    for (const part of [json, json?.data]) {
      for (const key of ['token', 'access_token', 'accessToken']) {
        if (!found.bearer && typeof part?.[key] === 'string' && part[key]) found.bearer = part[key];
      }
    }
  } catch {
    // Not JSON, so no token
  }
  for (const [key, value] of headers) {
    const name = key.toLowerCase();
    if ((name === 'xsrf-token' || name === 'x-xsrf-token') && value) found.xsrf = value;
    const cookie = name === 'set-cookie' && value.match(/^XSRF-TOKEN=([^;]+)/i);
    if (cookie) {
      try {
        found.xsrf = decodeURIComponent(cookie[1]);
      } catch {
        found.xsrf = cookie[1];
      }
    }
  }
  return found;
}
