import { z } from 'zod';
import { days } from '../../shared/domain';

const segmenter = new Intl.Segmenter('es', { granularity: 'grapheme' });
export function noticeText(raw: string, max: number) {
  const value = raw.trim();
  const bytes = new TextEncoder().encode(value).length;
  const count = Array.from(segmenter.segment(value)).length;
  return {
    count,
    bytes,
    valid:
      count > 0 && count <= max && bytes <= 8192 && !/\p{Cs}/u.test(value) && !value.includes('\0'),
  };
}

export const summary = z.object({
  operation: z.uuid(),
  activityName: z.string(),
  title: z.string(),
  issued: z.number(),
  opened: z.number().nullable(),
});
export const detail = summary.extend({ message: z.string() });
export const history = z.array(
  detail.extend({
    count: z.number(),
    opened: z.number(),
    recipients: z.array(
      z.object({ person: z.number(), name: z.string(), opened: z.number().nullable() }),
    ),
  }),
);
export const scope = z.object({
  activity: z.number(),
  mode: z.enum(['group', 'individual']).nullable(),
  activityName: z.string(),
  groups: z.array(
    z.object({
      id: z.number(),
      day: z
        .number()
        .int()
        .min(0)
        .max(days.length - 1),
      start: z.string(),
      end: z.string(),
    }),
  ),
});
export const preview = z.object({
  activityName: z.string(),
  title: z.string(),
  message: z.string(),
  count: z.number(),
  confirmation: z.object({
    operation: z.uuid(),
    expires: z.number(),
    audience: z.string(),
    signature: z.string(),
  }),
});
export function failureStatus(error: unknown) {
  return error instanceof Error && 'status' in error ? error.status : undefined;
}
export const noticeDate = (at: number) =>
  new Intl.DateTimeFormat('es-AR', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'America/Argentina/Buenos_Aires',
  }).format(at);
export const activityLabel = (name: string) => name.replace(/(Inclusión Digital)\s*\+50/giu, '$1');

export const recipientCount = (count: number) =>
  `${count} ${count === 1 ? 'destinatario único' : 'destinatarios únicos'}`;

export const openingCount = (count: number) =>
  `${count} ${count === 1 ? 'apertura única' : 'aperturas únicas'}`;

type Scope = z.infer<typeof scope>;
export const groupSchedule = ({ day, start, end }: Scope['groups'][number]) =>
  `${days[day]} ${start.slice(0, 5)} a ${end.slice(0, 5)} h`;
export const reconcileGroups = (ids: number[], scope?: Scope) =>
  ids.filter((id) => scope?.groups.some((group) => group.id === id));
export function sameScope(a: Scope, b: Scope) {
  return (
    a.activity === b.activity &&
    a.mode === b.mode &&
    a.activityName === b.activityName &&
    a.groups.length === b.groups.length &&
    a.groups.every((x) =>
      b.groups.some(
        (y) => x.id === y.id && x.day === y.day && x.start === y.start && x.end === y.end,
      ),
    )
  );
}
