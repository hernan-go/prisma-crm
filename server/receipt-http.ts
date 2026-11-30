import { Router } from 'express';
import { z } from 'zod';
import {
  previewPaymentReceipt,
  mutatePaymentReceipt,
  readPaymentReceipts,
  reserveReceiptOperation,
  resolveReceiptOperation,
} from './payment-receipts.js';

export const paymentReceiptRouter = Router();
const id = z.coerce.number().int().positive();
paymentReceiptRouter.get('/', async (req, res) =>
  res.json(
    await readPaymentReceipts(res.locals.paymentAuthority, {
      personId: id.parse(req.query.person_id),
      ...(req.query.period_id ? { periodId: id.parse(req.query.period_id) } : {}),
      ...(req.query.before ? { before: z.string().parse(req.query.before) } : {}),
    }),
  ),
);
const operationKey = (req: import('express').Request) =>
  z.tuple([z.uuid().regex(/^[a-f0-9-]+$/)]).parse(req.headersDistinct['idempotency-key'])[0];

paymentReceiptRouter.post('/operation-reservation', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(await reserveReceiptOperation(res.locals.paymentAuthority, operationKey(req)));
});
paymentReceiptRouter.get('/operation-status', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(await resolveReceiptOperation(res.locals.paymentAuthority, operationKey(req)));
});
paymentReceiptRouter.post('/operation-cancellation', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  z.object({ cancel: z.literal(true) })
    .strict()
    .parse(req.body);
  res.json(await resolveReceiptOperation(res.locals.paymentAuthority, operationKey(req), true));
});
paymentReceiptRouter.get('/:number', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(
    await readPaymentReceipts(res.locals.paymentAuthority, {
      number: z.string().parse(req.params.number),
    }),
  );
});
paymentReceiptRouter.post('/preview', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(await previewPaymentReceipt(res.locals.paymentAuthority, req.body));
});
paymentReceiptRouter.post('/operations', async (req, res) =>
  res.json(await mutatePaymentReceipt(res.locals.paymentAuthority, req.body)),
);
