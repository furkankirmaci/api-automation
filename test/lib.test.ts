import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { expect } from 'expect';
import { exportCollection, importCollection, splitQuery } from '../src/lib/postman';
import { build, findTokens } from '../src/lib/request';
import { type ApiRequest, row } from '../src/lib/types';

const none = { bearer: '', xsrf: '' };
const request = (over: Partial<ApiRequest> = {}): ApiRequest => ({
  id: '1', name: 'r', folders: [], method: 'GET', url: 'http://x.test/a', headers: [], params: [], bodyType: 'none', body: '', form: [], ...over,
});
const load = (item: unknown[], more = {}) => importCollection(JSON.stringify({ info: { name: 'c' }, item, ...more }));
const plain = (r: ApiRequest) => JSON.parse(JSON.stringify(r, (k, v) => (k === 'id' ? undefined : v)));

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
    expect(load([{ name: 'r', request: { url } }]).collection.requests[0].url).toBe('https://api.x.test:81/u/$&7/z');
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
    const tokens = { bearer: 'T', xsrf: 'X' };
    const auth = (value?: string) => build(request({ headers: value === undefined ? [] : [row('authorization', value)] }), vars, tokens).request.headers;
    expect(auth()).toEqual({ Authorization: 'Bearer T', 'X-XSRF-TOKEN': 'X' });
    expect(auth('Bearer {{authToken}}').authorization).toBe('Bearer T');
    expect(auth('Bearer ').Authorization).toBe('Bearer T');
    expect(auth('Basic abc').authorization).toBe('Basic abc');
  });
  it('sends no empty login and names what is missing', () => {
    const b = build(request({ headers: [row('Authorization', 'Bearer {{authToken}}'), row('X-XSRF-TOKEN', '{{xsrf_token}}')] }), vars, none);
    expect(b.request.headers).toEqual({});
    expect(b.missing).toEqual(['authToken', 'xsrf_token']);
  });
  it('makes bodies', () => {
    const json = build(request({ bodyType: 'json', body: '{"id": {{deep}}}' }), vars, none).request;
    expect([json.body, json.headers['Content-Type']]).toEqual(['{"id": 7}', 'application/json']);
    expect(build(request({ bodyType: 'urlencoded', form: [row('a', 'b c')] }), vars, none).request.body).toBe('a=b+c');
    const form = build(request({ bodyType: 'form', form: [row('a', '1')], headers: [row('Content-Type', 'multipart/form-data')] }), vars, none).request;
    const boundary = form.headers['Content-Type'].split('boundary=')[1];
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
