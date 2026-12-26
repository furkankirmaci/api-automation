import http from 'node:http';
import https from 'node:https';
import zlib from 'node:zlib';
import { CookieJar } from './cookies.mjs';
import { readBody } from './text.mjs';

const MAX_BODY = 20 * 1024 * 1024;
const MAX_REDIRECTS = 10;
const DECODERS = { gzip: zlib.gunzipSync, 'x-gzip': zlib.gunzipSync, deflate: zlib.inflateSync, br: zlib.brotliDecompressSync };

/** Sends one request, follows redirects and keeps cookies. Throws an Error that a person can read. */
export async function send({ method, url, headers = {}, body, verifyTls = false, timeout = 30_000, cookies = true }, jar) {
  const started = performance.now();
  const signal = AbortSignal.timeout(timeout);
  let target = parse(url);
  headers = group(headers);
  const redirects = [];
  // Without the cookies from before. Those that this request gets count for its redirects, and later.
  const jars = cookies ? [jar] : [new CookieJar(), jar];
  for (;;) {
    const res = await once({ method, target, headers, body, verifyTls, signal, timeout }, jars);
    const location = res.headers.location;
    if (![301, 302, 303, 307, 308].includes(res.status) || !location) {
      return { ...res, headers: res.list, list: undefined, url: target.href, redirects, ms: Math.round(performance.now() - started) };
    }
    if (redirects.length === MAX_REDIRECTS) throw new Error(`More than ${MAX_REDIRECTS} redirects`);
    redirects.push({ status: res.status, url: target.href });
    const next = parse(new URL(location, target).href);
    // Never hand the login of one server to another
    if (next.origin !== target.origin) drop(headers, ['authorization', 'cookie', 'x-xsrf-token']);
    if (res.status === 303 || (res.status < 303 && method === 'POST')) {
      if (method !== 'HEAD') method = 'GET';
      body = undefined;
      drop(headers, ['content-type', 'content-length']);
    }
    target = next;
  }
}

function parse(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(`Not a valid URL: ${url || '(empty)'}`);
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('The URL must start with http:// or https://');
  return parsed;
}

/** Takes an object, or a list of pairs in which a name may occur more than once */
function group(headers) {
  const result = {};
  for (const [name, value] of Array.isArray(headers) ? headers : Object.entries(headers)) {
    const key = Object.keys(result).find((k) => k.toLowerCase() === name.toLowerCase());
    if (key) result[key] = [result[key], value].flat();
    else result[name] = value;
  }
  return result;
}

function drop(headers, names) {
  for (const key of Object.keys(headers)) if (names.includes(key.toLowerCase())) delete headers[key];
}

function once({ method, target, headers, body, verifyTls, signal, timeout }, jars) {
  return new Promise((resolve, reject) => {
    const has = (name) => Object.keys(headers).some((k) => k.toLowerCase() === name);
    const all = { ...headers };
    if (!has('accept')) all.Accept = '*/*';
    if (!has('accept-encoding')) all['Accept-Encoding'] = 'gzip, deflate, br';
    if (!has('user-agent')) all['User-Agent'] = 'api-automation/2';
    const cookies = jars[0].header(target);
    if (cookies && !has('cookie')) all.Cookie = cookies;
    if (body !== undefined && !has('content-length')) all['Content-Length'] = Buffer.byteLength(body);

    const fail = (error) => reject(new Error(explain(error, target, timeout)));
    let req;
    try {
      req = (target.protocol === 'https:' ? https : http).request(
        target,
        { method, headers: all, signal, rejectUnauthorized: verifyTls },
        (res) => {
          const chunks = [];
          let size = 0;
          res.on('error', fail);
          res.on('data', (chunk) => {
            size += chunk.length;
            if (size > MAX_BODY) req.destroy(new Error('The response is larger than 20 MB'));
            else chunks.push(chunk);
          });
          res.on('end', () => {
            for (const jar of jars) jar.store(target, res.headers['set-cookie'] ?? []);
            const list = [];
            for (let i = 0; i < res.rawHeaders.length; i += 2) list.push([res.rawHeaders[i], res.rawHeaders[i + 1]]);
            resolve({
              status: res.statusCode,
              statusText: res.statusMessage,
              headers: res.headers,
              list,
              size,
              ...readBody(decode(Buffer.concat(chunks), res.headers['content-encoding']), res.headers['content-type']),
            });
          });
        },
      );
    } catch (error) {
      return fail(error); // such as a header with a line break
    }
    req.on('error', fail);
    req.end(body);
  });
}

function decode(buffer, encoding = '') {
  const decoder = DECODERS[encoding.trim().toLowerCase()];
  if (!decoder || !buffer.length) return buffer;
  try {
    return decoder(buffer, { maxOutputLength: MAX_BODY });
  } catch {
    throw new Error(`The response could not be unpacked (${encoding}), or is larger than 20 MB`);
  }
}

function explain(error, target, timeout) {
  if (error.name === 'AbortError' || error.name === 'TimeoutError') return `No answer within ${timeout / 1000} seconds`;
  if (error.code === 'ECONNREFUSED') return `Nothing answers at ${target.host}. Is the server running?`;
  if (error.code === 'ENOTFOUND') return `There is no server called ${target.hostname}`;
  if (error.code === 'ECONNRESET') return `${target.host} closed the connection`;
  if (/CERT|SELF_SIGNED|SIGNATURE/.test(error.code ?? '')) return `The certificate of ${target.host} is not trusted (${error.code})`;
  return error.message || String(error.code);
}
