/** A small cookie jar, so that a login in one request counts for the next ones. */
export class CookieJar {
  #cookies = new Map();

  clear() {
    this.#cookies.clear();
  }

  store(url, lines) {
    for (const line of lines) {
      const [pair, ...attributes] = line.split(';').map((s) => s.trim());
      const at = pair.indexOf('=');
      if (at < 1) continue;
      const attr = Object.fromEntries(
        attributes.map((a) => {
          const i = a.indexOf('=');
          return i < 0 ? [a.toLowerCase(), true] : [a.slice(0, i).toLowerCase(), a.slice(i + 1)];
        }),
      );
      const asked = typeof attr.domain === 'string' ? attr.domain.replace(/^\./, '').toLowerCase() : '';
      // A server may only set cookies for its own domain
      if (asked && !within(url.hostname, asked)) continue;
      const cookie = {
        name: pair.slice(0, at),
        value: pair.slice(at + 1),
        domain: asked || url.hostname,
        hostOnly: !asked,
        path: typeof attr.path === 'string' && attr.path.startsWith('/') ? attr.path : defaultPath(url.pathname),
        secure: 'secure' in attr,
        expires: expiry(attr),
      };
      const key = [cookie.domain, cookie.path, cookie.name].join('\n');
      if (cookie.expires <= Date.now()) this.#cookies.delete(key);
      else this.#cookies.set(key, cookie);
    }
  }

  header(url) {
    return [...this.#cookies.values()]
      .filter(
        (c) =>
          c.expires > Date.now() &&
          (c.hostOnly ? url.hostname === c.domain : within(url.hostname, c.domain)) &&
          (url.pathname === c.path || url.pathname.startsWith(c.path.endsWith('/') ? c.path : `${c.path}/`)) &&
          (!c.secure || url.protocol === 'https:' || url.hostname === 'localhost'),
      )
      .sort((a, b) => b.path.length - a.path.length)
      .map((c) => `${c.name}=${c.value}`)
      .join('; ');
  }
}

const within = (host, domain) => host === domain || host.endsWith(`.${domain}`);

const defaultPath = (path) => path.slice(0, path.lastIndexOf('/')) || '/';

function expiry(attr) {
  if (/^-?\d+$/.test(attr['max-age'])) return Date.now() + Number(attr['max-age']) * 1000;
  const date = Date.parse(attr.expires);
  return Number.isNaN(date) ? Infinity : date;
}
