import { query, type Connection } from './db.js';
import { authorizePayment, type PaymentAuthority } from './payment-authority.js';
import { AppError } from './errors.js';

// Deliberately independent from education_state and educational entitlements.
export async function authorizeReceipt(db: Connection, authority: PaymentAuthority | undefined) {
  return (await authorizePayment(db, authority)).owner;
}
export async function receiptSchema(db: Connection, required = true) {
  const rows = await query<{ name: string }>(
    "SELECT name FROM schema_migrations WHERE name='024.sql'",
    [],
    db,
  );
  if (rows.length) return true;
  const partial = await query<{ name: string }>(
    "SELECT TABLE_NAME name FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('payment_receipts','payment_receipt_operations')",
    [],
    db,
  );
  if (required || partial.length)
    throw new AppError(503, 'Recibos no disponibles: verificar migración 024.');
  return false;
}
