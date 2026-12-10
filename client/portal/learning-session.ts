import { z } from 'zod';
import {
  learningContent,
  learningUrl,
  learningId,
  learningRequest,
  type LearningContent,
} from '../../shared/learning';
export function normalizeLearningUrl(input: string) {
  const value = input.trim();
  const domain = /^[^/?#:@\s]+\.[^/?#:@\s]+(?::\d+)?(?=[/?#]|$)/u;
  const candidate = domain.test(value)
    ? 'https://' + value
    : value.replace(/^https:\/\//i, 'https://');
  const result = learningUrl.safeParse(candidate);
  return result.success ? result.data : undefined;
}

export function parseLearningDraft(draft: LearningContent) {
  return learningContent.safeParse({
    ...draft,
    materials: draft.materials.map((material) =>
      'url' in material
        ? { ...material, url: normalizeLearningUrl(material.url) ?? material.url }
        : material,
    ),
  });
}

export const summary = z.object({
  id: learningId,
  activity: z.number().int().positive(),
  number: z.number().int().positive(),
  revision: z.number().int().positive(),
  publishedVersion: z.number().int().positive().nullable(),
  blocked: z.boolean(),
  deleted: z.boolean(),
  changed: z.boolean(),
  version: z.number().int().nonnegative(),
});
export const detail = summary.extend({ draft: learningContent });
export type Transport = (action: string, body: unknown) => Promise<unknown>;
type Intent = z.infer<typeof learningRequest>;
export const empty = (): LearningContent => ({
  format: 1,
  title: '',
  description: '',
  blocks: [],
  materials: [],
});
export function statusOf(error: unknown) {
  return error && typeof error === 'object' && 'status' in error ? Number(error.status) : 0;
}
export const intentOutcome = z.discriminatedUnion('state', [
  z.object({ state: z.literal('confirmed'), result: z.unknown() }),
  z.object({ state: z.literal('pending'), executable: z.boolean() }),
  z.object({ state: z.enum(['unknown', 'obsolete', 'cancelled']) }),
]);
type Outcome = z.infer<typeof intentOutcome>;
export function pendingMessage(outcome: Outcome) {
  if (outcome.state === 'pending')
    return outcome.executable
      ? 'Registro confirmado. Podés completar la operación o cancelarla.'
      : 'La sesión cambió. Podés consultar o cancelar la intención original.';
  return 'Resultado incierto. Si falta el registro, recuperalo antes de cancelar.';
}
export function definitiveRejection(error: unknown) {
  return [400, 412, 413, 415, 422, 429].includes(statusOf(error));
}
// A second rejection cannot settle an earlier request whose response was lost.
export async function submitRegistered(
  call: Transport,
  action: string,
  input: unknown,
  first: boolean,
  active: () => boolean,
  onRejected: () => void,
): Promise<Outcome> {
  let registration: Outcome;
  try {
    registration = intentOutcome.parse(await call('register', input));
  } catch (error) {
    if (first && definitiveRejection(error)) onRejected();
    throw error;
  }
  if (registration.state !== 'pending' || !registration.executable || !active())
    return registration;
  try {
    return { state: 'confirmed', result: await call(action, input) };
  } catch (error) {
    if (first && definitiveRejection(error) && active()) {
      const outcome = intentOutcome.parse(await call('cancel', input));
      if (outcome.state === 'cancelled') {
        onRejected();
        throw error;
      }
      return outcome;
    }
    throw error;
  }
}
export class LearningSession {
  draft: LearningContent;
  confirmed: LearningContent;
  row?: z.infer<typeof summary>;
  pending?: Intent;
  conflict = false;
  busy = false;
  denied = false;
  message = '';
  closed = false;
  constructor(
    readonly activity: number,
    private send: Transport,
    private notify: () => void,
    initial?: z.infer<typeof detail>,
  ) {
    this.row = initial;
    this.draft = initial?.draft ?? empty();
    this.confirmed = this.draft;
  }
  get dirty() {
    return JSON.stringify(this.draft) !== JSON.stringify(this.confirmed);
  }
  private attemptedDraft?: LearningContent;
  get canAutosave() {
    return (
      !this.closed &&
      !this.busy &&
      !this.pending &&
      !this.conflict &&
      this.draft !== this.attemptedDraft &&
      this.dirty
    );
  }
  adoptRevision(remote: z.infer<typeof detail>) {
    this.row = remote;
    this.confirmed = remote.draft;
    this.conflict = false;
    this.attemptedDraft = undefined;
  }
  get protected() {
    return this.dirty || this.busy || !!this.pending;
  }
  edit(draft: LearningContent) {
    if (!this.closed && !this.denied) {
      this.draft = draft;
      if (!this.pending && !this.conflict && !this.busy) this.message = '';
      this.notify();
    }
  }
  close() {
    this.closed = true;
    this.draft = this.confirmed = empty();
    this.pending = undefined;
    this.row = undefined;
    this.attemptedDraft = undefined;
  }
  private failure(error: unknown, replay = false) {
    const status = statusOf(error);
    if (status === 401 || status === 403) {
      this.close();
      this.denied = true;
      this.message = 'El acceso a esta clase venció o fue revocado.';
    } else if (replay) {
      this.message = 'La operación original sigue sin confirmar. Volvé a consultar el recibo.';
    } else if (status === 409) {
      this.message = 'Se detectó un conflicto. Verificá el resultado de la intención.';
    } else if (definitiveRejection(error)) {
      this.message = this.pending
        ? 'Resultado pendiente. Consultá el registro.'
        : status === 429
          ? 'Esperá un minuto antes de volver a guardar.'
          : 'Solicitud rechazada. Revisá los datos.';
    } else this.message = 'Resultado sin confirmar. Consultá el recibo antes de continuar.';
  }
  private async perform(
    intent: Intent,
    mode: 'submit' | 'resolve' | 'verify' | 'register' | 'cancel' = 'submit',
  ) {
    const first = !this.pending;
    this.pending = intent;
    const call: Transport = (action, body) => this.send('class' + action, body);
    let outcome: Outcome;
    if (mode === 'submit') {
      outcome = await submitRegistered(
        call,
        intent.mutation.kind,
        intent,
        first,
        () => !this.closed,
        () => {
          this.pending = undefined;
        },
      );
    } else {
      outcome = intentOutcome.parse(await call(mode === 'verify' ? 'resolve' : mode, intent));
      if (
        !this.closed &&
        mode === 'resolve' &&
        (outcome.state === 'unknown' || (outcome.state === 'pending' && outcome.executable))
      ) {
        outcome = await submitRegistered(
          call,
          intent.mutation.kind,
          intent,
          false,
          () => !this.closed,
          () => {},
        );
      }
    }
    if (this.closed) return;
    if (outcome.state === 'confirmed') {
      this.accept(intent, outcome.result);
      return;
    }
    if (outcome.state === 'cancelled') {
      this.pending = undefined;
      this.attemptedDraft = this.draft;
      this.message = 'Cancelación confirmada. Conservás la edición para guardarla manualmente.';
      return;
    }
    if (outcome.state === 'obsolete') {
      if (intent.mutation.kind === 'create') throw Error('Unexpected creation outcome');
      this.pending = undefined;
      this.conflict = true;
      this.message =
        'La revisión original ya no puede aplicarse. Compará tu edición con la actual.';
      return;
    }
    this.message = pendingMessage(outcome);
  }
  private accept(intent: Intent, raw: unknown) {
    const row = summary.parse(raw),
      m = intent.mutation;
    if (
      row.activity !== this.activity ||
      ('id' in m &&
        (m.id !== row.id || row.revision !== m.expectedRevision + Number(row.changed))) ||
      (m.kind === 'create' && row.revision !== 1)
    )
      throw Error('Recibo inesperado.');
    this.row = row;
    if ('content' in m) this.confirmed = m.content;
    this.pending = undefined;
    this.message = 'Guardado confirmado.';
  }
  async run(
    action: 'save' | 'publish' | 'withdraw' | 'resolve' | 'verify' | 'register' | 'cancel',
  ) {
    const recovery =
      action === 'resolve' || action === 'verify' || action === 'register' || action === 'cancel';
    if (this.closed || this.busy || this.conflict || (this.pending && !recovery)) return;
    this.busy = true;
    this.notify();
    try {
      if (
        action === 'resolve' ||
        action === 'verify' ||
        action === 'register' ||
        action === 'cancel'
      ) {
        if (this.pending) await this.perform(this.pending, action);
        return;
      }
      const chosen = this.draft;
      this.attemptedDraft = chosen;
      if (this.dirty || !this.row) {
        const parsed = parseLearningDraft(chosen);
        if (!parsed.success) {
          this.message = 'Revisá el título, los enlaces y los límites del contenido.';
          return;
        }
        if (JSON.stringify(this.confirmed) !== JSON.stringify(parsed.data) || !this.row) {
          await this.perform({
            operation: crypto.randomUUID(),
            activity: this.activity,
            mutation: this.row
              ? {
                  kind: 'save',
                  id: this.row.id,
                  expectedRevision: this.row.revision,
                  content: parsed.data,
                }
              : { kind: 'create', content: parsed.data },
          });
          if (
            this.pending ||
            this.conflict ||
            JSON.stringify(this.confirmed) !== JSON.stringify(parsed.data)
          )
            return;
        }
        if (this.closed) return;
        if (this.draft !== chosen) {
          this.message = 'Hay cambios posteriores pendientes.';
          return;
        }
        this.draft = this.confirmed;
      }
      if (action !== 'save' && this.row)
        await this.perform({
          activity: this.activity,
          operation: crypto.randomUUID(),
          mutation: { kind: action, id: this.row.id, expectedRevision: this.row.revision },
        });
    } catch (error) {
      if (!this.closed) {
        this.failure(error, recovery);
        if (this.pending && !recovery && !this.closed) {
          try {
            await this.perform(this.pending, 'verify');
          } catch (receiptError) {
            if (!this.closed && [401, 403].includes(statusOf(receiptError)))
              this.failure(receiptError);
          }
        }
      }
    } finally {
      this.busy = false;
      this.notify();
    }
  }
}
