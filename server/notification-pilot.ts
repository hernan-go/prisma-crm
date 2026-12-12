import { z } from 'zod';
import { denied } from './facilitator-store.js';
import { AppError } from './errors.js';
export const id = z.number().int().positive().max(4294967295);
export const groups = z
  .array(id)
  .nonempty()
  .refine((ids) => new Set(ids).size === ids.length)
  .transform((ids) => ids.sort((a, b) => a - b));
const pilotSchema = z.strictObject({
  pilot: z.uuid(),
  actors: z.array(z.uuid()).nonempty(),
  effective: z.uuid(),
  activities: z.array(z.strictObject({ activity: id, groups })).nonempty(),
  recipients: z.array(z.strictObject({ person: id, user: z.uuid().nullable() })).nonempty(),
});
export type Pilot = z.infer<typeof pilotSchema>;
export function pilotConfig() {
  const config = process.env.NOTIFICATION_PILOT;
  if (!config) throw denied();
  let value: unknown;
  try {
    value = JSON.parse(config);
  } catch {
    throw new AppError(503, 'Piloto no disponible.');
  }
  const result = pilotSchema.safeParse(value);
  if (!result.success) throw denied();
  const p = result.data;
  const identities = p.recipients.flatMap((r) => (r.user === null ? [] : [r.user]));
  if (
    new Set(p.activities.map((a) => a.activity)).size !== p.activities.length ||
    new Set(p.recipients.map((r) => r.person)).size !== p.recipients.length ||
    new Set(identities).size !== identities.length
  )
    throw denied();
  return p;
}
