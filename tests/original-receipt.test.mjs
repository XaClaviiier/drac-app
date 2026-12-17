import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { transformSync } from 'esbuild';

const source = readFileSync(new URL('../src/lib/originalReceipt.ts', import.meta.url), 'utf8');
const js = transformSync(source, { loader: 'ts', format: 'esm' }).code;
const receipt = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);

test('a new normal invoice without an original receipt number is flagged', () => {
  assert.equal(receipt.originalReceiptMissing({ createdAt: '2026-12-16 08:00:00' }), true);
  assert.equal(receipt.originalReceiptMissing({ createdAt: '2027-01-02 10:00:00', manualReceiptNumber: '   ' }), true);
  assert.equal(receipt.originalReceiptMissing({ manualReceiptNumber: null }), true, 'an invoice just created in this session has no createdAt yet');
});

test('an invoice that has a receipt number is never flagged', () => {
  assert.equal(receipt.originalReceiptMissing({ createdAt: '2026-12-20 08:00:00', manualReceiptNumber: 'A-123' }), false);
});

test('invoices created before the rule starts are left alone', () => {
  assert.equal(receipt.originalReceiptMissing({ createdAt: '2026-12-15 23:59:59' }), false);
  assert.equal(receipt.originalReceiptMissing({ createdAt: '2026-03-01 09:00:00' }), false);
});

test('goodwill invoices and a missing invoice are not flagged', () => {
  assert.equal(receipt.originalReceiptMissing({ billingTreatment: 'goodwill', createdAt: '2026-12-20 08:00:00' }), false);
  assert.equal(receipt.originalReceiptMissing(undefined), false);
  assert.equal(receipt.originalReceiptMissing(null), false);
});

test('the warning text is the same wherever it is shown', () => {
  assert.equal(receipt.ORIGINAL_RECEIPT_MISSING_LABEL, 'Nota asli belum diisi');
});

test('the work order timeline and the invoice list use the same rule and label', () => {
  for (const file of ['src/pages/WorkOrderTimeline.tsx', 'src/pages/SalesInvoice.tsx', 'src/pages/work-orders/workOrderListParts.tsx']) {
    const text = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
    assert.match(text, /originalReceiptMissing/, `${file} must use the shared rule`);
    assert.match(text, /OriginalReceiptFill|ORIGINAL_RECEIPT_MISSING_LABEL/, `${file} must show the shared warning`);
  }
  const fill = readFileSync(new URL('../src/components/OriginalReceiptFill.tsx', import.meta.url), 'utf8');
  assert.match(fill, /ORIGINAL_RECEIPT_MISSING_LABEL/, 'the fill control carries the shared label');
});
