import { copyFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { reserveReceiptOperation, resolveReceiptOperation } from '../server/payment-receipts';
import { testCredentials, memorySessions } from './auth-helper';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomBytes, randomUUID } from 'node:crypto';
import request from 'supertest';
import { pool, query, execute, peopleTransaction } from '../server/db';
import { migrate } from '../server/migrate';
import { receiptFingerprint } from '../server/receipt-preview';
import { receiptCommand } from '../shared/payment-receipts';
import { paymentSchema } from '../shared/domain';
import { sessionDigest } from '../server/identity';
import { disposableDatabase } from '../server/disposable-database';
import {
  mutatePaymentReceipt,
  previewPaymentReceipt,
  readPaymentReceipts,
} from '../server/payment-receipts';
import { paymentSave, enrollmentSave } from '../server/services';
import { membershipAdd, membershipRemove } from '../server/memberships';
import { periodCreate, deleteMovement } from '../server/scheduling';
import { offeringSave, scheduleSave } from '../server/offerings';
import { createApp } from '../server/app';
import type { ReceiptFinancialContext } from '../server/receipt-financial-guard';
import type { PaymentReceipt } from '../shared/payment-receipts';

const tokens = [randomBytes(32).toString('hex'), randomBytes(32).toString('hex')];
const admins = [randomUUID(), randomUUID()];
const authorities = tokens.map((token, i) => ({
  kind: 'identity' as const,
  owner: admins[i],
  session: sessionDigest(token)!,
}));
let period: number, slot: number;
let portal: unknown;
function correction(authority = authorities[0]): ReceiptFinancialContext {
  return { authority, operationId: randomUUID(), reason: '  Synthetic correction  ' };
}
async function fixture(amountDue: string | null = '100.00') {
  const person = (
    await execute(
      "INSERT INTO people(nombre,apellido,telefono,phone_normalized,direccion,observaciones,emergency_name,emergency_relationship,emergency_phone,emergency_notes) VALUES ('Synthetic','Receipt','','','','private note must not appear','','','','')",
    )
  ).insertId;
  const membership = await membershipAdd(person, period);
  const pay = {
    person_id: person,
    period_id: period,
    date: '2031-11-15',
    amount: '60.25',
    method: 'cash',
    recipient: 'jesica',
    notes: 'private payment note',
  };
  const payment = (await paymentSave(pay)).id!;
  await execute('UPDATE monthly_accounts SET amount_due=? WHERE person_id=? AND period_id=?', [
    amountDue,
    person,
    period,
  ]);
  const [account] = await query<{ id: number }>(
    'SELECT id FROM monthly_accounts WHERE person_id=? AND period_id=?',
    [person, period],
  );
  return { person, payment, membership: membership.id, account: account.id, pay };
}
async function issue(
  paymentId: number,
  authority = authorities[0],
  extra: Record<string, unknown> = {},
) {
  const p = await previewPaymentReceipt(authority, { paymentId, ...extra });
  const command = {
    kind: 'issue',
    operationId: randomUUID(),
    paymentId,
    observation: '',
    ...extra,
    previewToken: p.previewToken,
  };
  return { receipt: await mutatePaymentReceipt(authority, command), command };
}
async function voidReceipt(receipt: PaymentReceipt) {
  return mutatePaymentReceipt(authorities[0], {
    kind: 'void',
    operationId: randomUUID(),
    receiptNumber: receipt.number,
    reason: 'Synthetic void',
  });
}
describe.skipIf(process.env.RUN_DB_TESTS !== 'true')('payment receipts isolated MySQL', () => {
  beforeAll(async () => {
    expect(process.env.DB_NAME).toBe(disposableDatabase());
    expect((await query('SHOW TABLES')).length).toBe(1);
    process.env.RECEIPT_PREVIEW_SECRET = randomBytes(32).toString('hex');
    await migrate('023.sql');
    const directory = await mkdtemp(join(tmpdir(), 'oberon-025-first-'));
    try {
      await copyFile('server/migrations/025.sql', join(directory, '025.sql'));
      await migrate('025.sql', directory);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
    const synthetic = randomUUID();
    await execute(
      "INSERT INTO payment_creation_operations(operation_id,owner_kind,owner_ref,status) VALUES (?,'legacy','shared-admin','cancelled')",
      [synthetic],
    );
    const snapshot = await query('SELECT * FROM payment_creation_operations');
    const history = await query(
      "SELECT name,applied_at FROM schema_migrations WHERE name='025.sql'",
    );
    await execute('CREATE TABLE payment_receipts (id INT)');
    await expect(migrate('024.sql')).rejects.toThrow('parcial');
    await execute('DROP TABLE payment_receipts');
    await migrate('024.sql');
    await migrate('024.sql');
    expect((await query("SELECT name FROM schema_migrations WHERE name='024.sql'")).length).toBe(1);
    await migrate('025.sql');
    expect(
      await query("SELECT name,applied_at FROM schema_migrations WHERE name='025.sql'"),
    ).toEqual(history);
    expect(await query('SELECT * FROM payment_creation_operations')).toEqual(snapshot);
    expect(
      await query(
        "SELECT TRIGGER_NAME AS name FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA=DATABASE() AND EVENT_OBJECT_TABLE='payment_receipts' ORDER BY name",
      ),
    ).toEqual([
      { name: 'payment_receipts_chain_insert' },
      { name: 'payment_receipts_immutable' },
      { name: 'payment_receipts_no_delete' },
    ]);
    for (let i = 0; i < admins.length; i++) {
      await execute(
        "INSERT INTO identity_users(id,display_name,status) VALUES (?,'Synthetic administrator','enabled')",
        [admins[i]],
      );
      await execute("INSERT INTO identity_user_roles(user_id,role) VALUES (?,'admin')", [
        admins[i],
      ]);
      await execute(
        "INSERT INTO identity_external_accounts(provider,subject,user_id) VALUES ('google',?,?)",
        ['synthetic-' + i, admins[i]],
      );
      await execute(
        "INSERT INTO identity_sessions(token_hash,user_id,application,created_at,expires_at) VALUES (?,?,'crm',0,?)",
        [sessionDigest(tokens[i]), admins[i], Date.now() + 3600000],
      );
    }
    await execute(
      'UPDATE identity_institution SET initialized=1,admin_one=?,admin_two=? WHERE id=1',
      admins,
    );
    portal = await query('SELECT * FROM portal_access_state');
    period = (await periodCreate({ year: 2031, month: 11 })).id;
    const activity = (
      await execute(
        "INSERT INTO activities(name,mode) VALUES ('Receipt synthetic activity','group')",
      )
    ).insertId;
    const offer = await offeringSave({
      period_id: period,
      activity_id: activity,
      mode: 'group',
      days: [1],
    });
    slot = (
      await scheduleSave({
        offering_id: offer.id,
        day: 1,
        start: '10:00',
        end: '11:00',
        instructor_ids: [],
      })
    ).id;
  });
  afterAll(async () => {
    await pool.end();
  });
  it('recovers historical mixed-case keys and hashes without rewriting evidence', async () => {
    const actor = authorities[0];
    const key = 'aBcDeFaB-1234-4321-8123-123456789abc';
    const command = receiptCommand.parse({
      kind: 'void',
      operationId: key,
      receiptNumber: '99',
      reason: 'Historical',
    });
    const result = { number: '99' };
    const hash = receiptFingerprint(command);
    await execute(
      'INSERT INTO payment_receipt_operations(operation_id,actor_id,request_hash,result_json,evidence_json) VALUES (?,?,?,?,?)',
      [key, actor.owner, hash, JSON.stringify(result), '{}'],
    );
    const retry = { ...command, operationId: key.toLowerCase() };
    await expect(mutatePaymentReceipt(actor, retry)).resolves.toEqual(result);
    await expect(
      mutatePaymentReceipt(actor, { ...retry, reason: 'Changed' }),
    ).rejects.toMatchObject({ status: 409 });
    await expect(resolveReceiptOperation(actor, key.toUpperCase())).resolves.toEqual({
      status: 'confirmed',
      receiptNumber: '99',
    });
    expect(
      await query(
        'SELECT operation_id,request_hash FROM payment_receipt_operations WHERE LOWER(operation_id)=?',
        [retry.operationId],
      ),
    ).toEqual([{ operation_id: key, request_hash: hash }]);
    // Historical reservations could store lowercase keys but hash the submitted spelling.
    await execute('UPDATE payment_receipt_operations SET operation_id=? WHERE operation_id=?', [
      retry.operationId,
      key,
    ]);
    await expect(mutatePaymentReceipt(actor, command)).resolves.toEqual(result);
  });
  it('blocks ambiguous historical aliases before a new write or cancellation', async () => {
    const actor = authorities[0];
    const key = 'abcdeabc-1234-4321-8123-123456789abc';
    await reserveReceiptOperation(actor, key);
    await execute(
      'INSERT INTO payment_receipt_operations(operation_id,actor_id,request_hash,result_json,evidence_json) SELECT ?,actor_id,request_hash,result_json,evidence_json FROM payment_receipt_operations WHERE operation_id=?',
      [key.toUpperCase(), key],
    );
    await expect(reserveReceiptOperation(actor, key)).rejects.toMatchObject({ status: 409 });
    await expect(resolveReceiptOperation(actor, key, true)).rejects.toMatchObject({ status: 409 });
    await expect(resolveReceiptOperation(actor, key.toUpperCase())).rejects.toMatchObject({
      status: 409,
    });
  });
  it('recovers separate reservations and serializes cancellation versus receipt writes', async () => {
    const f = await fixture();
    const actor = authorities[0];
    const key = randomUUID();
    const sibling = randomUUID();
    const p = await previewPaymentReceipt(actor, { paymentId: f.payment });
    const command = {
      kind: 'issue',
      operationId: key,
      paymentId: f.payment,
      previewToken: p.previewToken,
    };
    expect(await resolveReceiptOperation(actor, key, true)).toEqual({ status: 'unconfirmed' });
    await reserveReceiptOperation(actor, key);
    await reserveReceiptOperation(actor, sibling);
    expect(await resolveReceiptOperation(authorities[1], key)).toEqual({ status: 'unconfirmed' });
    await expect(resolveReceiptOperation(authorities[1], key, true)).rejects.toMatchObject({
      status: 409,
    });
    await expect(mutatePaymentReceipt(authorities[1], command)).rejects.toMatchObject({
      status: 409,
    });
    const [write, cancel] = await Promise.allSettled([
      mutatePaymentReceipt(actor, command),
      resolveReceiptOperation(actor, key.toUpperCase(), true),
    ]);
    expect(cancel.status).toBe('fulfilled');
    const final = await resolveReceiptOperation(actor, key);
    if (write.status === 'fulfilled') {
      expect(final).toEqual({ status: 'confirmed', receiptNumber: write.value.number });
      expect(await resolveReceiptOperation(actor, key, true)).toEqual(final);
      const voidKey = randomUUID();
      await reserveReceiptOperation(actor, voidKey);
      await mutatePaymentReceipt(actor, {
        kind: 'void',
        operationId: voidKey,
        receiptNumber: write.value.number,
        reason: 'Synthetic',
      });
      expect(await resolveReceiptOperation(actor, voidKey)).toEqual(final);
    } else {
      expect(final).toEqual({ status: 'cancelled' });
    }
    expect(await resolveReceiptOperation(actor, sibling)).toEqual({ status: 'unconfirmed' });
    expect(await resolveReceiptOperation(actor, sibling, true)).toEqual({ status: 'cancelled' });
    await expect(
      mutatePaymentReceipt(actor, { ...command, operationId: sibling }),
    ).rejects.toMatchObject({ details: { code: 'RECEIPT_OPERATION_CANCELLED' } });
  });
  it('recovers a reserved financial correction and fences a late correction after cancellation', async () => {
    const f = await fixture();
    const { receipt } = await issue(f.payment);
    await voidReceipt(receipt);
    const first = correction();
    const key = first.operationId!;
    await reserveReceiptOperation(first.authority, key);
    const changed = { ...f.pay, amount: '70.00' };
    const saved = await paymentSave(changed, f.payment, {
      ...first,
      operationId: key.toUpperCase(),
    });
    expect(await paymentSave(changed, f.payment, first)).toEqual(saved);
    expect(await resolveReceiptOperation(first.authority, key)).toMatchObject({
      status: 'confirmed',
    });
    const late = correction();
    await reserveReceiptOperation(late.authority, late.operationId!);
    await resolveReceiptOperation(late.authority, late.operationId!, true);
    await expect(paymentSave({ ...f.pay, amount: '75.00' }, f.payment, late)).rejects.toMatchObject(
      { details: { code: 'RECEIPT_OPERATION_CANCELLED' } },
    );
    expect(await query('SELECT amount FROM payments WHERE id=?', [f.payment])).toEqual([
      { amount: '70.00' },
    ]);
  });
  it('previews without writes; emits exact immutable snapshot and recovers a committed response', async () => {
    const f = await fixture();
    const p = await previewPaymentReceipt(authorities[0], { paymentId: f.payment });
    expect(p.snapshot).toMatchObject({
      amount: '60.25',
      obligation: '100.00',
      accumulated: '60.25',
      balance: '39.75',
      period: { year: 2031, month: 11 },
      paymentDate: '2031-11-15',
      resources: { profile: 'generic' },
    });
    expect(JSON.stringify(p)).not.toContain('private');
    expect(
      await query('SELECT number FROM payment_receipts WHERE original_payment_id=?', [f.payment]),
    ).toEqual([]);
    const command = {
      kind: 'issue',
      operationId: randomUUID(),
      paymentId: f.payment,
      previewToken: p.previewToken,
    };
    const receipt = await mutatePaymentReceipt(authorities[0], command);
    expect(receipt.status).toBe('active');
    expect(await mutatePaymentReceipt(authorities[0], command)).toEqual(receipt);
    await expect(mutatePaymentReceipt(authorities[1], command)).rejects.toMatchObject({
      status: 409,
    });
    await expect(
      mutatePaymentReceipt(authorities[0], { ...command, observation: 'changed' }),
    ).rejects.toMatchObject({ status: 409 });
    await expect(
      execute('UPDATE payment_receipts SET snapshot_json=JSON_OBJECT() WHERE number=?', [
        receipt.number,
      ]),
    ).rejects.toThrow();
    await expect(
      execute('DELETE FROM payment_receipts WHERE number=?', [receipt.number]),
    ).rejects.toThrow();
  });
  it('protects live receipts and audits correction after void without mutating the snapshot', async () => {
    const f = await fixture();
    const { receipt } = await issue(f.payment);
    await expect(
      paymentSave({ ...f.pay, amount: '70.00' }, f.payment, correction()),
    ).rejects.toMatchObject({ status: 409 });
    await expect(deleteMovement('payments', f.payment, period, correction())).rejects.toMatchObject(
      { status: 409 },
    );
    await voidReceipt(receipt);
    await expect(paymentSave({ ...f.pay, amount: '70.00' }, f.payment)).rejects.toMatchObject({
      status: 403,
    });
    const c = correction();
    await paymentSave({ ...f.pay, amount: '70.00' }, f.payment, c);
    expect(await paymentSave({ ...f.pay, amount: '70.00' }, f.payment, c)).toEqual({
      id: f.payment,
    });
    const historical = await readPaymentReceipts(authorities[0], { number: receipt.number });
    expect(historical).toMatchObject({ status: 'void', snapshot: { amount: '60.25' } });
    const [audit] = await query<{ evidence_json: unknown }>(
      'SELECT evidence_json FROM payment_receipt_operations WHERE operation_id=?',
      [c.operationId],
    );
    expect(JSON.stringify(audit)).toContain('60.25');
    expect(audit.evidence_json).toMatchObject({
      reason: 'Synthetic correction',
      authorityKind: 'identity',
    });
  });
  it('detaches payment/account explicitly, preserves historical identity and replays deletion', async () => {
    const f = await fixture(null);
    const { receipt } = await issue(f.payment);
    await voidReceipt(receipt);
    const c = correction();
    await deleteMovement('payments', f.payment, period, c);
    expect(await deleteMovement('payments', f.payment, period, c)).toEqual({ ok: true });
    const m = correction();
    await membershipRemove(f.membership, period, m);
    expect(await membershipRemove(f.membership, period, m)).toEqual({ ok: true });
    expect(await query('SELECT id FROM monthly_accounts WHERE id=?', [f.account])).toEqual([]);
    const [row] = await query<{ payment_id: null; account_id: null }>(
      'SELECT payment_id,account_id FROM payment_receipts WHERE number=?',
      [receipt.number],
    );
    expect(row).toEqual({ payment_id: null, account_id: null });
    for (const op of [c, m]) {
      const [audit] = await query(
        'SELECT actor_id, evidence_json FROM payment_receipt_operations WHERE operation_id=?',
        [op.operationId],
      );
      expect(audit).toMatchObject({
        actor_id: admins[0],
        evidence_json: {
          reason: 'Synthetic correction',
          authorityKind: 'identity',
          receiptNumbers: [receipt.number],
        },
      });
    }
    await execute('UPDATE people SET activo=0 WHERE id=?', [f.person]);
    expect(await readPaymentReceipts(authorities[0], { personId: f.person })).toMatchObject({
      items: [{ number: receipt.number, snapshot: { paymentId: f.payment, accountId: f.account } }],
    });
    await execute('UPDATE people SET activo=1 WHERE id=?', [f.person]);
    await membershipAdd(f.person, period);
    expect(
      (await query('SELECT account_id FROM payment_receipts WHERE number=?', [receipt.number]))[0]
        .account_id,
    ).toBeNull();
  });
  it('retains zero obligations and enrollments as real membership blockers', async () => {
    const f = await fixture('0.00');
    const { receipt } = await issue(f.payment);
    await voidReceipt(receipt);
    await deleteMovement('payments', f.payment, period, correction());
    await expect(membershipRemove(f.membership, period, correction())).rejects.toMatchObject({
      status: 409,
    });
    expect(
      (await query('SELECT account_id FROM payment_receipts WHERE number=?', [receipt.number]))[0]
        .account_id,
    ).toBe(f.account);
  });
  it('invalidates previews after money, obligation or enrollment source changes', async () => {
    const f = await fixture();
    for (const change of [
      async () => paymentSave({ ...f.pay, amount: '60.26' }, f.payment),
      async () => execute('UPDATE monthly_accounts SET amount_due=NULL WHERE id=?', [f.account]),
      async () => {
        const [a] = await query<{ activity_id: number }>(
          'SELECT activity_id FROM period_activities WHERE period_id=?',
          [period],
        );
        await enrollmentSave({
          person_id: f.person,
          period_id: period,
          activity_id: a.activity_id,
          schedule_ids: [slot],
        });
      },
    ]) {
      const p = await previewPaymentReceipt(authorities[0], { paymentId: f.payment });
      await change();
      await expect(
        mutatePaymentReceipt(authorities[0], {
          kind: 'issue',
          operationId: randomUUID(),
          paymentId: f.payment,
          previewToken: p.previewToken,
        }),
      ).rejects.toMatchObject({ status: 409 });
    }
    const { receipt } = await issue(f.payment);
    expect(receipt.snapshot.activities).toHaveLength(1);
    const enrollment = receipt.snapshot.activities[0].enrollmentId;
    await deleteMovement('enrollments', enrollment, period);
    expect(
      ((await readPaymentReceipts(authorities[0], { number: receipt.number })) as PaymentReceipt)
        .snapshot.activities,
    ).toHaveLength(1);
    expect((await query('SELECT id FROM payments WHERE id=?', [f.payment])).length).toBe(1);
  });
  it('serializes two actors issuing the same payment and exposes the existing number', async () => {
    const f = await fixture();
    const previews = await Promise.all(
      authorities.map((t) => previewPaymentReceipt(t, { paymentId: f.payment })),
    );
    const results = await Promise.allSettled(
      authorities.map((t, i) =>
        mutatePaymentReceipt(t, {
          kind: 'issue',
          operationId: randomUUID(),
          paymentId: f.payment,
          previewToken: previews[i].previewToken,
        }),
      ),
    );
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const loser = results.find((r) => r.status === 'rejected');
    expect(loser?.status === 'rejected' && loser.reason.status).toBe(409);
    expect(
      (await query('SELECT number FROM payment_receipts WHERE active_payment_id=?', [f.payment]))
        .length,
    ).toBe(1);
  });
  it('substitutes atomically with a new number and linear same-person/period chain', async () => {
    const f = await fixture();
    const { receipt } = await issue(f.payment);
    const replacement = await issue(f.payment, authorities[0], { replaces: receipt.number });
    expect(BigInt(replacement.receipt.number)).toBeGreaterThan(BigInt(receipt.number));
    expect(await readPaymentReceipts(authorities[0], { number: receipt.number })).toMatchObject({
      status: 'replaced',
      replacedBy: replacement.receipt.number,
    });
    expect(replacement.receipt.replaces).toBe(receipt.number);
    await expect(
      previewPaymentReceipt(authorities[0], { paymentId: f.payment, replaces: receipt.number }),
    ).rejects.toMatchObject({ status: 409 });
    const other = await fixture();
    await expect(
      previewPaymentReceipt(authorities[0], {
        paymentId: other.payment,
        replaces: replacement.receipt.number,
      }),
    ).rejects.toMatchObject({ status: 409 });
  });
  it('rolls back number, links and state when audit persistence fails', async () => {
    const f = await fixture();
    const { receipt } = await issue(f.payment);
    const p = await previewPaymentReceipt(authorities[0], {
      paymentId: f.payment,
      replaces: receipt.number,
    });
    await pool.query(
      "CREATE TRIGGER receipt_audit_failure BEFORE INSERT ON payment_receipt_operations FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Synthetic audit failure'",
    );
    try {
      await expect(
        mutatePaymentReceipt(authorities[0], {
          kind: 'issue',
          operationId: randomUUID(),
          paymentId: f.payment,
          replaces: receipt.number,
          previewToken: p.previewToken,
        }),
      ).rejects.toThrow();
    } finally {
      await pool.query('DROP TRIGGER receipt_audit_failure');
    }
    expect(await readPaymentReceipts(authorities[0], { number: receipt.number })).toMatchObject({
      status: 'active',
      replacedBy: null,
    });
    expect(
      (await query('SELECT number FROM payment_receipts WHERE original_payment_id=?', [f.payment]))
        .length,
    ).toBe(1);
  });
  it('rolls back a reserved write when its terminal journal update fails', async () => {
    const f = await fixture();
    const key = randomUUID();
    const actor = authorities[0];
    const p = await previewPaymentReceipt(actor, { paymentId: f.payment });
    await reserveReceiptOperation(actor, key);
    await pool.query(
      "CREATE TRIGGER receipt_reserved_failure BEFORE UPDATE ON payment_receipt_operations FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Synthetic update failure'",
    );
    try {
      await expect(
        mutatePaymentReceipt(actor, {
          kind: 'issue',
          operationId: key,
          paymentId: f.payment,
          previewToken: p.previewToken,
        }),
      ).rejects.toThrow('Synthetic update failure');
    } finally {
      await pool.query('DROP TRIGGER receipt_reserved_failure');
    }
    expect(await resolveReceiptOperation(actor, key)).toEqual({ status: 'unconfirmed' });
    expect(
      await query('SELECT number FROM payment_receipts WHERE original_payment_id=?', [f.payment]),
    ).toEqual([]);
  });
  it('keeps financial aggregates exact and document writes legal in closed periods', async () => {
    const f = await fixture('0.00');
    const before = await query('SELECT SUM(amount) total FROM payments');
    await execute("UPDATE periods SET status='closed' WHERE id=?", [period]);
    try {
      const { receipt } = await issue(f.payment);
      expect(receipt.snapshot.balance).toBe('-60.25');
      await voidReceipt(receipt);
      await issue(f.payment, authorities[0], { replaces: receipt.number });
      await expect(
        paymentSave({ ...f.pay, amount: '100.00' }, f.payment, correction()),
      ).rejects.toMatchObject({ status: 409 });
      expect(await query('SELECT SUM(amount) total FROM payments')).toEqual(before);
    } finally {
      await execute("UPDATE periods SET status='open' WHERE id=?", [period]);
    }
  });
  it('denies invalid shared, expired, revoked and noninstitutional authority, including replay', async () => {
    const f = await fixture(null);
    const { receipt, command } = await issue(f.payment);
    expect(receipt.snapshot.balance).toBeNull();
    await expect(
      previewPaymentReceipt(
        { kind: 'legacy', owner: 'shared-admin', session: '' },
        { paymentId: f.payment },
      ),
    ).rejects.toMatchObject({
      status: 401,
    });
    await execute('UPDATE identity_sessions SET revoked_at=1 WHERE token_hash=?', [
      sessionDigest(tokens[0]),
    ]);
    try {
      await expect(mutatePaymentReceipt(authorities[0], command)).rejects.toMatchObject({
        status: 403,
      });
    } finally {
      await execute('UPDATE identity_sessions SET revoked_at=NULL WHERE token_hash=?', [
        sessionDigest(tokens[0]),
      ]);
    }
    await execute('UPDATE identity_institution SET admin_two=NULL WHERE id=1');
    try {
      await expect(
        readPaymentReceipts(authorities[1], { number: receipt.number }),
      ).rejects.toMatchObject({ status: 403 });
    } finally {
      await execute('UPDATE identity_institution SET admin_two=? WHERE id=1', [admins[1]]);
    }
    const app = createApp(
      { ...(await testCredentials()), store: memorySessions(), identityEnabled: true },
      {},
      {},
      false,
      false,
    );
    const response = await request(app)
      .get('/api/payment-receipts/' + receipt.number)
      .set('Cookie', 'prisma_identity=' + tokens[0]);
    expect(response.status).toBe(200);
    expect(response.body.number).toBe(receipt.number);
    expect((await request(app).get('/api/payment-receipts/' + receipt.number)).status).toBe(401);
  });
  it('binds protected corrections and replay to the effective shared authority', async () => {
    const f = await fixture();
    const { receipt } = await issue(f.payment);
    await voidReceipt(receipt);
    const credentials = await testCredentials();
    const app = createApp({ ...credentials, identityEnabled: false });
    const login = async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ password: credentials.password });
      expect(res.status).toBe(200);
      return String(res.headers['set-cookie'][0]).split(';')[0];
    };
    const cookie = await login();
    await request(app).get('/api/education-access/people').set('Cookie', cookie).expect(403);
    const prompt = await request(app)
      .put('/api/payments/' + f.payment)
      .set('Cookie', cookie)
      .send({ ...f.pay, amount: '71.00' });
    expect(prompt.body.details.code).toBe('RECEIPT_CORRECTION_REQUIRED');
    expect(await query('SELECT amount FROM payments WHERE id=?', [f.payment])).toEqual([
      { amount: '60.25' },
    ]);
    const key = randomUUID();
    const send = (
      server: ReturnType<typeof createApp>,
      cookies: string,
      reason = 'Shared correction',
    ) =>
      request(server)
        .put('/api/payments/' + f.payment)
        .set('Cookie', cookies)
        .set('Idempotency-Key', key)
        .set('X-Correction-Reason', reason)
        .send({ ...f.pay, amount: '71.00' });
    expect((await send(app, cookie + '; prisma_identity=' + tokens[1])).status).toBe(200);
    const [audit] = await query(
      'SELECT actor_id,evidence_json FROM payment_receipt_operations WHERE operation_id=?',
      [key],
    );
    expect(audit).toMatchObject({
      actor_id: 'shared-admin',
      evidence_json: {
        authorityKind: 'legacy',
        reason: 'Shared correction',
        before: [{ amount: '60.25' }],
      },
    });
    expect(
      (
        await request(app)
          .get('/api/payment-receipts/' + receipt.number)
          .set('Cookie', cookie)
      ).status,
    ).toBe(200);
    const individual = createApp({ ...credentials, identityEnabled: true });
    expect((await send(individual, 'prisma_identity=' + tokens[1])).status).toBe(409);
    expect((await send(individual, cookie + '; prisma_identity=' + tokens[1])).status).toBe(409);
    await request(app).post('/api/auth/logout').set('Cookie', cookie).expect(200);
    expect((await send(app, cookie)).status).toBe(401);
    const replacement = await login();
    expect((await send(app, replacement)).status).toBe(200);
    expect((await send(app, replacement, 'Different reason')).status).toBe(409);
    expect(
      await query('SELECT actor_id FROM payment_receipt_operations WHERE operation_id=?', [key]),
    ).toEqual([{ actor_id: 'shared-admin' }]);
  });
  it('manages receipts under shared authority and preserves actor ownership through replay', async () => {
    const f = await fixture();
    const credential = await testCredentials();
    const app = createApp({ ...credential, identityEnabled: true });
    const shared = request.agent(app);
    const login = () =>
      shared.post('/api/auth/login').send({ password: credential.password }).expect(200);
    const path = '/api/payment-receipts';
    const operation = (command: object) => shared.post(path + '/operations').send(command);
    await login();
    const payload = { paymentId: f.payment };
    const preview = await shared
      .post(path + '/preview')
      .send(payload)
      .expect(200);
    const requestKey = randomUUID();
    await shared
      .post(path + '/operation-reservation')
      .set('Idempotency-Key', requestKey.toUpperCase())
      .expect(200);
    await shared
      .get(path + '/operation-status')
      .set('Idempotency-Key', requestKey)
      .expect(200, { status: 'unconfirmed' });
    const issueCommand = {
      ...payload,
      kind: 'issue',
      operationId: requestKey,
      previewToken: preview.body.previewToken,
    };
    const issued = (
      await operation({ ...issueCommand, operationId: requestKey.toUpperCase() }).expect(200)
    ).body;
    expect(issued).toMatchObject({
      actorId: 'shared-admin',
      snapshot: { recipient: f.pay.recipient },
    });
    expect(
      (await shared.get(path).query({ person_id: f.person }).expect(200)).body.items[0],
    ).toEqual(issued);
    await shared.post('/api/auth/logout').expect(200);
    await operation(issueCommand).expect(401);
    await request(app)
      .post(path + '/operations')
      .set('Cookie', 'prisma_identity=' + tokens[0])
      .send(issueCommand)
      .expect(409);
    await login();
    expect((await operation(issueCommand).expect(200)).body).toEqual(issued);
    const result = await shared
      .post(path + '/operation-cancellation')
      .set('Idempotency-Key', requestKey)
      .send({ cancel: true })
      .expect(200);
    expect(result.body).toEqual({ status: 'confirmed', receiptNumber: issued.number });
    const voidCommand = {
      kind: 'void',
      operationId: randomUUID(),
      receiptNumber: issued.number,
      reason: 'Synthetic void',
    };
    expect(
      (
        await operation({
          ...voidCommand,
          operationId: voidCommand.operationId.toUpperCase(),
        }).expect(200)
      ).body,
    ).toMatchObject({
      status: 'void',
      endedBy: 'shared-admin',
    });
    await operation(voidCommand).expect(200);
    const replacement = { ...payload, replaces: issued.number };
    const nextPreview = await shared
      .post(path + '/preview')
      .send(replacement)
      .expect(200);
    const replaceCommand = {
      ...replacement,
      kind: 'issue',
      operationId: randomUUID(),
      previewToken: nextPreview.body.previewToken,
    };
    await shared
      .post(path + '/operation-reservation')
      .set('Idempotency-Key', replaceCommand.operationId)
      .expect(200);
    const replaced = (
      await operation({
        ...replaceCommand,
        operationId: replaceCommand.operationId.toUpperCase(),
      }).expect(200)
    ).body;
    await shared
      .get(path + '/operation-status')
      .set('Idempotency-Key', replaceCommand.operationId)
      .expect(200, { status: 'confirmed', receiptNumber: replaced.number });
    expect(replaced).toMatchObject({ actorId: 'shared-admin', replaces: issued.number });
    expect((await operation(replaceCommand).expect(200)).body).toEqual(replaced);
    expect((await shared.get(path + '/' + issued.number).expect(200)).body).toMatchObject({
      status: 'replaced',
      actorId: 'shared-admin',
      endedBy: 'shared-admin',
      replacedBy: replaced.number,
    });
    expect(
      await query('SELECT actor_id FROM payment_receipt_operations WHERE operation_id IN (?,?,?)', [
        issueCommand.operationId,
        voidCommand.operationId,
        replaceCommand.operationId,
      ]),
    ).toEqual(Array.from({ length: 3 }, () => ({ actor_id: 'shared-admin' })));
    await shared.get('/api/education-access/people').expect(403);
  });
  it('replays individual historical evidence unchanged and revalidates session ownership inside the transaction', async () => {
    const f = await fixture();
    const { receipt } = await issue(f.payment);
    await voidReceipt(receipt);
    const c = correction();
    const input = paymentSchema.parse({ ...f.pay, amount: '72.00' });
    const evidence = {
      kind: 'payment-update',
      originalId: f.payment,
      receiptNumbers: [receipt.number],
      before: [{ amount: '60.25' }],
    };
    const requestHash = receiptFingerprint({
      kind: 'payment-update',
      id: f.payment,
      input,
      reason: 'Synthetic correction',
    });
    await execute(
      'INSERT INTO payment_receipt_operations(operation_id,actor_id,request_hash,result_json,evidence_json) VALUES (?,?,?,?,?)',
      [
        c.operationId,
        admins[0],
        requestHash,
        JSON.stringify({ id: f.payment }),
        JSON.stringify(evidence),
      ],
    );
    await expect(
      paymentSave(input, f.payment, { ...c, authority: { ...authorities[0], owner: admins[1] } }),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      paymentSave(input, f.payment, {
        ...c,
        authority: {
          kind: 'legacy',
          owner: 'shared-admin',
          session: randomBytes(32).toString('hex'),
        },
      }),
    ).rejects.toMatchObject({ status: 401 });
    expect(await paymentSave(input, f.payment, c)).toEqual({ id: f.payment });
    expect(
      await query(
        'SELECT actor_id,evidence_json FROM payment_receipt_operations WHERE operation_id=?',
        [c.operationId],
      ),
    ).toEqual([{ actor_id: admins[0], evidence_json: evidence }]);
    expect(await query('SELECT amount FROM payments WHERE id=?', [f.payment])).toEqual([
      { amount: '60.25' },
    ]);
  });
  it('leaves portal/admissions/pilot unchanged and has no retroactive issuer', async () => {
    expect(await query('SELECT * FROM portal_access_state')).toEqual(portal);
    const f = await fixture();
    expect(
      await query('SELECT number FROM payment_receipts WHERE original_payment_id=?', [f.payment]),
    ).toEqual([]);
    await peopleTransaction(async (db) => {
      const [r] = await query<{ n: number }>(
        "SELECT COUNT(*) n FROM payment_receipts WHERE status='active' AND (payment_id IS NULL OR account_id IS NULL)",
        [],
        db,
      );
      expect(Number(r.n)).toBe(0);
    });
  });
  it('serializes issue versus payment edits and deletion without orphaning a receipt', async () => {
    for (const kind of ['update', 'delete'] as const) {
      const f = await fixture();
      const p = await previewPaymentReceipt(authorities[0], { paymentId: f.payment });
      const results = await Promise.allSettled([
        mutatePaymentReceipt(authorities[0], {
          kind: 'issue',
          operationId: randomUUID(),
          paymentId: f.payment,
          previewToken: p.previewToken,
        }),
        kind === 'update'
          ? paymentSave({ ...f.pay, amount: '71.00' }, f.payment, correction())
          : deleteMovement('payments', f.payment, period, correction()),
      ]);
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      const rows = await query<{ number: string; amount: string }>(
        'SELECT CAST(r.number AS CHAR) number,p.amount FROM payment_receipts r JOIN payments p ON p.id=r.payment_id WHERE r.original_payment_id=?',
        [f.payment],
      );
      if (results[0].status === 'fulfilled') expect(rows).toMatchObject([{ amount: '60.25' }]);
      else expect(rows).toHaveLength(0);
    }
  });
  it('serializes void, substitution and deletion while preserving one linear chain', async () => {
    const f = await fixture(null);
    const { receipt } = await issue(f.payment);
    const p = await previewPaymentReceipt(authorities[0], {
      paymentId: f.payment,
      replaces: receipt.number,
    });
    const results = await Promise.allSettled([
      mutatePaymentReceipt(authorities[0], {
        kind: 'issue',
        operationId: randomUUID(),
        paymentId: f.payment,
        replaces: receipt.number,
        previewToken: p.previewToken,
      }),
      voidReceipt(receipt),
      deleteMovement('payments', f.payment, period, correction()),
    ]);
    expect(results.some((r) => r.status === 'fulfilled')).toBe(true);
    const [original] = await query<{
      status: string;
      replaced_by: string | null;
      payment_id: number | null;
    }>(
      'SELECT status,CAST(replaced_by AS CHAR) replaced_by,payment_id FROM payment_receipts WHERE number=?',
      [receipt.number],
    );
    if (original.status === 'replaced') {
      expect(original.replaced_by).not.toBeNull();
      expect(
        (await query('SELECT number FROM payment_receipts WHERE active_payment_id=?', [f.payment]))
          .length,
      ).toBe(1);
    } else expect(original.status).toBe('void');
    expect(
      (
        await query(
          "SELECT number FROM payment_receipts WHERE original_payment_id=? AND status='active' AND payment_id IS NULL",
          [f.payment],
        )
      ).length,
    ).toBe(0);
  });
  it('serializes obligation and enrollment changes with emission; membership cannot disappear with payments', async () => {
    for (const kind of ['obligation', 'enrollment', 'membership'] as const) {
      const f = await fixture();
      const p = await previewPaymentReceipt(authorities[0], { paymentId: f.payment });
      const [a] = await query<{ activity_id: number }>(
        'SELECT activity_id FROM period_activities WHERE period_id=?',
        [period],
      );
      const change = () =>
        kind === 'obligation'
          ? peopleTransaction((db) =>
              execute('UPDATE monthly_accounts SET amount_due=NULL WHERE id=?', [f.account], db),
            )
          : kind === 'enrollment'
            ? enrollmentSave({
                person_id: f.person,
                period_id: period,
                activity_id: a.activity_id,
                schedule_ids: [slot],
              })
            : membershipRemove(f.membership, period, correction());
      const results = await Promise.allSettled([
        mutatePaymentReceipt(authorities[0], {
          kind: 'issue',
          operationId: randomUUID(),
          paymentId: f.payment,
          previewToken: p.previewToken,
        }),
        change(),
      ]);
      if (results[0].status === 'fulfilled')
        expect(results[0].value.snapshot).toMatchObject({ obligation: '100.00', activities: [] });
      else expect(results[0].reason.status).toBe(409);
      if (kind === 'membership') expect(results[1].status).toBe('rejected');
      expect(
        (await query('SELECT id FROM period_memberships WHERE id=?', [f.membership])).length,
      ).toBe(1);
    }
  });
  it('rolls back explicit unlinking and physical deletion together on audit failure', async () => {
    const f = await fixture(null);
    const { receipt } = await issue(f.payment);
    await voidReceipt(receipt);
    await pool.query(
      "CREATE TRIGGER receipt_unlink_failure BEFORE INSERT ON payment_receipt_operations FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Synthetic audit failure'",
    );
    try {
      await expect(deleteMovement('payments', f.payment, period, correction())).rejects.toThrow();
    } finally {
      await pool.query('DROP TRIGGER receipt_unlink_failure');
    }
    expect(
      (await query('SELECT payment_id FROM payment_receipts WHERE number=?', [receipt.number]))[0]
        .payment_id,
    ).toBe(f.payment);
    expect((await query('SELECT id FROM payments WHERE id=?', [f.payment])).length).toBe(1);
  });
  it('enforces active uniqueness, live references and immutable identity in MySQL', async () => {
    const f = await fixture();
    const { receipt } = await issue(f.payment);
    await expect(
      execute('UPDATE payment_receipts SET payment_id=NULL WHERE number=?', [receipt.number]),
    ).rejects.toThrow();
    await expect(
      execute(
        'UPDATE payment_receipts SET original_person_id=original_person_id+1 WHERE number=?',
        [receipt.number],
      ),
    ).rejects.toThrow();
    await expect(execute('DELETE FROM payments WHERE id=?', [f.payment])).rejects.toThrow();
    await expect(
      execute(
        `INSERT INTO payment_receipts(original_person_id,original_period_id,original_payment_id,original_account_id,payment_id,account_id,status,snapshot_json,actor_id)
       SELECT original_person_id,original_period_id,original_payment_id,original_account_id,payment_id,account_id,status,snapshot_json,actor_id FROM payment_receipts WHERE number=?`,
        [receipt.number],
      ),
    ).rejects.toMatchObject({ code: 'ER_DUP_ENTRY' });
  });
  it('allows only one of two simultaneous substitutions of the same predecessor', async () => {
    const f = await fixture();
    const { receipt } = await issue(f.payment);
    const previews = await Promise.all(
      authorities.map((t) =>
        previewPaymentReceipt(t, { paymentId: f.payment, replaces: receipt.number }),
      ),
    );
    const results = await Promise.allSettled(
      authorities.map((t, i) =>
        mutatePaymentReceipt(t, {
          kind: 'issue',
          operationId: randomUUID(),
          paymentId: f.payment,
          replaces: receipt.number,
          previewToken: previews[i].previewToken,
        }),
      ),
    );
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(
      (await query('SELECT number FROM payment_receipts WHERE replaces=?', [receipt.number]))
        .length,
    ).toBe(1);
  });
  it('rejects rewriting or removing an established successor', async () => {
    const f = await fixture();
    const first = await issue(f.payment);
    const second = await issue(f.payment, authorities[0], { replaces: first.receipt.number });
    const third = await issue(f.payment, authorities[0], { replaces: second.receipt.number });
    // This backward rewrite previously succeeded and formed a cycle.
    await expect(
      execute('UPDATE payment_receipts SET replaced_by=? WHERE number=?', [
        first.receipt.number,
        second.receipt.number,
      ]),
    ).rejects.toThrow();
    await expect(
      execute('UPDATE payment_receipts SET replaced_by=NULL WHERE number=?', [
        first.receipt.number,
      ]),
    ).rejects.toThrow();
    expect(
      await readPaymentReceipts(authorities[0], { number: second.receipt.number }),
    ).toMatchObject({
      replacedBy: third.receipt.number,
    });
  });
  it('rejects self references and nonreciprocal successors even for the same person', async () => {
    const f = await fixture();
    const first = await issue(f.payment);
    await voidReceipt(first.receipt);
    const other = await issue(f.payment);
    for (const successor of [first.receipt.number, other.receipt.number])
      await expect(
        execute("UPDATE payment_receipts SET status='replaced',replaced_by=? WHERE number=?", [
          successor,
          first.receipt.number,
        ]),
      ).rejects.toThrow();
    const stranger = await fixture();
    const foreign = await issue(stranger.payment);
    await expect(
      execute("UPDATE payment_receipts SET status='replaced',replaced_by=? WHERE number=?", [
        foreign.receipt.number,
        first.receipt.number,
      ]),
    ).rejects.toThrow();
  });
  it('rejects NULL, empty and blank reasons for void and replacement states', async () => {
    for (const reason of [null, '', '   ']) {
      const f = await fixture();
      const { receipt } = await issue(f.payment);
      await expect(
        execute(
          "UPDATE payment_receipts SET status='void',ended_at=CURRENT_TIMESTAMP(3),ended_by=?,reason=? WHERE number=?",
          [admins[0], reason, receipt.number],
        ),
      ).rejects.toThrow();
      await expect(
        execute(
          "UPDATE payment_receipts SET status='replaced',ended_at=CURRENT_TIMESTAMP(3),ended_by=?,reason=?,replaced_by=? WHERE number=?",
          [admins[0], reason, receipt.number, receipt.number],
        ),
      ).rejects.toThrow();
    }
  });

  it('rejects forged initial successor and predecessor links through direct inserts', async () => {
    const f = await fixture();
    const { receipt } = await issue(f.payment);
    await voidReceipt(receipt);
    const columns =
      'number,original_person_id,original_period_id,original_payment_id,original_account_id,payment_id,account_id,status,snapshot_json,actor_id,ended_at,ended_by,reason,replaces,replaced_by';
    const copy =
      'original_person_id,original_period_id,original_payment_id,original_account_id,payment_id,account_id';
    for (const [predecessor, successor] of [
      [null, '9000000000000'],
      ['9000000000000', null],
      [receipt.number, null],
    ]) {
      // Forged terminal states must not bypass normal insertion rules.
      const number = predecessor === receipt.number ? '0' : '9000000000000';
      await expect(
        execute(
          'INSERT INTO payment_receipts(' +
            columns +
            ') SELECT ?, ' +
            copy +
            ",'replaced',snapshot_json,actor_id,CURRENT_TIMESTAMP(3),actor_id,'Forged chain',?,? FROM payment_receipts WHERE number=?",
          [number, predecessor, successor, receipt.number],
        ),
      ).rejects.toThrow();
    }
    await expect(
      execute('UPDATE payment_receipts SET replaces=number WHERE number=?', [receipt.number]),
    ).rejects.toThrow();
  });
});
