import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { loadComponent } from './helpers/render-component.mjs';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const templates = await loadComponent('src/lib/roleMatrix.ts', 'ROLE_TEMPLATES');
const byName = Object.fromEntries(templates.map(template => [template.name, template.permissions]));
const quoted = text => [...text.matchAll(/'([a-z_:]+)'/g)].map(match => match[1]);
const OLD_SEED = ['dashboard:view', 'ai:view'];
const migration = read('database/migrate_role_presets.sql').replace(/\r\n/g, '\n');
const schema = read('database/dokterac_schema.sql').replace(/\r\n/g, '\n');

const updateFor = code => {
  const match = migration.match(new RegExp(`UPDATE \`roles\`\\s+SET \`permissions\` = JSON_ARRAY\\(([^)]*)\\)\\s+WHERE \`code\` = '${code}'\\s+AND JSON_CONTAINS\\(\`permissions\`, JSON_ARRAY\\(([^)]*)\\)\\) = 1\\s+AND JSON_LENGTH\\(\`permissions\`\\) = (\\d+);`));
  assert.ok(match, `UPDATE ${code} tidak ditemukan atau bentuknya salah`);
  return { next: quoted(match[1]), guard: quoted(match[2]), length: Number(match[3]) };
};

test('migrasi KSR dan SPV memakai persis izin template', () => {
  assert.deepEqual(updateFor('KSR').next, byName.Kasir);
  assert.deepEqual(updateFor('SPV').next, byName.Supervisor);
});

test('migrasi hanya menyentuh role yang masih berisi seed lama', () => {
  for (const code of ['KSR', 'SPV']) {
    const { guard, length } = updateFor(code);
    assert.deepEqual(guard, OLD_SEED);
    assert.equal(length, OLD_SEED.length);
  }
});

test('migrasi tidak menyentuh ADM dan TKN', () => {
  assert.equal([...migration.matchAll(/UPDATE `roles`/g)].length, 2);
  assert.doesNotMatch(migration, /WHERE `code` = '(ADM|TKN)'/);
});

test('seed schema untuk KSR dan SPV sama dengan template; ADM dan TKN tidak berubah', () => {
  const row = code => schema.match(new RegExp(`\\('\\d+', '${code}', '[^']*', '[^']*', JSON_ARRAY\\(([^)]*)\\), 1\\)`));
  assert.deepEqual(quoted(row('KSR')[1]), byName.Kasir);
  assert.deepEqual(quoted(row('SPV')[1]), byName.Supervisor);
  assert.deepEqual(quoted(row('ADM')[1]), OLD_SEED);
  assert.deepEqual(quoted(row('TKN')[1]), [...OLD_SEED, 'wo:view', 'wo:create', 'wo:edit']);
});

test('migrasi tidak mencabut izin yang sudah dimiliki seed lama', () => {
  for (const code of ['KSR', 'SPV']) {
    for (const permission of OLD_SEED) assert.ok(updateFor(code).next.includes(permission), `${code} kehilangan ${permission}`);
  }
});
