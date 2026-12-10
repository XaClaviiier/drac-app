import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { transformSync } from 'esbuild';

const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const loadTs = async path => {
  const code = transformSync(read(path), { loader: 'ts', format: 'esm', target: 'es2022' }).code;
  return import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
};
const runPhp = () => {
  const fixture = fileURLToPath(new URL('./fixtures/work-order-rules.php', import.meta.url));
  return JSON.parse(execFileSync(process.env.PHP_BINARY || 'php', [fixture], { encoding: 'utf8' }));
};

const statuses = ['Register', 'Proses', 'Selesai', 'Closed', 'Batal', ''];
const stagesFrom = ['diagnosis', 'working', 'approval', 'parts', 'lost', 'tidak-ada'];
const stagesTo = ['diagnosis', 'working', 'approval', 'parts'];
const values = {
  empty: '', null: null, text: 'abc', zeroString: '0', zero: 0, float: 12.5, floatString: '12.5',
  hex: '0x1A', spaces: '  ', padded: ' 12 ', exp: '1e3', bool: true,
};

test('spesifikasi aturan WO konsisten di dalam dirinya sendiri', () => {
  const rules = JSON.parse(read('api/work-order-rules.json'));
  assert.equal(new Set(rules.statuses).size, rules.statuses.length);
  for (const [from, targets] of Object.entries(rules.statusTransitions)) {
    assert.ok(rules.statuses.includes(from), `status asal ${from}`);
    for (const to of targets) assert.ok(rules.statuses.includes(to), `status tujuan ${to}`);
  }
  assert.deepEqual(Object.keys(rules.statusTransitions).sort(), [...rules.statuses].sort());
  for (const status of [...rules.statusesRequiringTechnician, ...rules.statusesRequiringServices]) {
    assert.ok(rules.statuses.includes(status), `status ${status}`);
  }
  assert.ok(rules.completionMeasurementSets.length >= 1);
  assert.ok(rules.completionMeasurementSets.every(set => set.length === 3));
});

test('TS dan PHP memberi keputusan status dan tahap yang sama dengan spesifikasi', async () => {
  const rules = JSON.parse(read('api/work-order-rules.json'));
  const ts = await loadTs('src/lib/workOrderStatusRules.ts');
  const timeline = await loadTs('src/lib/workOrderTimeline.ts');
  const php = runPhp();
  for (const from of statuses) {
    for (const to of statuses) {
      const expected = (rules.statusTransitions[from] || []).includes(to);
      assert.equal(ts.isStatusTransitionAllowed(from, to), expected, `TS ${from}>${to}`);
      assert.equal(php.status[`${from}>${to}`], expected, `PHP ${from}>${to}`);
      const expectedSame = from === to ? rules.statuses.includes(from) : expected;
      assert.equal(php.statusSame[`${from}>${to}`], expectedSame, `PHP+same ${from}>${to}`);
    }
    assert.equal(ts.statusRequiresTechnician(from), rules.statusesRequiringTechnician.includes(from), `TS teknisi ${from}`);
    assert.equal(php.technician[from], rules.statusesRequiringTechnician.includes(from), `PHP teknisi ${from}`);
    assert.equal(ts.statusRequiresServices(from), rules.statusesRequiringServices.includes(from), `TS layanan ${from}`);
    assert.equal(php.services[from], rules.statusesRequiringServices.includes(from), `PHP layanan ${from}`);
  }
  for (const from of stagesFrom) {
    for (const to of stagesTo) {
      const expected = (rules.timelineStageTransitions[from] || []).includes(to);
      assert.equal(timeline.isTimelineStageTransitionAllowed(from, to), expected, `TS tahap ${from}>${to}`);
      assert.equal(php.stage[`${from}>${to}`], expected, `PHP tahap ${from}>${to}`);
    }
  }
  assert.deepEqual(ts.COMPLETION_MEASUREMENT_SETS, rules.completionMeasurementSets);
  assert.deepEqual(php.completionSets, rules.completionMeasurementSets);
});

test('nilai ukur: TS dan PHP sepakat, kosong dan non-angka ditolak', async () => {
  const ts = await loadTs('src/lib/workOrderStatusRules.ts');
  const php = runPhp();
  for (const [label, value] of Object.entries(values)) {
    assert.equal(ts.isMeasurementValue(value), php.measurement[label], `nilai ${label}`);
  }
  assert.equal(ts.isMeasurementValue(''), false);
  assert.equal(ts.isMeasurementValue(null), false);
  assert.equal(ts.isMeasurementValue('0'), true);
  assert.equal(ts.isMeasurementValue(0), true);
  assert.deepEqual(php.measurementSet, { full: true, missingKey: false, emptyString: false, nullValue: false });
});

test('server memakai spesifikasi bersama, bukan tabel aturan sendiri', () => {
  const endpoint = read('api/endpoints/work-orders.php');
  assert.match(endpoint, /require_once __DIR__\s*\.\s*'\/\.\.\/work-order-rules\.php'/);
  assert.doesNotMatch(endpoint, /'Register' => \['Register', 'Proses', 'Closed'\]/);
  assert.doesNotMatch(endpoint, /'diagnosis' => \['working'\]/);
  assert.match(endpoint, /workOrderStatusTransitionAllowed\(\$currentStatus, \$nextStatus\)/);
  assert.match(endpoint, /workOrderTimelineStageTransitionAllowed\(\$current, \$next\)/);
  assert.match(endpoint, /workOrderStatusRequiresServices\(\$nextStatus\)/);
  assert.match(endpoint, /workOrderStatusRequiresTechnician\(\$nextStatus\)/);
  assert.match(endpoint, /workOrderMeasurementSetComplete\(\$d, \$keys\)/);
});

test('klien memakai modul aturan yang sama dan menolak lebih awal seperti server', () => {
  const context = read('src/context/AppContext.tsx');
  assert.match(context, /from '\.\.\/lib\/workOrderStatusRules'/);
  assert.doesNotMatch(context, /const isStatusTransitionAllowed = /);
  assert.match(context, /statusRequiresServices\(nextStatus\)/);
  assert.match(context, /isMeasurementValue/);
  assert.match(context, /Teknisi utama wajib dipilih sebelum WO diselesaikan/);
  assert.match(context, /nextStatus === 'Closed' && \(wo\.invoiceId \|\| wo\.invoiceNumber\)/);
  assert.match(context, /tidak dapat dijadikan Lost Sales/);
});

test('migrasi integritas relasional tidak lagi mengembalikan daftar status lama', () => {
  const sql = read('database/migrate_relational_integrity.sql');
  assert.doesNotMatch(sql, /ENUM\('Pengecekan'/);
  assert.doesNotMatch(sql, /DEFAULT 'Pengecekan'/);
  assert.match(sql, /migrate_wo_status_simplification\.sql/);
});
