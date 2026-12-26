import http from 'node:http';
import type { AddressInfo } from 'node:net';
import zlib from 'node:zlib';
import { after, before, it } from 'node:test';
import { expect } from 'expect';
// @ts-expect-error plain JavaScript
import { CookieJar } from '../server/cookies.mjs';
// @ts-expect-error plain JavaScript
import { createServer } from '../server/index.mjs';
// @ts-expect-error plain JavaScript
import { send } from '../server/send.mjs';

const listen = async (s: http.Server) => {
  await new Promise<void>((done) => s.listen(0, '127.0.0.1', done));
  return `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
};
let other = '';
const echo: http.RequestListener = async (req, res) => {
  const url = new URL(req.url!, 'http://x');
  let body = '';
  for await (const chunk of req) body += chunk;
  if (url.pathname === '/away') return void res.writeHead(302, { Location: `${other}/echo` }).end();
  if (url.pathname === '/post') return void res.writeHead(302, { Location: '/echo' }).end();
  if (url.pathname === '/enter') return void res.writeHead(302, { Location: '/echo', 'Set-Cookie': 'in=1; Path=/' }).end();
  if (url.pathname === '/keep') return void res.writeHead(307, { Location: '/echo' }).end();
  if (url.pathname === '/loop') return void res.writeHead(302, { Location: '/loop' }).end();
  if (url.pathname === '/slow') return;
  if (url.pathname === '/gzip') return void res.writeHead(200, { 'Content-Encoding': 'gzip' }).end(zlib.gzipSync('günaydın'));
  if (url.pathname === '/twice') return void res.end(JSON.stringify(req.rawHeaders.filter((_, i, all) => all[i - (i % 2)] === 'X-A')));
  if (url.pathname === '/data') return void res.writeHead(200, { 'Content-Type': url.searchParams.get('type')! }).end(Buffer.from(url.searchParams.get('hex')!, 'hex'));
  if (url.pathname === '/login') res.setHeader('Set-Cookie', ['s=1; Path=/; HttpOnly', 'evil=1; Domain=example.com']);
  res.end(JSON.stringify({ method: req.method, headers: req.headers, body }));
};
const servers = [http.createServer(echo), http.createServer(echo), createServer({ page: (_: unknown, res: http.ServerResponse) => res.end('page') })];
let base = '';
let app = '';
before(async () => {
  base = await listen(servers[0]);
  other = await listen(servers[1]);
  app = await listen(servers[2]);
});
after(() => servers.forEach((s) => (s.closeAllConnections(), s.close())));

const call = async (path: string, more = {}, jar = new CookieJar()) => {
  const answer = await send({ method: 'GET', url: base + path, ...more }, jar);
  return { ...answer, json: answer.body.startsWith('{') ? JSON.parse(answer.body) : undefined };
};

it('sends the method, headers and body', async () => {
  const { json, status } = await call('/echo', { method: 'DELETE', headers: { 'X-A': '1' }, body: 'ü' });
  expect([status, json.method, json.headers['x-a'], json.headers['content-length'], json.body]).toEqual([200, 'DELETE', '1', '2', 'ü']);
});
it('keeps cookies, and only for their own server', async () => {
  const jar = new CookieJar();
  await call('/login', {}, jar);
  expect((await call('/echo', {}, jar)).json.headers.cookie).toBe('s=1');
  expect(jar.header(new URL('http://example.com/'))).toBe('');
});
it('can leave the cookies out, but keeps new ones', async () => {
  const jar = new CookieJar();
  await call('/login', {}, jar);
  expect((await call('/echo', { cookies: false }, jar)).json.headers.cookie).toBeUndefined();
  const other = new CookieJar();
  await call('/login', { cookies: false }, other);
  expect((await call('/echo', {}, other)).json.headers.cookie).toBe('s=1');
  // A login that redirects needs its new cookie at once
  expect((await call('/enter', { cookies: false }, new CookieJar())).json.headers.cookie).toBe('in=1');
});
it('does not hand the login to another server on a redirect', async () => {
  const headers = { Authorization: 'Bearer x', 'X-A': '1' };
  const { json, redirects } = await call('/away', { headers });
  expect([json.headers.authorization, json.headers['x-a'], redirects.length]).toEqual([undefined, '1', 1]);
  expect((await call('/post', { headers })).json.headers.authorization).toBe('Bearer x');
});
it('follows redirects as browsers do', async () => {
  expect((await call('/post', { method: 'POST', body: 'b' })).json).toMatchObject({ method: 'GET', body: '' });
  expect((await call('/keep', { method: 'POST', body: 'b' })).json).toMatchObject({ method: 'POST', body: 'b' });
  await expect(call('/loop')).rejects.toThrow('redirects');
});
it('unpacks', async () => expect((await call('/gzip')).body).toBe('günaydın'));
it('sends a header twice', async () => {
  expect((await call('/twice', { headers: [['X-A', '1'], ['x-a', '2']] })).body).toBe('["X-A","1","X-A","2"]');
});
it('reads other charsets, and gives files in base64', async () => {
  const data = async (type: string, hex: string) => {
    const { body, binary } = await call(`/data?type=${encodeURIComponent(type)}&hex=${hex}`);
    return binary ?? `text:${body}`;
  };
  expect(await data('text/plain; charset=iso-8859-9', 'fefdf0')).toBe('text:şığ');
  expect(await data('text/plain', 'c59f')).toBe('text:ş');
  expect(await data('text/plain', 'e9')).toBe('text:é');
  expect(await data('text/plain; charset=nonsense', 'c59f')).toBe('text:ş');
  expect(await data('image/png', '89504e47')).toBe('iVBORw==');
  expect(await data('application/octet-stream', '00ff')).toBe('AP8=');
  expect(await data('application/octet-stream', '6869')).toBe('text:hi');
  expect(await data('application/pdf', '')).toBe('text:');
});
it('explains failures', async () => {
  await expect(call('/slow', { timeout: 100 })).rejects.toThrow('No answer within 0.1 seconds');
  await expect(send({ method: 'GET', url: 'http://127.0.0.1:1' }, new CookieJar())).rejects.toThrow('Is the server running');
  await expect(send({ method: 'GET', url: 'file:///etc/passwd' }, new CookieJar())).rejects.toThrow('http://');
  await expect(call('/echo', { headers: { a: 'b\nc' } })).rejects.toThrow('Invalid character');
});
it('lets only its own page send requests', async () => {
  const post = (headers: Record<string, string>) =>
    fetch(`${app}/api/send`, { method: 'POST', headers, body: JSON.stringify({ method: 'GET', url: `${base}/echo` }) }).then((r) => r.status);
  expect(await post({ 'X-Api-Automation': '1' })).toBe(200);
  expect(await post({})).toBe(403);
  const status = await new Promise((done) => {
    http.request(`${app}/api/send`, { method: 'POST', headers: { Host: 'evil.test', 'X-Api-Automation': '1' } }, (r) => done(r.statusCode)).end('{}');
  });
  expect(status).toBe(403);
});
