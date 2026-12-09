import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { transformSync } from 'esbuild';

async function loadModule(path) {
  const code = transformSync(readFileSync(new URL(path, import.meta.url), 'utf8'), { loader: 'ts', format: 'esm' }).code;
  return import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
}
const { effectiveMinimum, isReorderNeeded, suggestedOrderQty } = await loadModule('../src/lib/reorderRules.ts');

test('branch row overrides the global minimum, other branches fall back to it', () => {
  const item = { minimumStock: 5, branchMinimums: [{ branchId: 'A', minimumStock: 2, targetStock: 9 }] };
  assert.deepEqual(effectiveMinimum(item, 'A'), { minimum: 2, target: 9 });
  assert.deepEqual(effectiveMinimum(item, 'B'), { minimum: 5, target: null });
  assert.deepEqual(effectiveMinimum({}, 'A'), { minimum: 0, target: null });
});

test('invalid minimums or targets are treated as not monitored', () => {
  for (const bad of [-1, 1.5, Number.NaN, '3x', null, undefined]) {
    assert.equal(effectiveMinimum({ minimumStock: bad }, 'A').minimum, 0);
  }
  const item = { branchMinimums: [{ branchId: 'A', minimumStock: 4, targetStock: 2 }] };
  assert.equal(effectiveMinimum(item, 'A').target, null, 'target below minimum is ignored');
});

test('reorder is needed only for a monitored item at or below its minimum', () => {
  assert.equal(isReorderNeeded(0, -5), false);
  assert.equal(isReorderNeeded(0, 0), false);
  assert.equal(isReorderNeeded(3, 3), true);
  assert.equal(isReorderNeeded(3, 4), false);
  assert.equal(isReorderNeeded(3, -2), true);
});

test('suggested quantity tops up to target, never below one, minus what is already on order', () => {
  assert.equal(suggestedOrderQty(3, null, 3, 0), 1);
  assert.equal(suggestedOrderQty(3, 10, 2, 0), 8);
  assert.equal(suggestedOrderQty(3, 10, 2, 8), 0);
  assert.equal(suggestedOrderQty(3, 10, 2, 20), 0);
  assert.equal(suggestedOrderQty(3, 10, -4, 0), 14, 'negative stock is covered too');
});

test('default target applies to branches without their own target', () => {
  const item = { minimumStock: 2, targetStock: 6, branchMinimums: [{ branchId: 'A', minimumStock: 3, targetStock: null }, { branchId: 'C', minimumStock: 1, targetStock: 10 }] };
  assert.deepEqual(effectiveMinimum(item, 'A'), { minimum: 3, target: 6 }, 'branch row without target uses default');
  assert.deepEqual(effectiveMinimum(item, 'B'), { minimum: 2, target: 6 }, 'branch without row uses default');
  assert.deepEqual(effectiveMinimum(item, 'C'), { minimum: 1, target: 10 }, 'branch target wins');
  assert.equal(effectiveMinimum({ minimumStock: 8, targetStock: 6 }, 'B').target, null, 'default below minimum is ignored');
});
