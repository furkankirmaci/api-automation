import type { Answer, Outgoing } from './types';

async function call(path: string, body: unknown, signal?: AbortSignal) {
  let res: Response;
  try {
    res = await fetch(`/api/${path}`, { method: 'POST', headers: { 'X-Api-Automation': '1' }, body: JSON.stringify(body), signal });
  } catch (error) {
    if (signal?.aborted) throw new Error('Stopped');
    throw new Error('This app has stopped. Start it again with npm start.', { cause: error });
  }
  const answer = await res.json();
  if (!res.ok) throw new Error(answer.error);
  return answer;
}

export const send = (request: Outgoing, verifyTls: boolean, signal?: AbortSignal): Promise<Answer> =>
  call('send', { ...request, verifyTls }, signal);

export const clearCookies = () => call('clear-cookies', {});
