import { expect, it } from 'vitest';
import {
  activityLabel,
  groupSchedule,
  noticeText,
  openingCount,
  reconcileGroups,
  recipientCount,
  sameScope,
} from '../client/portal/notification-contract';

it('matches normalized grapheme and UTF-8 bounds for both inputs', () => {
  const emoji = '👩‍👩‍👧‍👦';
  expect(noticeText(' ' + emoji.repeat(50) + ' ', 50)).toMatchObject({ count: 50, valid: true });
  expect(noticeText(emoji.repeat(51), 50).valid).toBe(false);
  expect(noticeText(emoji.repeat(300), 300).valid).toBe(true);
  expect(noticeText('a' + '\u0301'.repeat(4094) + '\ufe0f', 50)).toMatchObject({
    bytes: 8192,
    valid: true,
  });
  expect(noticeText('a' + '\u0301'.repeat(4096), 300).valid).toBe(false);
  expect(noticeText('a\0', 50).valid).toBe(false);
  expect(noticeText('\ud800', 50).valid).toBe(false);
});
it('changes the visual label only', () => {
  expect(activityLabel('Inclusión Digital +50')).toBe('Inclusión Digital');
  expect(activityLabel('Otro programa +50')).toBe('Otro programa +50');
});

it('uses agenda weekdays for every supported day', () => {
  const group = { id: 1, start: '09:05:00', end: '10:00:00' };
  expect(Array.from({ length: 7 }, (_, day) => groupSchedule({ ...group, day }))).toEqual(
    ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'].map(
      (day) => day + ' 09:05 a 10:00 h',
    ),
  );
});
it('drops revoked selections and invalidates previews when scope changes', () => {
  const a = {
    activity: 1,
    activityName: 'QA',
    mode: 'group' as const,
    groups: [
      { id: 1, day: 0, start: '10:00', end: '11:00' },
      { id: 2, day: 2, start: '10:00', end: '11:00' },
    ],
  };
  const b = { ...a, groups: [a.groups[1]] };
  expect(reconcileGroups([1, 2], b)).toEqual([2]);
  expect(reconcileGroups([1], undefined)).toEqual([]);
  expect(sameScope(a, { ...a, mode: 'individual' })).toBe(false);
  expect(sameScope(a, b)).toBe(false);
  expect(sameScope(a, { ...a, groups: [...a.groups].reverse() })).toBe(true);
});
it.each([
  [0, '0 aperturas únicas', '0 destinatarios únicos'],
  [1, '1 apertura única', '1 destinatario único'],
  [2, '2 aperturas únicas', '2 destinatarios únicos'],
])('keeps opening and audience counts distinct for %i', (count, openings, recipients) => {
  expect(openingCount(count)).toBe(openings);
  expect(recipientCount(count)).toBe(recipients);
});
