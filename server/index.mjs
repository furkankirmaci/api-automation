import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { CookieJar } from './cookies.mjs';
import { send } from './send.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };

/** The browser cannot call other servers freely, so the page asks this server to do it. */
export function createServer({ page }) {
  const jar = new CookieJar();
  return http.createServer(async (req, res) => {
    const json = (status, value) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(value));
    };
    try {
      if (!req.url.startsWith('/api/')) return await page(req, res);
      // Another website open in the same browser must not be able to send requests through this server.
      // The host check stops names that point to this computer, and the header cannot be set across sites.
      const host = (req.headers.host ?? '').replace(/:\d+$/, '');
      if (!['localhost', '127.0.0.1'].includes(host) || req.headers['x-api-automation'] !== '1') {
        return json(403, { error: 'Only the page of this app may do that' });
      }
      if (req.method !== 'POST') return json(405, { error: 'Use POST' });
      if (req.url === '/api/clear-cookies') {
        jar.clear();
        return json(200, {});
      }
      if (req.url !== '/api/send') return json(404, { error: 'Not found' });
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const request = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      try {
        json(200, await send(request, jar));
      } catch (error) {
        json(502, { error: error.message });
      }
    } catch (error) {
      if (!res.headersSent) json(500, { error: error.message });
      else res.end();
    }
  });
}

async function servePage(req, res) {
  const dist = path.join(ROOT, 'dist');
  const name = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const file = path.join(dist, name === '/' ? 'index.html' : name);
  const found = file.startsWith(dist + path.sep) ? await readFile(file).catch(() => null) : null;
  res.writeHead(found ? 200 : 404, { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream' });
  res.end(found ?? 'Not found');
}

async function main() {
  const port = Number(process.env.PORT ?? 4173);
  let page = servePage;
  if (process.argv.includes('--dev')) {
    const { createServer: vite } = await import('vite');
    const dev = await vite({ root: ROOT, server: { middlewareMode: true, hmr: { port: port + 1 } } });
    page = (req, res) => dev.middlewares(req, res);
  }
  const server = createServer({ page });
  server.on('error', (error) => {
    console.error(error.code === 'EADDRINUSE' ? `Port ${port} is in use. Set another one with PORT.` : error.message);
    process.exit(1);
  });
  // Only this computer can reach it
  server.listen(port, '127.0.0.1', () => {
    const url = `http://127.0.0.1:${port}`;
    console.log(`API Automation is open at ${url}. Stop it with Ctrl+C.`);
    if (process.argv.includes('--open')) open(url);
  });
}

function open(url) {
  const [command, args] =
    process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : [process.platform === 'darwin' ? 'open' : 'xdg-open', [url]];
  spawn(command, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
