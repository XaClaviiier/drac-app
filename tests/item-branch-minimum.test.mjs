import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';

test('per-branch minimums are validated, scoped to accessible branches and persisted (SQLite)', () => {
  const output = execFileSync('php', ['tests/fixtures/item-branch-minimum-unit.php'], { encoding: 'utf8', timeout: 60000 });
  const result = JSON.parse(output);
  assert.equal(result.success, true, output);
  assert.ok(result.checks >= 15, output);
});
