import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';

test('purchase requests: item validation, status rules, numbering, scoping and open quantities (SQLite)', () => {
  const output = execFileSync('php', ['tests/fixtures/purchase-request-unit.php'], { encoding: 'utf8', timeout: 60000 });
  const result = JSON.parse(output);
  assert.equal(result.success, true, output);
  assert.ok(result.checks >= 45, output);
});
