import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import test from 'node:test';

test('kategori: favorit paling atas menurut urutan ditandai, sisanya A-Z, LAIN paling bawah, maksimal 5', () => {
  const php = `require 'api/item-category-order.php';
    $pdo = new PDO('sqlite::memory:', null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]);
    $pdo->exec('CREATE TABLE item_categories(id TEXT, name TEXT, is_active INT)');
    $pdo->exec('CREATE TABLE item_category_favorites(category_id TEXT PRIMARY KEY, sort_order INT)');
    foreach (['A'=>'Aki','B'=>'belt','C'=>'Coil','D'=>'Dryer','E'=>'Evaporator','F'=>'Freon','L'=>'LAIN-LAIN','Z'=>'Zat'] as $id=>$name)
      $pdo->exec("INSERT INTO item_categories VALUES ('$id','$name',1)");
    $names = fn() => array_column(itemCategoryRows($pdo), 'name');
    setItemCategoryFavorite($pdo, 'Z', true); setItemCategoryFavorite($pdo, 'F', true);
    $first = $names();
    foreach (['A','B','C'] as $id) setItemCategoryFavorite($pdo, $id, true);
    $sixth = setItemCategoryFavorite($pdo, 'D', true);
    $again = setItemCategoryFavorite($pdo, 'Z', true);
    setItemCategoryFavorite($pdo, 'Z', false);
    echo json_encode([$first, $sixth, $again, $names()]);`;
  const [first, sixth, again, after] = JSON.parse(execFileSync('php', ['-r', php], { encoding: 'utf8' }));
  assert.deepEqual(first, ['Zat', 'Freon', 'Aki', 'belt', 'Coil', 'Dryer', 'Evaporator', 'LAIN-LAIN']);
  assert.equal(sixth, false);
  assert.equal(again, true);
  assert.deepEqual(after, ['Freon', 'Aki', 'belt', 'Coil', 'Dryer', 'Evaporator', 'Zat', 'LAIN-LAIN']);
});

test('API dan Master Kategori memakai favorit', () => {
  const source = path => fs.readFileSync(path, 'utf8');
  assert.match(source('api/endpoints/item-categories.php'), /\$id === 'favorite'/);
  assert.match(source('src/pages/ItemsAndServices.tsx'), /api\.update\('item-categories', 'favorite'/);
  assert.doesNotMatch(source('src/pages/ItemsAndServices.tsx'), /categoryOrderMode/);
});
