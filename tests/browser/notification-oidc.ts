import { readFile } from 'node:fs/promises';
import type request from 'supertest';

type Call = { resolve(value: unknown): void; reject(error: Error): void };
type Paused = {
  requestId: string;
  request: { url: string; method: string; headers: Record<string, string>; postData?: string };
};
type BrowserCookie = { name: string; value: string; secure: boolean; httpOnly: boolean };

// Optional local Chrome QA. Requests to the two synthetic origins are fulfilled
// from the real Express app and the same signed fixture used by the HTTP test.
export async function runParticipantBrowser(
  app: ReturnType<typeof request>,
  origin: string,
  browserPortFile: string,
  googleRedirect: (authorizationUrl: string) => string,
) {
  const port = Number((await readFile(browserPortFile, 'utf8')).split('\n')[0]);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw Error('Invalid QA Chrome port');
  const targets = (await (await fetch('http://127.0.0.1:' + port + '/json/list')).json()) as {
    type: string;
    webSocketDebuggerUrl: string;
  }[];
  const endpoint = new URL(targets.find((target) => target.type === 'page')!.webSocketDebuggerUrl);
  if (endpoint.protocol !== 'ws:' || endpoint.hostname !== '127.0.0.1')
    throw Error('Nonlocal Chrome');
  const socket = new WebSocket(endpoint);
  await new Promise<void>((resolve, reject) => {
    socket.addEventListener('open', () => resolve(), { once: true });
    socket.addEventListener('error', () => reject(Error('Chrome connection failed')), {
      once: true,
    });
  });
  let seq = 0;
  let failure: Error | undefined;
  const calls = new Map<number, Call>();
  const visited: string[] = [];
  function command<T = unknown>(method: string, params: object = {}) {
    const id = ++seq;
    return new Promise<T>((resolve, reject) => {
      calls.set(id, { resolve: (value) => resolve(value as T), reject });
      socket.send(JSON.stringify({ id, method, params }));
    });
  }
  async function fulfill(params: Paused) {
    const url = new URL(params.request.url);
    const location = url.pathname + url.search;
    const method = params.request.method;
    const payload = { requestId: params.requestId };
    if (url.origin === 'https://accounts.google.com' && url.pathname === '/o/oauth2/v2/auth') {
      visited.push('controlled-google');
      await command('Fetch.fulfillRequest', {
        ...payload,
        responseCode: 302,
        responseHeaders: [{ name: 'Location', value: googleRedirect(url.href) }],
      });
      return;
    }
    if (url.origin !== origin || (method !== 'GET' && method !== 'POST')) {
      await command('Fetch.failRequest', { ...payload, errorReason: 'BlockedByClient' });
      return;
    }
    visited.push(method + ' ' + url.pathname);
    const incoming = app[method === 'POST' ? 'post' : 'get'](location);
    for (const [name, value] of Object.entries(params.request.headers)) {
      if (
        [
          'origin',
          'sec-fetch-site',
          'content-type',
          'x-portal-csrf',
          'x-oberon-request',
          'x-oberon-tab',
        ].includes(name.toLowerCase())
      )
        incoming.set(name, value);
    }
    incoming.set('Host', url.host);
    const { cookies } = await command<{ cookies: BrowserCookie[] }>('Network.getCookies', {
      urls: [url.href],
    });
    if (cookies.length)
      incoming.set('Cookie', cookies.map((c) => c.name + '=' + c.value).join('; '));
    if (params.request.postData) incoming.send(params.request.postData);
    const result = await incoming;
    const responseHeaders = Object.entries(result.headers)
      .filter(
        ([name]) =>
          !['content-length', 'content-encoding', 'connection', 'transfer-encoding'].includes(name),
      )
      .flatMap(([name, value]) =>
        (Array.isArray(value) ? value : [value]).map((v) => ({ name, value: String(v) })),
      );
    const raw =
      result.text ?? (Buffer.isBuffer(result.body) ? result.body : JSON.stringify(result.body));
    await command('Fetch.fulfillRequest', {
      ...payload,
      responseCode: result.status,
      responseHeaders,
      body: Buffer.from(raw).toString('base64'),
    });
  }
  socket.addEventListener('message', (event) => {
    const data = JSON.parse(String(event.data)) as {
      id?: number;
      method?: string;
      params?: Paused;
      result?: unknown;
      error?: unknown;
    };
    if (data.id !== undefined) {
      const call = calls.get(data.id);
      calls.delete(data.id);
      if (data.error) call?.reject(Error('Chrome command failed'));
      else call?.resolve(data.result);
    }
    if (data.method === 'Fetch.requestPaused' && data.params) {
      void fulfill(data.params).catch(async () => {
        failure = Error('Could not fulfill synthetic browser request');
        await command('Fetch.failRequest', {
          requestId: data.params!.requestId,
          errorReason: 'Failed',
        }).catch(() => {});
      });
    }
  });
  async function evaluate(expression: string) {
    return (
      await command<{ result: { value?: unknown } }>('Runtime.evaluate', {
        expression,
        returnByValue: true,
        userGesture: true,
      })
    ).result.value;
  }
  async function wait(expression: string) {
    for (let i = 0; i < 100; i++) {
      if (failure) throw failure;
      if (await evaluate(expression)) return;
      await new Promise((resolve) => setTimeout(resolve, 60));
    }
    throw Error(
      'Browser state missing, requests: ' +
        visited.filter((path) => !path.includes('/assets/')).join(', '),
    );
  }
  try {
    await command('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
    await command('Page.navigate', { url: origin + '/app/participantes' });
    await wait(
      '[...document.querySelectorAll("button")].some(b=>b.textContent==="Ingresar con Google")',
    );
    await evaluate(
      '[...document.querySelectorAll("button")].find(b=>b.textContent==="Ingresar con Google").click()',
    );
    await wait(
      'location.pathname==="/app/participantes" && Boolean(document.querySelector(".notice-list button"))',
    );
    if (
      !visited.includes('controlled-google') ||
      !visited.includes('POST /api/portal/auth/google/finish')
    )
      throw Error('Missing Google flow');
    await evaluate('document.querySelector(".notice-list button").click()');
    await wait('Boolean(document.querySelector(".notice-inbox article"))');
    const { cookies } = await command<{ cookies: BrowserCookie[] }>('Network.getCookies', {
      urls: [origin],
    });
    const session = cookies.find((cookie) => cookie.name === '__Host-prisma_portal');
    if (!session?.secure || !session.httpOnly) throw Error('Expected secure session cookie');
    await evaluate(
      '[...document.querySelectorAll("button")].find(b=>b.textContent==="Cerrar sesión").click()',
    );
    await wait(
      '[...document.querySelectorAll("button")].some(b=>b.textContent==="Ingresar con Google")',
    );
    return visited;
  } finally {
    socket.close();
  }
}
