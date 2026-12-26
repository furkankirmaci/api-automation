export interface Row {
  id: string;
  key: string;
  value: string;
  on: boolean;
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
}

export interface Collection {
  name: string;
  requests: ApiRequest[];
  variables: Row[];
}

export interface Tokens {
  bearer: string;
  xsrf: string;
}

/** What goes to the server of this app */
export interface Outgoing {
  method: string;
  url: string;
  headers: Record<string, string>;
  body?: string;
}

export interface Answer {
  status: number;
  statusText: string;
  headers: [string, string][];
  body: string;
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
