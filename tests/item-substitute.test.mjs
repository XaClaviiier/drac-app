import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import test from 'node:test';
import { build } from 'esbuild';

const result = await build({ entryPoints: ['src/lib/itemSubstitutes.ts'], bundle: true, write: false, format: 'esm', platform: 'node' });
const { addSubstitute, substituteError } = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);
const source = path => fs.readFileSync(path, 'utf8');

const row = { substituteItemId: 'B', partNumber: 'XI247300-9480', fitType: 'Exact', notes: '' };

test('part pengganti ditambah sekali saja, dan barang itu sendiri ditolak', () => {
  assert.deepEqual(addSubstitute([], row, 'A'), [row]);
  assert.equal(addSubstitute([row], { ...row, partNumber: 'xi247300-9480', substituteItemId: undefined }, 'A').length, 1);
  assert.equal(addSubstitute([row], { ...row, partNumber: 'LAIN' }, 'A').length, 1);
  assert.equal(addSubstitute([], { ...row, substituteItemId: 'A' }, 'A').length, 0);
});

test('Perlu penyesuaian wajib punya catatan', () => {
  assert.equal(substituteError([row]), '');
  assert.match(substituteError([{ ...row, fitType: 'Modify', notes: '  ' }]), /XI247300-9480/);
  assert.equal(substituteError([{ ...row, fitType: 'Modify', notes: 'Kabel disambung' }]), '');
});

test('server menormalkan part pengganti', () => {
  const php = `require 'api/item-substitutes.php';
    $rows = normalizeItemSubstitutes([
      ['substituteItemId'=>'B','partNumber'=>' xi247300-9480 ','fitType'=>'Modify','notes'=>' Kabel disambung '],
      ['partNumber'=>'XI247300-9480','fitType'=>'Exact'],
      ['substituteItemId'=>'A','partNumber'=>'SENDIRI','fitType'=>'Exact'],
      ['partNumber'=>'ND-116120','fitType'=>'Exact'],
    ], 'A');
    echo json_encode($rows);
    foreach ([[['partNumber'=>'','fitType'=>'Exact']], [['partNumber'=>'X','fitType'=>'Lain']], [['partNumber'=>'X','fitType'=>'Modify']]] as $bad) {
      try { normalizeItemSubstitutes($bad, 'A'); echo '|lolos'; } catch (InvalidArgumentException $e) { echo '|ditolak'; }
    }`;
  const [json, ...rejected] = execFileSync('php', ['-r', php], { encoding: 'utf8' }).split('|');
  assert.deepEqual(JSON.parse(json), [
    { substituteItemId: 'B', partNumber: 'XI247300-9480', fitType: 'Modify', notes: 'Kabel disambung' },
    { substituteItemId: null, partNumber: 'ND-116120', fitType: 'Exact', notes: null },
  ]);
  assert.deepEqual(rejected, ['ditolak', 'ditolak', 'ditolak']);
});

test('pasangan balik otomatis Perlu verifikasi, catatan sendiri, dan tidak menimpa verifikasi', () => {
  const php = `require 'api/item-substitutes.php';
    $pdo = new PDO('sqlite::memory:', null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]);
    $pdo->exec('CREATE TABLE items(id TEXT, code TEXT)');
    $pdo->exec('CREATE TABLE item_substitutes(id INTEGER PRIMARY KEY, item_id TEXT, substitute_item_id TEXT, part_number TEXT, fit_type TEXT, notes TEXT, sort_order INT)');
    $pdo->exec("INSERT INTO items VALUES ('A','XI247400-2120'),('B','XI247300-9480')");
    $toB = ['substituteItemId' => 'B', 'partNumber' => 'XI247300-9480', 'fitType' => 'Modify', 'notes' => 'Kabel disambung'];
    $out = [];
    $snap = function () use ($pdo, &$out) { $all = loadItemSubstitutes($pdo); $out[] = ['a' => $all['A'] ?? [], 'b' => $all['B'] ?? []]; };
    replaceItemSubstitutes($pdo, 'A', [$toB]); $snap();
    replaceItemSubstitutes($pdo, 'B', []); replaceItemSubstitutes($pdo, 'A', [$toB]); $snap();
    replaceItemSubstitutes($pdo, 'A', []); replaceItemSubstitutes($pdo, 'A', [$toB]); replaceItemSubstitutes($pdo, 'A', []); $snap();
    replaceItemSubstitutes($pdo, 'A', [$toB]);
    replaceItemSubstitutes($pdo, 'B', [['substituteItemId' => 'A', 'partNumber' => 'XI247400-2120', 'fitType' => 'Exact']]);
    replaceItemSubstitutes($pdo, 'A', []); $snap();
    echo json_encode($out);`;
  const [added, removedByB, removedByA, verified] = JSON.parse(execFileSync('php', ['-r', php], { encoding: 'utf8' }));
  const reverse = { substituteItemId: 'A', partNumber: 'XI247400-2120', fitType: 'Unchecked', notes: null };
  assert.equal(added.a[0].notes, 'Kabel disambung');
  assert.deepEqual(added.b, [reverse]);
  assert.deepEqual(removedByB.b, []);
  assert.deepEqual(removedByA.b, []);
  assert.deepEqual(verified.b, [{ ...reverse, fitType: 'Exact' }]);
});

test('all-data memuat fungsi part pengganti di luar bootstrap sekali jalan', () => {
  const [beforeBootstrap] = source('api/endpoints/all-data.php').split('runVersionedApiBootstrap(');
  assert.match(beforeBootstrap, /require_once __DIR__ \. '\/\.\.\/item-substitutes\.php';/);
  assert.match(beforeBootstrap, /ensureItemSubstituteSchema\(\$pdo\);/);
});

test('API menyimpan, memuat, menggabung, dan menghapus part pengganti', () => {
  const endpoint = source('api/endpoints/items.php');
  for (const name of ['ensureItemSubstituteSchema', 'loadItemSubstitutes', 'replaceItemSubstitutes', 'mergeItemSubstitutes', 'deleteItemSubstitutes']) {
    assert.ok(endpoint.includes(name), name);
  }
  assert.match(source('api/endpoints/all-data.php'), /loadItemSubstitutes/);
  assert.match(source('database/dokterac_schema.sql'), /CREATE TABLE IF NOT EXISTS `item_substitutes`/);
  assert.match(source('src/pages/ItemsAndServices.tsx'), /<ItemSubstituteTable/);
});
