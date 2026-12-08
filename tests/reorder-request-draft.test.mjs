import assert from 'node:assert/strict';
import test from 'node:test';
import { transformSync } from 'esbuild';

const source = await import('node:fs').then(fs => fs.readFileSync(new URL('../src/lib/reorderRequestDraft.ts', import.meta.url), 'utf8'));
const { selectionBranch, buildRequestItems } = await import(`data:text/javascript;base64,${Buffer.from(transformSync(source, { loader: 'ts', format: 'esm' }).code).toString('base64')}`);

const line = (itemId, branchId, suggestedQty = 4) => ({ key: `${branchId}:${itemId}`, itemId, branchId, suggestedQty });

test('selection must be non-empty and belong to a single branch', () => {
  assert.deepEqual(selectionBranch([]), { ok: false, reason: 'empty' });
  assert.deepEqual(selectionBranch([line('I1', 'A'), line('I2', 'A')]), { ok: true, branchId: 'A' });
  assert.deepEqual(selectionBranch([line('I1', 'A'), line('I2', 'B')]), { ok: false, reason: 'multi-branch' });
});

test('request items default to the suggested quantity and honour edited quantities', () => {
  const result = buildRequestItems([line('I1', 'A', 4), line('I2', 'A', 7)], { 'A:I2': '10' });
  assert.deepEqual(result, { ok: true, items: [{ itemId: 'I1', quantity: 4, note: '' }, { itemId: 'I2', quantity: 10, note: '' }] });
});

test('a line with no suggestion still needs an explicit quantity of at least 1', () => {
  assert.equal(buildRequestItems([line('I1', 'A', 0)], {}).ok, false);
  assert.deepEqual(buildRequestItems([line('I1', 'A', 0)], { 'A:I1': '2' }).items, [{ itemId: 'I1', quantity: 2, note: '' }]);
});

test('fractional, zero, negative and blank quantities are rejected with the offending key', () => {
  for (const bad of ['1.5', '0', '-3', '', 'abc']) {
    const result = buildRequestItems([line('I1', 'A', 4)], { 'A:I1': bad });
    assert.equal(result.ok, false, `quantity "${bad}" must be rejected`);
    assert.equal(result.key, 'A:I1');
  }
});
