import type { Result } from './types';

const HIDDEN = '(hidden)';
const SECRET = /pass(word|wd|phrase|code)?$|^pwd$|secret|token$|api[-_]?key|authorization|credential|^cookie$|^set-cookie$|session|^sid$|^otp$|^pin$/i;

export const isSecret = (name: string) => SECRET.test(name);

/** Hides passwords and tokens, so that a log can be shared. What the app shows stays as it is. */
export function hideSecrets(results: Result[]): Result[] {
  // A secret that has a name in one place may stand without a name in another
  const values = new Set<string>();
  const hide = (value: string) => {
    for (const part of [value, value.replace(/^\w+ /, '')]) if (part.length >= 6) values.add(part);
    return HIDDEN;
  };

  const headers = (list: [string, string][]) =>
    list.map(([name, value]): [string, string] => {
      if (!isSecret(name) || !value) return [name, value];
      if (/^(set-)?cookie$/i.test(name)) {
        // The names of the cookies say what was sent
        const [first, ...rest] = value.split(/;\s*/);
        const pair = (text: string) => text.replace(/=(.*)$/s, (_, v: string) => `=${v && hide(v)}`);
        return [name, [pair(first), ...(/^cookie$/i.test(name) ? rest.map(pair) : rest)].join('; ')];
      }
      const scheme = value.match(/^(Bearer|Basic|Digest|Token) /i)?.[0] ?? '';
      return [name, scheme + hide(value)];
    });

  const walk = (x: unknown, name = ''): unknown => {
    if (Array.isArray(x)) return x.map((v) => walk(v, name));
    if (x && typeof x === 'object') return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, walk(v, k)]));
    return isSecret(name) && (typeof x === 'string' || typeof x === 'number') && x !== '' ? hide(String(x)) : x;
  };
  const pairs = (text: string) =>
    text.replace(/([?&]|^)([^=&?#\s]+)=([^&#\s]+)/g, (all, start: string, name: string, value: string) =>
      isSecret(plain(name)) ? `${start}${name}=${(hide(plain(value)), hide(value))}` : all,
    );
  const body = (text: string) => {
    try {
      return JSON.stringify(walk(JSON.parse(text)));
    } catch {
      // Not JSON: a form, or something else
    }
    if (/^--/.test(text)) return text.replace(/(name="([^"]*)"\r\n\r\n)([^]*?)(?=\r\n--)/g, (all, start: string, name: string, value: string) => (isSecret(name) && value ? start + hide(value) : all));
    if (/^\s*</.test(text)) return text.replace(/<([\w:.-]+)([^<>]*)>([^<]+)(?=<\/\1>)/g, (all, name: string, rest: string, value: string) => (isSecret(name) ? `<${name}${rest}>${hide(value)}` : all));
    return pairs(text);
  };

  const done = results.map((r) => ({
    ...r,
    sent: { ...r.sent, url: pairs(r.sent.url), headers: headers(r.sent.headers), ...(r.sent.body !== undefined && { body: body(r.sent.body) }) },
    ...(r.answer && { answer: { ...r.answer, headers: headers(r.answer.headers), body: body(r.answer.body) } }),
  }));
  const list = [...values].sort((a, b) => b.length - a.length);
  const clean = (text: string) => list.reduce((all, value) => all.replaceAll(value, HIDDEN), text);
  const cleanAll = (all: [string, string][]) => all.map(([k, v]): [string, string] => [k, clean(v)]);
  return done.map((r) => ({
    ...r,
    ...(r.error && { error: clean(r.error) }),
    sent: { ...r.sent, url: clean(r.sent.url), headers: cleanAll(r.sent.headers), ...(r.sent.body !== undefined && { body: clean(r.sent.body) }) },
    ...(r.answer && { answer: { ...r.answer, headers: cleanAll(r.answer.headers), body: clean(r.answer.body) } }),
  }));
}

function plain(text: string) {
  try {
    return decodeURIComponent(text.replace(/\+/g, ' '));
  } catch {
    return text;
  }
}
