import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';

test('usage report nets sales and item usage against reversals, per branch and date range (SQLite)', () => {
  const output = execFileSync('php', ['tests/fixtures/inventory-usage-unit.php'], { encoding: 'utf8', timeout: 60000 });
  const result = JSON.parse(output);
  assert.equal(result.success, true, output);
  assert.ok(result.checks >= 12, output);
});
