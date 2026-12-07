import { z } from 'zod';
import {
  learningContent,
  learningId,
  learningRequest,
  type LearningContent,
} from '../../shared/learning';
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
      this.conflict = true;
      this.pending = undefined;
      this.message = 'La clase cambió. Compará ambas ediciones antes de guardar.';
    } else if ([400, 413, 415, 422, 429, 412].includes(status)) {
      this.pending = undefined;
      this.message =
        status === 429
          ? 'Esperá un minuto antes de volver a guardar.'
          : 'El servidor rechazó la solicitud. Revisá los datos antes de continuar.';
    } else this.message = 'Resultado sin confirmar. Consultá el recibo antes de continuar.';
  }
  private async perform(intent: Intent, resolve = false, allowReplay = true) {
    this.pending = intent;
    let raw: unknown = null;
    if (resolve) {
      try {
        raw = await this.send('classreceipt', {
          activity: intent.activity,
          operation: intent.operation,
        });
      } catch (error) {
        if ([401, 403].includes(statusOf(error))) throw error;
        throw Error('No se pudo consultar el recibo.');
      }
    }
    if (this.closed) return;
    if (raw === null && !allowReplay) return;
    if (raw === null) raw = await this.send('class' + intent.mutation.kind, intent);
    if (this.closed) return;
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
  async run(action: 'save' | 'publish' | 'withdraw' | 'resolve') {
    if (this.closed || this.busy || this.conflict || (this.pending && action !== 'resolve')) return;
    this.busy = true;
    this.notify();
    try {
      if (action === 'resolve') {
        if (this.pending) await this.perform(this.pending, true);
        return;
      }
      const chosen = this.draft;
      this.attemptedDraft = chosen;
      if (this.dirty || !this.row) {
        const parsed = learningContent.safeParse(chosen);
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
        this.failure(error, action === 'resolve');
        if (this.pending && action !== 'resolve' && !this.closed) {
          try {
            await this.perform(this.pending, true, false);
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
