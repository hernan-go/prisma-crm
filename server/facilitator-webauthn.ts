import {
  generateRegistrationOptions,
  generateAuthenticationOptions,
  verifyRegistrationResponse,
  verifyAuthenticationResponse,
  type RegistrationResponseJSON,
  type AuthenticationResponseJSON,
} from '@simplewebauthn/server';
import { z } from 'zod';
import { execute, query, type Connection } from './db.js';
import type { PaymentAuthority } from './payment-authority.js';
import {
  atomic,
  audit,
  bearerDigest,
  crmBinding,
  denied,
  digest,
  issue,
  mutationOperation,
  owner,
  privileged,
  secret,
  time,
} from './facilitator-store.js';

type RP = { origin: string; rpID: string };
type Challenge = {
  user_id: string;
  revision: number;
  purpose: string;
  binding: Buffer | null;
  crm_binding: Buffer | null;
  expires_at: number;
};
async function challenge(db: Connection, value: string, purpose: string, binding: Buffer | null) {
  const [row] = await query<Challenge>(
    'SELECT user_id,revision,purpose,binding,crm_binding,expires_at FROM facilitator_challenges WHERE digest=? AND emergency_epoch=(SELECT emergency_epoch FROM portal_access_state WHERE id=1 FOR UPDATE) AND consumed_at IS NULL FOR UPDATE',
    [digest(value)],
    db,
  );
  if (
    !row ||
    row.purpose !== purpose ||
    (binding ? !row.binding?.equals(binding) : row.binding !== null)
  )
    throw denied();
  const authority = await owner(db, row.user_id);
  const now = await time(db);
  if (row.revision !== authority.revision || now >= row.expires_at) throw denied();
  await execute(
    'UPDATE facilitator_challenges SET consumed_at=? WHERE digest=?',
    [now, digest(value)],
    db,
  );
  return row;
}

// Only the supervised local CLI may issue enrollment authority.
export function supervise(
  user: string,
  action: 'enroll' | 'recover' | 'revoke',
  delegate: boolean,
  confirmation: { operator: string; evidence: string; database: string; serverUUID: string },
) {
  z.uuid().parse(user);
  z.uuid().parse(confirmation.operator);
  z.uuid().parse(confirmation.evidence);
  return atomic(async (db) => {
    const [target] = await query<{ uuid: string; database_name: string }>(
      'SELECT @@server_uuid uuid,DATABASE() database_name',
      [],
      db,
    );
    if (target.uuid !== confirmation.serverUUID || target.database_name !== confirmation.database)
      throw denied();
    const [operator] = await query(
      `SELECT u.id FROM identity_users u
       JOIN identity_user_roles r ON r.user_id=u.id AND r.role='admin'
       JOIN identity_institution i ON i.id=1 AND u.id IN (i.admin_one,i.admin_two)
       WHERE u.id=? AND u.status='enabled' FOR UPDATE`,
      [confirmation.operator],
      db,
    );
    if (!operator) throw denied();
    await execute(
      'INSERT INTO facilitator_owners(user_id,can_delegate) VALUES (?,?) ON DUPLICATE KEY UPDATE revision=revision+1,can_delegate=?',
      [user, delegate, delegate],
      db,
    );
    const authority = await owner(db, user);
    const now = await time(db);
    await execute(
      "UPDATE facilitator_sessions SET revoked_at=? WHERE user_id=? AND kind='owner' AND revoked_at IS NULL",
      [now, user],
      db,
    );
    await execute(
      'UPDATE facilitator_challenges SET consumed_at=? WHERE user_id=? AND consumed_at IS NULL',
      [now, user],
      db,
    );
    if (action !== 'enroll')
      await execute(
        'UPDATE facilitator_keys SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL',
        [now, user],
        db,
      );
    await audit(
      db,
      confirmation.operator,
      'supervised.' + action + (delegate ? '.delegate' : ''),
      user,
      null,
      null,
      undefined,
      { evidence: confirmation.evidence },
    );
    if (action === 'revoke') return null;
    const ticket = secret();
    await execute(
      "INSERT INTO facilitator_challenges(digest,user_id,purpose,revision,expires_at,emergency_epoch) VALUES (?,?,'enroll',?,?,(SELECT emergency_epoch FROM portal_access_state WHERE id=1))",
      [digest(ticket), user, authority.revision, now + 300000],
      db,
    );
    return ticket;
  }, false);
}

export function begin(
  rp: RP,
  kind: 'register' | 'verify',
  value: string,
  browser: string,
  crm?: PaymentAuthority,
  recovery: string[] = [],
  maintenanceActor?: string,
) {
  return atomic(async (db) => {
    if (maintenanceActor !== undefined) await checkMaintenance(db, kind, crm, maintenanceActor);
    const user =
      kind === 'register'
        ? (await challenge(db, value, 'enroll', null)).user_id
        : z.uuid().parse(value);
    const authority = await owner(db, user);
    if (kind === 'register' && recovery.length) {
      const events = await query<{ operation_id: string; event: string }>(
        `SELECT operation_id,event FROM facilitator_events WHERE actor_id=?
          AND event IN ('key.register','key.cancelled')
          AND operation_id IN (${recovery.map(() => '?').join(',')}) FOR UPDATE`,
        [user, ...recovery.map((reference) => mutationOperation(user, 'key', reference))],
        db,
      );
      const event = events[0];
      if (event) {
        return {
          enrollmentUser: user,
          operation: recovery.find(
            (id) => mutationOperation(user, 'key', id) === event.operation_id,
          ),
          state: event.event === 'key.register' ? 'confirmed' : 'cancelled',
        } as const;
      }
    }
    const binding = kind === 'verify' && crm ? await crmBinding(db, crm, user) : null;
    const keys = await query<{ credential_id: Buffer }>(
      'SELECT credential_id FROM facilitator_keys WHERE user_id=? AND revoked_at IS NULL FOR UPDATE',
      [user],
      db,
    );
    const credentials = keys.map((key) => ({ id: key.credential_id.toString('base64url') }));
    if (kind === 'verify' && !credentials.length) throw denied();
    await execute(
      'UPDATE facilitator_challenges SET consumed_at=? WHERE binding=? AND consumed_at IS NULL',
      [await time(db), bearerDigest(browser)],
      db,
    );
    const options =
      kind === 'register'
        ? await generateRegistrationOptions({
            rpName: 'OBERON-SYSTEM',
            rpID: rp.rpID,
            userID: new TextEncoder().encode(user),
            userName: user,
            attestationType: 'none',
            excludeCredentials: credentials,
            authenticatorSelection: { userVerification: 'required', residentKey: 'preferred' },
          })
        : await generateAuthenticationOptions({
            rpID: rp.rpID,
            userVerification: 'required',
            allowCredentials: credentials,
          });
    await execute(
      'INSERT INTO facilitator_challenges(digest,user_id,purpose,binding,crm_binding,revision,expires_at,emergency_epoch) VALUES (?,?,?,?,?,?,?,(SELECT emergency_epoch FROM portal_access_state WHERE id=1))',
      [
        digest(options.challenge),
        user,
        kind,
        bearerDigest(browser),
        binding,
        authority.revision,
        (await time(db)) + 120000,
      ],
      db,
    );
    return kind === 'register' ? { ...options, enrollmentUser: user } : options;
  }, maintenanceActor === undefined);
}

export async function finish(
  rp: RP,
  kind: 'register' | 'verify',
  value: string,
  browser: string,
  previous: string,
  raw: unknown,
  crm?: PaymentAuthority,
  operation?: string,
  maintenance = false,
) {
  const result = await atomic(async (db) => {
    if (maintenance) await checkMaintenance(db, kind, crm, previous);
    const row = await challenge(db, value, kind, bearerDigest(browser));
    const user = row.user_id;
    const expected = {
      expectedChallenge: value,
      expectedOrigin: rp.origin,
      expectedRPID: rp.rpID,
      requireUserVerification: true,
    };
    if (kind === 'register') {
      const verified = await verifyRegistrationResponse({
        ...expected,
        response: raw as RegistrationResponseJSON,
      }).catch(() => null);
      if (!verified?.verified || !verified.registrationInfo || (await time(db)) >= row.expires_at)
        return null;
      const key = verified.registrationInfo.credential;
      await execute(
        'INSERT INTO facilitator_keys(credential_id,user_id,public_key,sign_count) VALUES (?,?,?,?)',
        [Buffer.from(key.id, 'base64url'), user, Buffer.from(key.publicKey), key.counter],
        db,
      );
      await audit(
        db,
        user,
        'key.register',
        user,
        null,
        null,
        operation ? mutationOperation(user, 'key', operation) : undefined,
      );
      return { registered: true };
    }
    const parsed = z
      .object({
        id: z.base64url(),
        response: z.object({ userHandle: z.string().nullable().optional() }),
      })
      .safeParse(raw);
    if (!parsed.success) return null;
    const handle = parsed.data.response.userHandle;
    if (handle && handle !== Buffer.from(user).toString('base64url')) return null;
    const binding = crm ? await crmBinding(db, crm, user) : null;
    if (binding ? !row.crm_binding?.equals(binding) : row.crm_binding) throw denied();
    const keyId = Buffer.from(parsed.data.id, 'base64url');
    const [key] = await query<{ public_key: Buffer; sign_count: number }>(
      'SELECT public_key,sign_count FROM facilitator_keys WHERE user_id=? AND credential_id=? AND revoked_at IS NULL FOR UPDATE',
      [user, keyId],
      db,
    );
    if (!key) return null;
    const verified = await verifyAuthenticationResponse({
      ...expected,
      response: raw as AuthenticationResponseJSON,
      credential: {
        id: parsed.data.id,
        publicKey: new Uint8Array(key.public_key),
        counter: Number(key.sign_count),
      },
    }).catch(() => null);
    if (!verified?.verified || (await time(db)) >= row.expires_at) return null;
    await execute(
      'UPDATE facilitator_keys SET sign_count=? WHERE credential_id=?',
      [verified.authenticationInfo.newCounter, keyId],
      db,
    );
    const token = await issue(db, user, 'owner', row.revision, previous);
    const proof = secret();
    await execute(
      'UPDATE facilitator_sessions SET browser_binding=?,authority_proof=?,crm_binding=? WHERE digest=?',
      [bearerDigest(browser), bearerDigest(proof), binding, bearerDigest(token)],
      db,
    );
    if (maintenance && crm) await crmBinding(db, crm, user);
    return { token, proof };
  }, !maintenance);
  if (!result) throw denied();
  return result;
}

async function checkMaintenance(
  db: Connection,
  kind: string,
  crm: PaymentAuthority | undefined,
  previous: string,
) {
  if (kind !== 'verify' || crm?.kind !== 'identity') throw denied();
  await crmBinding(db, crm, crm.owner);
  if (previous) {
    const [prior] = await query<{ id: string }>(
      'SELECT id FROM facilitator_sessions WHERE digest=? FOR UPDATE',
      [bearerDigest(previous)],
      db,
    );
    if (prior) await privileged(db, prior);
  }
}
