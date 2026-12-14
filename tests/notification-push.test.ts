import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { expect, it, vi } from 'vitest';
import { pushPayload } from '../server/notification-dispatch';
it('displays only activity and the fixed body and opens the authenticated inbox without marking anything read', async () => {
  const handlers = new Map<string, (event: unknown) => void>();
  const showNotification = vi.fn(),
    openWindow = vi.fn();
  runInNewContext(await readFile('public/app/sw.js', 'utf8'), {
    self: {
      location: { origin: 'https://app.example.test' },
      registration: { showNotification },
      clients: { openWindow },
      addEventListener: (name: string, fn: (event: unknown) => void) => handlers.set(name, fn),
    },
  });
  const payload = JSON.parse(pushPayload('Yoga'));
  expect(payload).toEqual({ activity: 'Yoga', body: 'Tenés un nuevo comunicado.' });
  const waitUntil = vi.fn();
  expect(handlers.has('push')).toBe(true);
  handlers.get('push')!({
    data: { json: () => ({ ...payload, title: 'secreto', body: 'privado' }) },
    waitUntil,
  });
  const badge = await readFile('public/branding/notification-badge.svg');
  const digest = createHash('sha256').update(badge).digest('hex');
  expect(showNotification).toHaveBeenCalledWith('Yoga', {
    body: 'Tenés un nuevo comunicado.',
    badge: `https://app.example.test/branding/notification-badge.svg?v=${digest}`,
  });
  handlers.get('notificationclick')!({
    notification: { close: vi.fn(), data: { url: 'https://example.test' } },
    waitUntil,
  });
  expect(openWindow).toHaveBeenCalledWith('/app/participantes');
  expect(waitUntil).toHaveBeenCalledTimes(2);
});
