import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// Source contract: a database built only from dokterac_schema.sql must hold the
// work order audit columns that the endpoints read and write, because
// all-data.php selects status_log before any migration script has run.
const schema = readFileSync(new URL('../database/dokterac_schema.sql', import.meta.url), 'utf8');
const workOrders = schema.match(/CREATE TABLE IF NOT EXISTS `work_orders` \(([\s\S]*?)\n\) ENGINE/);

test('base schema defines the work order audit columns', () => {
  assert.ok(workOrders, 'work_orders table must be defined');
  for (const column of ['status_log', 'cancel_reason']) {
    assert.match(workOrders[1], new RegExp('`' + column + '`\\s'), `${column} must exist in the base schema`);
  }
});
