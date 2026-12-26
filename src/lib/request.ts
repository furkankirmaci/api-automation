import type { ApiRequest, Outgoing, Row, Tokens } from './types';

/** Names that collections use for the tokens that this app finds by itself */
const BEARER = ['authtoken', 'auth_token', 'token', 'accesstoken', 'access_token', 'bearertoken', 'bearer_token'];
const XSRF = ['xsrf_token', 'xsrftoken', 'xsrf-token', 'csrf_token', 'csrftoken'];

export interface Built {
  request: Outgoing;
  /** Variables without a value */
  missing: string[];
}

/** Puts the variables and tokens in. Throws an Error that a person can read. */
export function build(r: ApiRequest, variables: Row[], tokens: Tokens): Built {
  const missing = new Set<string>();
  const values = new Map(variables.filter((v) => v.on && v.key).map((v) => [v.key, v.value]));
  const lookup = (name: string): string | undefined => {
    const own = values.get(name);
    if (own) return own;
    if (BEARER.includes(name.toLowerCase())) return tokens.bearer;
    if (XSRF.includes(name.toLowerCase())) return tokens.xsrf;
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

  let url = fill(r.url.trim());
  if (!url) throw new Error('Enter a URL first.');
  if (!/^[a-z][a-z\d+.-]*:\/\//i.test(url)) {
    if (url.startsWith('/')) throw new Error(`The URL has no server: ${url}. Is a variable such as baseUrl empty?`);
    url = `${/^(localhost|127\.|\[::1\])/.test(url) ? 'http' : 'https'}://${url}`;
  }
  const query = used(r.params).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`);
  if (query.length) url += (url.includes('?') ? '&' : '?') + query.join('&');

  const headers: Record<string, string> = {};
  for (const [key, value] of used(r.headers)) headers[key] = value;
  const find = (name: string) => Object.keys(headers).find((k) => k.toLowerCase() === name);

  const authorization = find('authorization');
  if (!authorization || /^(bearer)?\s*$/i.test(headers[authorization])) {
    if (authorization) delete headers[authorization];
    if (tokens.bearer) headers.Authorization = `Bearer ${tokens.bearer}`;
  }
  const xsrf = find('x-xsrf-token');
  if (!xsrf || !headers[xsrf]) {
    if (xsrf) delete headers[xsrf];
    if (tokens.xsrf) headers['X-XSRF-TOKEN'] = tokens.xsrf;
  }

  let body: string | undefined;
  let type = '';
  if (r.bodyType === 'json' && r.body.trim()) {
    body = fill(r.body);
    type = 'application/json';
    try {
      JSON.parse(body);
    } catch (error) {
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
    const old = find('content-type');
    if (old) delete headers[old];
    type = `multipart/form-data; boundary=${boundary}`;
  }
  if (type && !find('content-type')) headers['Content-Type'] = type;

  return { request: { method: r.method, url, headers, ...(body !== undefined && { body }) }, missing: [...missing] };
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
