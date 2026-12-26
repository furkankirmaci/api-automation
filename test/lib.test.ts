import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { expect } from 'expect';
import { toText } from '../src/lib/log';
import { exportCollection, importCollection, splitQuery, upgrade } from '../src/lib/postman';
import { addLogin, build, findTokens } from '../src/lib/request';
import { type ApiRequest, type Json, type Login, type Result, row } from '../src/lib/types';

const none: Login[] = [];
const request = (over: Partial<ApiRequest> = {}): ApiRequest => ({
  id: '1', name: 'r', folders: [], method: 'GET', url: 'http://x.test/a', headers: [], params: [], bodyType: 'none', body: '', form: [], ...over,
});
const load = (item: unknown[], more = {}) => importCollection(JSON.stringify({ info: { name: 'c' }, item, ...more }));
const plain = (r: ApiRequest) => JSON.parse(JSON.stringify(r, (k, v) => (['id', 'source', 'pathVars', 'autoToken'].includes(k) ? undefined : v)));
const exported = (c: Parameters<typeof exportCollection>[0]): Json => JSON.parse(exportCollection(c));

describe('import', () => {
  it('reads the demo collection', () => {
    const { collection: c, warnings } = importCollection(readFileSync('demo/collection.json', 'utf8'));
    expect(warnings).toEqual([]);
    expect(c.requests).toHaveLength(10);
    const users = c.requests.find((r) => r.name === 'Get All Users')!;
    expect(users.url).toBe('{{baseUrl}}/api/users');
    expect(users.folders).toEqual(['User Management']);
    expect(users.params.map((p) => [p.key, p.value])).toEqual([['page', '1'], ['limit', '10']]);
  });
  it('keeps nested folders, requests outside of folders and duplicates', () => {
    const r = { name: 'Login', request: { url: 'http://x' } };
    const { collection: c } = load([r, { name: 'A', item: [{ name: 'B', item: [r, r, r] }] }]);
    expect(c.requests.map((x) => [...x.folders, x.name].join('/'))).toEqual(['Login', 'A/B/Login', 'A/B/Login (2)', 'A/B/Login (3)']);
  });
  it('leaves disabled rows off', () => {
    const header = [{ key: 'a', value: '1', disabled: true }, { key: 'b', value: '2' }];
    expect(load([{ name: 'r', request: { url: 'http://x', header } }]).collection.requests[0].headers.map((h) => h.on)).toEqual([false, true]);
  });
  it('takes the login of the folder, unless the request has its own', () => {
    const bearer = (token: string) => ({ type: 'bearer', bearer: [{ key: 'token', value: token }] });
    const { collection: c } = load(
      [{ name: 'F', auth: bearer('folder'), item: [{ name: 'a', request: { url: 'x' } }, { name: 'b', request: { url: 'x', auth: { type: 'noauth' } } }] }, { name: 'c', request: { url: 'x' } }],
      { auth: bearer('all') },
    );
    expect(c.requests.map((r) => r.headers[0]?.value)).toEqual(['Bearer folder', undefined, 'Bearer all']);
  });
  it('says what it cannot use', () => {
    const { warnings } = load([{ name: 'r', event: [{ script: { exec: ['x()'] } }], request: { url: 'x', auth: { type: 'oauth2' }, body: { mode: 'file' } } }]);
    expect(warnings).toHaveLength(3);
  });
  it('explains files that are no collection', () => {
    expect(() => importCollection('x')).toThrow('not JSON');
    expect(() => importCollection('{}')).toThrow('not a Postman collection');
    expect(() => importCollection('null')).toThrow('not a Postman collection');
    expect(() => load([])).toThrow('no requests');
  });
  it('fills in path variables and builds a URL without raw', () => {
    const url = { protocol: 'https', host: ['api', 'x', 'test'], port: '81', path: ['u', ':id', 'z'], variable: [{ key: 'id', value: '$&7' }] };
    const [r] = load([{ name: 'r', request: { url } }]).collection.requests;
    expect(r.url).toBe('https://api.x.test:81/u/:id/z');
    expect(build(r, [], none).request.url).toBe('https://api.x.test:81/u/$&7/z');
  });
});

describe('export', () => {
  it('gives the same collection back', () => {
    const { collection } = importCollection(readFileSync('demo/collection.json', 'utf8'));
    collection.requests.push(
      request({ name: 'f', folders: ['System', 'Deep'], bodyType: 'form', form: [row('a', '1'), row('b', '2', false)] }),
      request({ name: 'u', method: 'PATCH', bodyType: 'urlencoded', form: [row('a', 'ü&=')], params: [row('q', 'a b&{{v}}'), row('off', '', false)] }),
      request({ name: 't', bodyType: 'text', body: 'hello' }),
    );
    const again = importCollection(exportCollection(collection)).collection;
    expect(again.requests.map(plain)).toEqual(collection.requests.map(plain));
    expect(again.variables.map((v) => v.key)).toEqual(['baseUrl', 'authToken', 'userId']);
  });
});

describe('export of what the app does not show', () => {
  const list = (value: string) => [{ key: 'token', value, type: 'string' }];
  const file = {
    info: { name: 'c', description: 'about', schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json' },
    event: [{ listen: 'prerequest', script: { exec: ['all()'] } }],
    auth: { type: 'bearer', bearer: list('{{t}}') },
    variable: [{ key: 'baseUrl', value: 'http://x', description: 'server' }],
    item: [
      {
        name: 'F',
        description: 'folder',
        event: [{ listen: 'test', script: { exec: ['folder()'] } }],
        auth: { type: 'oauth2', oauth2: [] },
        item: [
          {
            name: 'full',
            id: 'one',
            event: [{ listen: 'test', script: { exec: ['pm.test()'] } }],
            request: {
              description: 'text',
              method: 'POST',
              auth: { type: 'basic', basic: [{ key: 'username', value: 'u' }] },
              header: [{ key: 'A', value: '1', description: 'why' }, { key: 'B', value: '2', disabled: true }],
              body: { mode: 'formdata', formdata: [{ key: 'f', type: 'file', src: 'a.png' }, { key: 't', value: '1', type: 'text' }] },
              url: { raw: 'http://x/:id?q=1', protocol: 'http', host: ['x'], path: [':id'], query: [{ key: 'q', value: '1', description: 'q' }], variable: [{ key: 'id', value: '7', description: 'i' }] },
            },
            response: [{ name: 'example', code: 200 }],
          },
        ],
      },
      { name: 'Empty', item: [] },
      { name: 'inherits', request: { method: 'GET', header: [], url: 'http://x/a' }, response: [] },
      { name: 'open', request: { method: 'GET', header: [], auth: { type: 'noauth' }, url: 'http://x/b' }, response: [] },
    ],
  };
  const open = () => importCollection(JSON.stringify(file)).collection;

  it('gives an unedited file back unchanged', () => expect(exported(open())).toEqual(file));

  it('changes only what was edited', () => {
    const c = open();
    const r = c.requests[0];
    r.headers[0].value = 'new';
    r.form[0].value = 'new';
    r.params[0].value = 'new';
    const want = structuredClone(file) as Json;
    const request = want.item[0].item[0].request;
    request.header[0].value = 'new';
    request.body.formdata = [{ key: 't', value: 'new', type: 'text' }, { key: 'f', type: 'file', src: 'a.png' }];
    Object.assign(request.url, { raw: 'http://x/:id?q=new', query: [{ key: 'q', value: 'new', description: 'q' }] });
    expect(exported(c)).toEqual(want);
  });

  it('keeps an edited login', () => {
    const c = open();
    c.requests[1].headers[0].value = 'Bearer mine';
    const out = exported(c).item[2].request;
    expect([out.auth, out.header]).toEqual([{ type: 'noauth' }, [{ key: 'Authorization', value: 'Bearer mine' }]]);
  });

  it('writes the switch for the token as No Auth, and back', () => {
    const c = open();
    expect(c.requests.map((r) => r.autoToken)).toEqual([true, true, false]);
    c.requests[1].autoToken = false;
    c.requests[1].headers = [];
    expect(importCollection(exportCollection(c)).collection.requests.map((r) => [r.autoToken, r.headers.length])).toEqual([[true, 3], [false, 0], [false, 0]]);
  });

  it('turns the login settings of format 2.0 into those of 2.1', () => {
    const { collection } = load([{ name: 'r', request: { url: 'x', auth: { type: 'basic', basic: { username: 'u' } } } }], { auth: { type: 'bearer', bearer: { token: 'T' } } });
    const out = exported(collection);
    expect([out.auth.bearer, out.item[0].request.auth.basic]).toEqual([list('T'), [{ key: 'username', value: 'u', type: 'string' }]]);
  });

  it('keeps folders with the same name apart', () => {
    const r = { name: 'r', request: { url: 'x' } };
    const { collection } = load([{ name: 'A', description: '1', item: [r] }, { name: 'A', description: '2', item: [r] }]);
    expect(exported(collection).item.map((f: Json) => [f.name, f.description, f.item.length])).toEqual([['A', '1', 1], ['A (2)', '2', 1]]);
  });
});

describe('build', () => {
  const vars = [row('baseUrl', 'http://localhost:5000'), row('id', '{{deep}}'), row('deep', '7'), row('authToken', '')];
  it('puts variables in, also in other variables', () => {
    const b = build(request({ url: '{{baseUrl}}/u/{{ id }}', params: [row('q', 'a b&c'), row('no', 'x', false)] }), vars, none);
    expect(b.request.url).toBe('http://localhost:5000/u/7?q=a%20b%26c');
    expect(b.missing).toEqual([]);
  });
  it('does not hang on a variable that contains itself', () => {
    expect(build(request({ url: 'http://x/{{a}}' }), [row('a', '{{a}}')], none).request.url).toContain('http://x/');
  });
  it('adds the tokens, but does not replace a login that is set', () => {
    const tokens = [{ origin: 'http://x.test', bearer: 'T', xsrf: 'X' }];
    const auth = (value?: string) => build(request({ headers: value === undefined ? [] : [row('authorization', value)] }), vars, tokens).request.headers;
    expect(auth()).toEqual([['Authorization', 'Bearer T'], ['X-XSRF-TOKEN', 'X']]);
    expect(auth('Bearer {{authToken}}')[0]).toEqual(['authorization', 'Bearer T']);
    expect(auth('Bearer ')[0]).toEqual(['Authorization', 'Bearer T']);
    expect(auth('Basic abc')).toEqual([['authorization', 'Basic abc'], ['X-XSRF-TOKEN', 'X']]);
  });
  it('sends no empty login and names what is missing', () => {
    const b = build(request({ headers: [row('Authorization', 'Bearer {{authToken}}'), row('X-XSRF-TOKEN', '{{xsrf_token}}')] }), vars, none);
    expect(b.request.headers).toEqual([]);
    expect(b.missing).toEqual(['authToken', 'xsrf_token']);
  });
  it('gives a token only to the server that it came from', () => {
    const logins = addLogin(addLogin([], 'https://a.test', { bearer: 'A' }), 'https://b.test', { bearer: 'B' });
    const sent = (url: string, value?: string) => build(request({ url, headers: value ? [row('Authorization', value)] : [] }), [], logins).request.headers.map((h) => h[1]);
    expect(sent('https://a.test/x')).toEqual(['Bearer A']);
    expect(sent('https://b.test/x')).toEqual(['Bearer B']);
    expect(sent('https://c.test/x')).toEqual([]);
    expect(sent('http://a.test/x')).toEqual([]);
    expect(sent('https://a.test/x', 'Bearer {{authToken}}')).toEqual(['Bearer A']);
    expect(sent('https://c.test/x', 'Bearer {{authToken}}')).toEqual(['Bearer B']);
  });
  it('sends no token with a request that must go without', () => {
    const { collection } = load([{ name: 'r', request: { url: 'http://x.test/a', auth: { type: 'noauth' } } }]);
    expect(build(collection.requests[0], [], [{ origin: 'http://x.test', bearer: 'T', xsrf: 'X' }]).request.headers).toEqual([]);
  });
  it('keeps headers that occur twice', () => {
    expect(build(request({ headers: [row('X', '1'), row('X', '2')] }), [], none).request.headers).toEqual([['X', '1'], ['X', '2']]);
  });
  it('fills in the path, and does not send it unfilled', () => {
    const r = request({ url: 'http://x.test:81/u/:id/:part?t=:no', pathVars: [row('id', '{{deep}}'), row('part', 'a b?')] });
    expect(build(r, vars, none).request.url).toBe('http://x.test:81/u/7/a%20b%3F?t=:no');
    expect(() => build({ ...r, pathVars: [] }, vars, none)).toThrow('needs a value for :id');
  });
  it('names the empty variable that breaks the JSON', () => {
    expect(() => build(request({ bodyType: 'json', body: '{"id": {{userId}}}' }), vars, none)).toThrow('no value: userId');
  });
  it('makes bodies', () => {
    const json = build(request({ bodyType: 'json', body: '{"id": {{deep}}}' }), vars, none).request;
    expect([json.body, json.headers]).toEqual(['{"id": 7}', [['Content-Type', 'application/json']]]);
    expect(build(request({ bodyType: 'urlencoded', form: [row('a', 'b c')] }), vars, none).request.body).toBe('a=b+c');
    const form = build(request({ bodyType: 'form', form: [row('a', '1')], headers: [row('Content-Type', 'multipart/form-data')] }), vars, none).request;
    const boundary = form.headers[0][1].split('boundary=')[1];
    expect(form.body).toBe(`--${boundary}\r\nContent-Disposition: form-data; name="a"\r\n\r\n1\r\n--${boundary}--\r\n`);
  });
  it('explains mistakes', () => {
    expect(() => build(request({ url: '' }), [], none)).toThrow('Enter a URL');
    expect(() => build(request({ url: '{{baseUrl}}/a' }), [], none)).toThrow('no server');
    expect(() => build(request({ bodyType: 'json', body: '{' }), [], none)).toThrow('not valid JSON');
  });
  it('guesses the scheme', () => {
    expect(build(request({ url: 'localhost:1/a' }), [], none).request.url).toBe('http://localhost:1/a');
    expect(build(request({ url: 'x.test/a' }), [], none).request.url).toBe('https://x.test/a');
  });
});

it('finds tokens', () => {
  expect(findTokens([], '{"token":"a"}')).toEqual({ bearer: 'a' });
  expect(findTokens([], '{"data":{"access_token":"b"}}')).toEqual({ bearer: 'b' });
  expect(findTokens([['Set-Cookie', 'XSRF-TOKEN=a%3D; Path=/']], 'x')).toEqual({ xsrf: 'a=' });
  expect(findTokens([['XSRF-TOKEN', 'h']], '{"token":5}')).toEqual({ xsrf: 'h' });
});

it('splits a query', () => {
  const { url, params } = splitQuery('http://x/a?b=c%20d&e&f=g=h#i');
  expect([url, ...params.map((p) => `${p.key}:${p.value}`)]).toEqual(['http://x/a', 'b:c d', 'e:', 'f:g=h']);
});

describe('Basic logins', () => {
  const basic = { type: 'basic', basic: [{ key: 'password', value: '{{pw}}' }, { key: 'username', value: 'jö' }] };
  const file = [{ name: 'r', request: { url: 'http://x.test/a', auth: basic } }];
  it('sends the user name and password, and not a token from another login', () => {
    const { collection, warnings } = load(file);
    const { headers } = build(collection.requests[0], [row('pw', 'a:b')], [{ origin: 'http://x.test', bearer: 'T', xsrf: '' }]).request;
    expect(warnings).toEqual([]);
    expect(headers).toEqual([['Authorization', `Basic ${Buffer.from('jö:a:b').toString('base64')}`]]);
    expect(exported(collection).item[0].request.auth).toEqual(basic);
  });
  it('leaves an encoded login as it is', () => {
    expect(build(request({ headers: [row('Authorization', 'Basic amE6Yg==')] }), [], none).request.headers).toEqual([['Authorization', 'Basic amE6Yg==']]);
  });
  it('adds the login to a collection that an earlier version stored', () => {
    const { collection } = load(file);
    const old = { ...collection, version: undefined, requests: collection.requests.map((r) => ({ ...r, headers: [] })) };
    expect(upgrade(old).requests[0].headers[0].value).toBe('Basic jö:{{pw}}');
    expect(exported(upgrade(old)).item[0].request.auth).toEqual(basic);
    const removed = { ...collection, requests: old.requests };
    expect(upgrade(removed).requests[0].headers).toEqual([]);
  });
});

it('asks for no cookies when the login is off', () => {
  expect(build(request({ autoToken: false }), [], none).request.cookies).toBe(false);
  expect(build(request(), [], none).request.cookies).toBeUndefined();
});

it('hides passwords and tokens in the log', () => {
  const result = (sent: Partial<Result['sent']>, body = '', headers: [string, string][] = []): Result => ({
    id: '1', at: 0, requestId: '1', name: 'r', sent: { method: 'POST', url: 'http://x.test/a', headers: [], ...sent },
    answer: { status: 200, statusText: 'OK', headers, body, size: 1, ms: 1, url: '', redirects: [] },
  });
  const text = toText([
    result({ body: '{"username":"admin","password":"hunter22","pin":1234}' }, '{"token":"TOKEN-1","token_type":"Bearer","user":{"id":7,"apiKey":"KEY-123"}}', [['Set-Cookie', 'sid=COOKIE-1; Path=/']]),
    result({ url: 'http://x.test/echo/TOKEN-1?api_key=Q%2BSECRET&page=2', headers: [['Authorization', 'Bearer TOKEN-1'], ['Cookie', 'sid=COOKIE-1; b=COOKIE-2'], ['Accept', '*/*']] }, 'you sent TOKEN-1 and Q+SECRET'),
    result({ body: 'user=me&password=FORMPASS&x=1' }, '<a><password>XMLPASS</password><name>n</name></a>'),
    result({ body: '--b\r\nContent-Disposition: form-data; name="password"\r\n\r\nMULTIPASS\r\n--b--\r\n' }),
  ]);
  for (const secret of ['hunter22', '1234', 'TOKEN-1', 'KEY-123', 'COOKIE-', 'SECRET', 'FORMPASS', 'XMLPASS', 'MULTIPASS']) expect(text).not.toContain(secret);
  for (const kept of ['"username": "admin"', '"token_type": "Bearer"', '"id": 7', 'sid=(hidden); Path=/', 'Bearer (hidden)', 'page=2', 'user=me', 'x=1', '<name>n</name>', '*/*']) expect(text).toContain(kept);
});
