export type Json = Record<string, any>;

export interface Row {
  id: string;
  key: string;
  value: string;
  on: boolean;
  /** Made from the login settings of the collection, not from its headers or query */
  fromAuth?: boolean;
}

export type BodyType = 'none' | 'json' | 'text' | 'urlencoded' | 'form';

export interface ApiRequest {
  id: string;
  name: string;
  /** Names of the folders that it is in, from the outside in */
  folders: string[];
  method: string;
  /** Without the query, which is in params. May contain {{variables}} */
  url: string;
  headers: Row[];
  params: Row[];
  bodyType: BodyType;
  body: string;
  form: Row[];
  /** Values for parts of the path such as :id */
  pathVars?: Row[];
  /** Off: do not add the token of the server by itself, to test without a login */
  autoToken?: boolean;
  /** The item of the imported file, so that an export keeps what this app does not show */
  source?: Json;
}

export interface Collection {
  name: string;
  requests: ApiRequest[];
  variables: Row[];
  /** The imported file without its items */
  source?: Json;
  /** The folders of the imported file without their items */
  folders?: Folder[];
}

export interface Folder {
  path: string[];
  /** The request that comes before it in the file */
  after?: string;
  source: Json;
}

export interface Tokens {
  bearer: string;
  xsrf: string;
}

/** Tokens belong to the server that gave them */
export interface Login extends Tokens {
  origin: string;
}

/** What goes to the server of this app */
export interface Outgoing {
  method: string;
  url: string;
  /** A name may occur more than once */
  headers: [string, string][];
  body?: string;
}

export interface Answer {
  status: number;
  statusText: string;
  headers: [string, string][];
  body: string;
  /** The body in base64 if it is not text, and then body is empty */
  binary?: string;
  size: number;
  ms: number;
  url: string;
  redirects: { status: number; url: string }[];
}

export interface Result {
  id: string;
  at: number;
  requestId: string;
  name: string;
  sent: Outgoing;
  answer?: Answer;
  error?: string;
}

export const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'];

export const newId = () => crypto.randomUUID();

export const row = (key = '', value = '', on = true): Row => ({ id: newId(), key, value, on });

export const succeeded = (r: Result) => !!r.answer && r.answer.status < 400;
