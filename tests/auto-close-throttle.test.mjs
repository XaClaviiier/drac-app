import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const source = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('auto-close hanya jalan sekali per interval dan tetap jalan bila stempel tidak bisa ditulis', () => {
  const fixture = fileURLToPath(new URL('./fixtures/auto-close-throttle.php', import.meta.url));
  const result = JSON.parse(execFileSync(process.env.PHP_BINARY || 'php', [fixture], { encoding: 'utf8' }));
  assert.equal(result.firstRunDue, true);
  assert.equal(result.stampCreated, true);
  assert.equal(result.tooSoon, false);
  assert.equal(result.stillSoonAtBoundaryMinusOne, false);
  assert.equal(result.dueAtInterval, true);
  assert.equal(result.stampRefreshed, true);
  assert.equal(result.soonAfterRefresh, false);
  assert.equal(result.unwritableFailsOpen, true);
});

test('request baca memakai auto-close berinterval, bukan penutupan di setiap GET', () => {
  for (const path of ['api/endpoints/work-orders.php', 'api/endpoints/all-data.php']) {
    const code = source(path);
    assert.match(code, /autoCloseExpiredDiagnosesIfDue\(\$pdo\)/, path);
    assert.doesNotMatch(code, /autoCloseExpiredDiagnoses\(\$pdo\)/, path);
  }
  assert.match(source('api/auto-close-diagnosis.php'), /function autoCloseExpiredDiagnosesIfDue\(/);
});
