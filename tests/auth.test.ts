import { it, expect, afterAll, vi } from 'vitest';
import request from 'supertest';
import { randomBytes } from 'node:crypto';
import { createApp } from '../server/app.js';
import { pool } from '../server/db.js';
import { testCredentials, memorySessions } from './auth-helper.js';
const credentials = await testCredentials();
const store = memorySessions();
const app = createApp({ ...credentials, store });
afterAll(() => pool.end());
it('API administrativa sin sesión devuelve 401', async () => {
  expect((await request(app).get('/api/people')).status).toBe(401);
  expect((await request(app).get('/api/weather')).status).toBe(401);
  expect((await request(app).post('/api/import/commit').send({})).status).toBe(401);
});
it('login incorrecto no crea cookie ni sesión', async () => {
  const r = await request(app)
    .post('/api/auth/login')
    .send({ password: randomBytes(20).toString('hex') });
  expect(r.status).toBe(401);
  expect(r.headers['set-cookie']).toBeUndefined();
});
it('login válido, cookie segura, sesión, logout y revocación', async () => {
  const r = await request(app).post('/api/auth/login').send({ password: credentials.password });
  expect(r.status).toBe(200);
  const cookie = r.headers['set-cookie'][0];
  expect(cookie).toContain('HttpOnly');
  expect(cookie).toContain('SameSite=Strict');
  expect(cookie).not.toContain(credentials.password);
  expect(
    (await request(app).get('/api/auth/session').set('Cookie', cookie)).body.authenticated,
  ).toBe(true);
  expect((await request(app).get('/api/missing').set('Cookie', cookie)).status).toBe(404);
  expect((await request(app).post('/api/auth/logout').set('Cookie', cookie)).status).toBe(200);
  expect(
    (await request(app).get('/api/auth/session').set('Cookie', cookie)).body.authenticated,
  ).toBe(false);
});
it('rotación de secreto o hash invalida sesiones anteriores', async () => {
  const r = await request(app).post('/api/auth/login').send({ password: credentials.password });
  const rotated = createApp({ ...credentials, secret: randomBytes(48).toString('hex'), store });
  expect(
    (await request(rotated).get('/api/auth/session').set('Cookie', r.headers['set-cookie'][0])).body
      .authenticated,
  ).toBe(false);
});
it('limita intentos de login', async () => {
  const limited = createApp({ ...credentials, store: memorySessions() });
  // Invalid shape still consumes attempts without running costly password hashing.
  for (let i = 0; i < 10; i++)
    expect((await request(limited).post('/api/auth/login').send({})).status).toBe(422);
  expect((await request(limited).post('/api/auth/login').send({})).status).toBe(429);
});
it('login rechaza origen externo', async () =>
  expect(
    (
      await request(app)
        .post('/api/auth/login')
        .set('Origin', 'https://evil.invalid')
        .send({ password: credentials.password })
    ).status,
  ).toBe(403));

it('rechaza sesión vencida y cookie manipulada', async () => {
  const expired = createApp({
    ...credentials,
    store: {
      async get() {
        return Date.now() - 1;
      },
      async set() {},
      async delete() {},
    },
  });
  const r = await request(expired).post('/api/auth/login').send({ password: credentials.password });
  expect(
    (await request(expired).get('/api/people').set('Cookie', r.headers['set-cookie'][0])).status,
  ).toBe(401);
  expect(
    (await request(app).get('/api/people').set('Cookie', 'prisma_admin=manipulada')).status,
  ).toBe(401);
});
it('usa cookie Secure y prefijo Host en producción', async () => {
  const before = process.env.NODE_ENV;
  try {
    process.env.NODE_ENV = 'production';
    vi.stubEnv('APP_URL', 'https://crm.example');
    const secure = createApp({ ...credentials, store: memorySessions() });
    const r = await request(secure)
      .post('/api/auth/login')
      .set('Host', 'crm.example')
      .set('Origin', 'https://crm.example')
      .send({ password: credentials.password });
    expect(r.headers['set-cookie'][0]).toContain('__Host-prisma_admin=');
    expect(r.headers['set-cookie'][0]).toContain('Secure');
  } finally {
    vi.unstubAllEnvs();
    if (before === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = before;
  }
});

it.each([
  [undefined, 0],
  ['0', 0],
  ['1', 1],
  ['9007199254740991', Number.MAX_SAFE_INTEGER],
])('accepts TRUST_PROXY %s as %s', (value, hops) => {
  vi.stubEnv('TRUST_PROXY', value);
  try {
    expect(createApp().get('trust proxy')).toBe(hops);
  } finally {
    vi.unstubAllEnvs();
  }
});

it.each(['', ' ', '-1', '1.5', '0x1', '1e1', 'true', '9007199254740992'])(
  'rejects invalid TRUST_PROXY %j',
  (value) => {
    vi.stubEnv('TRUST_PROXY', value);
    try {
      expect(() => createApp()).toThrow('TRUST_PROXY debe ser un entero seguro no negativo.');
    } finally {
      vi.unstubAllEnvs();
    }
  },
);

it('applies the general API quota before JSON parsing', async () => {
  const limited = createApp({ ...credentials, store: memorySessions() });
  const malformed = () => request(limited).post('/api/missing').type('json').send('{');
  expect((await malformed()).status).toBe(400);
  for (let i = 1; i < 240; i++) {
    expect((await request(limited).get('/api/missing')).status).toBe(401);
  }
  expect((await malformed()).status).toBe(429);
});

it('shares one verification slot across apps and releases it on success and error', async () => {
  let finish!: (valid: boolean) => void;
  const held = new Promise<boolean>((resolve) => {
    finish = resolve;
  });
  const verifyLegacyPassword = vi
    .fn()
    .mockReturnValueOnce(held)
    .mockRejectedValueOnce(new Error('synthetic verification failure'))
    .mockResolvedValue(true);
  const options = { ...credentials, store: memorySessions(), verifyLegacyPassword };
  const first = createApp(options);
  const second = createApp(options);
  const login = (target: typeof first) =>
    request(target).post('/api/auth/login').send({ password: credentials.password });
  const pending = login(first).then((response) => response);
  try {
    await vi.waitFor(() => expect(verifyLegacyPassword).toHaveBeenCalledTimes(1));
    const busy = await login(second);
    expect(busy.status).toBe(429);
    expect(busy.headers['set-cookie']).toBeUndefined();
    expect(verifyLegacyPassword).toHaveBeenCalledTimes(1);
  } finally {
    finish(true);
    await pending;
  }
  expect((await pending).status).toBe(200);
  expect((await login(second)).status).toBe(500);
  expect((await login(second)).status).toBe(200);
});

it('rejects ambiguous legacy cookies and revokes all valid tokens on logout retry', async () => {
  const store = memorySessions();
  const remove = vi.spyOn(store, 'delete');
  const verifyLegacyPassword = vi.fn().mockResolvedValue(true);
  const target = createApp({ ...credentials, store, verifyLegacyPassword });
  const login = () =>
    request(target).post('/api/auth/login').send({ password: credentials.password });
  const first = (await login()).headers['set-cookie'][0].split(';')[0];
  const second = (await login()).headers['set-cookie'][0].split(';')[0];
  verifyLegacyPassword.mockClear();
  for (const jar of [
    first + '; ' + second,
    second + '; ' + first,
    first + '; prisma_admin=invalid',
    'prisma_admin=invalid; ' + first,
  ]) {
    expect((await request(target).get('/api/people').set('Cookie', jar)).status).toBe(409);
    expect((await login().set('Cookie', jar)).status).toBe(409);
  }
  expect(verifyLegacyPassword).not.toHaveBeenCalled();
  remove.mockRejectedValueOnce(new Error('synthetic persistence failure'));
  const logout = () =>
    request(target)
      .post('/api/auth/logout')
      .set('Cookie', first + '; ' + second);
  const failed = await logout();
  expect(failed.status).toBe(503);
  expect(failed.headers['set-cookie']).toBeUndefined();
  expect(remove).toHaveBeenCalledTimes(2);
  expect((await logout()).status).toBe(200);
  for (const cookie of [first, second]) {
    expect((await request(target).get('/api/people').set('Cookie', cookie)).status).toBe(401);
  }
});
