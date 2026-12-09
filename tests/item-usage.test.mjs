import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { transformSync } from 'esbuild';

async function loadModule(path) {
  const code = transformSync(readFileSync(new URL(path, import.meta.url), 'utf8'), { loader: 'ts', format: 'esm' }).code;
  return import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
}
const { usageForBranch, branchMinimumInputs, branchMinimumsPayload, validateBranchMinimumInputs } = await loadModule('../src/lib/itemUsage.ts');
const { isBelowBranchMinimum } = await loadModule('../src/lib/reorderRules.ts');
const { defaultItemColumns, itemColumnLabels, restoreItemColumns } = await loadModule('../src/lib/itemListColumns.ts');

const rows = [
  { itemId: 'I1', branchId: 'A', usedQty: 11, movementCount: 2, avgPerWeek: 2.6, lastUsedAt: '2026-11-10 10:00:00' },
  { itemId: 'I1', branchId: 'B', usedQty: 6, movementCount: 1, avgPerWeek: 1.4, lastUsedAt: '2026-11-20 09:00:00' },
  { itemId: 'I2', branchId: 'A', usedQty: 0, movementCount: 2, avgPerWeek: 0, lastUsedAt: null },
];

test('usage is summed across branches for ALL and filtered for one branch', () => {
  const all = usageForBranch(rows, 'ALL');
  assert.deepEqual(all.get('I1'), { usedQty: 17, avgPerWeek: 4, lastUsedAt: '2026-11-20 09:00:00' });
  assert.equal(usageForBranch(rows, 'A').get('I1').usedQty, 11);
  assert.equal(usageForBranch(rows, 'B').get('I2'), undefined);
  assert.equal(usageForBranch([], 'A').size, 0);
});

test('branch minimum inputs round-trip: blank minimum is skipped, explicit zero is kept', () => {
  const item = { branchMinimums: [{ branchId: 'A', minimumStock: 0, targetStock: null }, { branchId: 'B', minimumStock: 4, targetStock: 9 }] };
  const inputs = branchMinimumInputs(item, [{ id: 'A' }, { id: 'B' }, { id: 'C' }]);
  assert.deepEqual(inputs, [
    { branchId: 'A', minimum: '0', target: '' },
    { branchId: 'B', minimum: '4', target: '9' },
    { branchId: 'C', minimum: '', target: '' },
  ]);
  assert.deepEqual(branchMinimumsPayload(inputs), [
    { branchId: 'A', minimumStock: 0, targetStock: null },
    { branchId: 'B', minimumStock: 4, targetStock: 9 },
  ]);
});

test('branch minimum validation rejects bad numbers and a target below the minimum', () => {
  const ok = [{ branchId: 'A', minimum: '3', target: '' }];
  assert.equal(validateBranchMinimumInputs(ok), null);
  for (const minimum of ['-1', '1.5', 'abc', '2147483648']) {
    assert.match(validateBranchMinimumInputs([{ branchId: 'A', minimum, target: '' }]), /minimum/i);
  }
  assert.match(validateBranchMinimumInputs([{ branchId: 'A', minimum: '5', target: '2' }]), /target/i);
  assert.equal(validateBranchMinimumInputs([{ branchId: 'A', minimum: '', target: '' }]), null);
  assert.match(validateBranchMinimumInputs([{ branchId: 'A', minimum: '', target: '4' }]), /minimum/i, 'target without a minimum is meaningless');
});

test('red stock follows the branch minimum, falling back to the global one', () => {
  const item = { type: 'Persediaan', minimumStock: 5, branchMinimums: [{ branchId: 'A', minimumStock: 2, targetStock: null }] };
  assert.equal(isBelowBranchMinimum(item, 'A', 2), true);
  assert.equal(isBelowBranchMinimum(item, 'A', 3), false);
  assert.equal(isBelowBranchMinimum(item, 'B', 5), true);
  assert.equal(isBelowBranchMinimum(item, 'ALL', 6), false);
  assert.equal(isBelowBranchMinimum({ type: 'Jasa', minimumStock: 5 }, 'A', 0), false);
  assert.equal(isBelowBranchMinimum({ type: 'Persediaan' }, 'A', -3), false, 'not monitored');
});

test('usage column is optional: labelled, not default, and legacy preferences stay intact', () => {
  assert.equal(itemColumnLabels.used90d, 'Terjual/Terpakai');
  assert.equal(defaultItemColumns.includes('used90d'), false);
  assert.deepEqual(restoreItemColumns(['name', 'used90d', 'actions']), ['name', 'used90d', 'actions']);
  assert.deepEqual(restoreItemColumns(['name', 'actions'], true).includes('used90d'), false);
});
