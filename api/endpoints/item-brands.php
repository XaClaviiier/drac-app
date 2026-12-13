<?php
$pdo->exec("CREATE TABLE IF NOT EXISTS item_brands (
 id VARCHAR(64) PRIMARY KEY,
 code VARCHAR(30) NOT NULL UNIQUE,
 name VARCHAR(100) NOT NULL UNIQUE,
 description VARCHAR(255) NOT NULL DEFAULT '',
 is_active TINYINT(1) NOT NULL DEFAULT 1,
 sort_order INT NOT NULL DEFAULT 0,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
$pdo->exec("ALTER TABLE items ADD COLUMN IF NOT EXISTS item_brand_id VARCHAR(64) NULL AFTER brand");
$pdo->exec("CREATE TABLE IF NOT EXISTS item_vehicle_brands(item_id VARCHAR(64) NOT NULL,vehicle_brand_id VARCHAR(64) NOT NULL,sort_order INT NOT NULL DEFAULT 0,PRIMARY KEY(item_id,vehicle_brand_id),INDEX idx_ivb_brand(vehicle_brand_id)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
$pdo->exec("INSERT IGNORE INTO item_brands(id,code,name,sort_order)
 SELECT CONCAT('IB-',SUBSTRING(SHA1(UPPER(TRIM(brand))),1,16)),
        LEFT(UPPER(REPLACE(TRIM(brand),' ','')),30), UPPER(TRIM(brand)), 100
 FROM items WHERE TRIM(COALESCE(brand,''))<>'' GROUP BY UPPER(TRIM(brand))");
$pdo->exec("UPDATE items i JOIN item_brands b ON UPPER(TRIM(b.name))=UPPER(TRIM(i.brand))
 SET i.item_brand_id=b.id WHERE i.item_brand_id IS NULL AND TRIM(COALESCE(i.brand,''))<>''");
$pdo->exec("INSERT IGNORE INTO item_vehicle_brands(item_id,vehicle_brand_id,sort_order)
 SELECT i.id,vb.id,COALESCE(existing.next_order,0)
 FROM items i JOIN vehicle_brands vb ON UPPER(TRIM(vb.name))=UPPER(TRIM(i.brand))
 LEFT JOIN (SELECT item_id,MAX(sort_order)+1 next_order FROM item_vehicle_brands GROUP BY item_id) existing ON existing.item_id=i.id
 WHERE TRIM(COALESCE(i.brand,''))<>''");
$pdo->exec("UPDATE items i JOIN vehicle_brands matched ON UPPER(TRIM(matched.name))=UPPER(TRIM(i.brand))
 LEFT JOIN vehicle_brands current_brand ON current_brand.id=i.vehicle_brand_id
 SET i.vehicle_brand_id=matched.id,i.vehicle_brand_name=matched.name
 WHERE i.vehicle_brand_id IS NULL OR UPPER(TRIM(COALESCE(current_brand.name,'')))='UNIVERSAL'");
$pdo->exec("UPDATE items i JOIN vehicle_brands vb ON UPPER(TRIM(vb.name))=UPPER(TRIM(i.brand)) SET i.item_brand_id=NULL,i.brand='' WHERE TRIM(COALESCE(i.brand,''))<>''");
$pdo->exec("INSERT IGNORE INTO item_vehicle_brands(item_id,vehicle_brand_id,sort_order)
 SELECT i.id,vb.id,COALESCE(existing.next_order,0)
 FROM items i JOIN item_brands ib ON ib.id=i.item_brand_id
 JOIN vehicle_brands vb ON UPPER(TRIM(vb.name))=UPPER(TRIM(ib.name))
 LEFT JOIN (SELECT item_id,MAX(sort_order)+1 next_order FROM item_vehicle_brands GROUP BY item_id) existing ON existing.item_id=i.id");
$pdo->exec("UPDATE items i JOIN item_brands ib ON ib.id=i.item_brand_id
 JOIN vehicle_brands matched ON UPPER(TRIM(matched.name))=UPPER(TRIM(ib.name))
 LEFT JOIN vehicle_brands current_brand ON current_brand.id=i.vehicle_brand_id
 SET i.vehicle_brand_id=matched.id,i.vehicle_brand_name=matched.name
 WHERE i.vehicle_brand_id IS NULL OR UPPER(TRIM(COALESCE(current_brand.name,'')))='UNIVERSAL'");
$pdo->exec("UPDATE items i JOIN item_brands ib ON ib.id=i.item_brand_id JOIN vehicle_brands vb ON UPPER(TRIM(vb.name))=UPPER(TRIM(ib.name)) SET i.item_brand_id=NULL,i.brand=''");
$pdo->exec("DELETE ib FROM item_brands ib JOIN vehicle_brands vb ON UPPER(TRIM(vb.name))=UPPER(TRIM(ib.name)) LEFT JOIN items i ON i.item_brand_id=ib.id WHERE i.id IS NULL");

function rejectVehicleBrandAsItemBrand(PDO $pdo,string $name): void {
 $check=$pdo->prepare("SELECT name FROM vehicle_brands WHERE UPPER(TRIM(name))=UPPER(TRIM(?)) LIMIT 1");$check->execute([$name]);
 if($check->fetch())respondError('Merek kendaraan tidak boleh digunakan sebagai Merek Barang',422);
}

$pdo->exec("CREATE TABLE IF NOT EXISTS item_brand_settings (id TINYINT PRIMARY KEY, order_mode VARCHAR(10) NOT NULL DEFAULT 'auto') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");

// Urutan merek: 'auto' = paling banyak dipakai barang, 'manual' = diatur pengguna.
// Merek "LAIN-LAIN" selalu paling bawah di kedua mode.
function itemBrandOrderMode(PDO $pdo): string {
 return $pdo->query("SELECT order_mode FROM item_brand_settings WHERE id=1")->fetchColumn()==='manual'?'manual':'auto';
}

function orderedItemBrandIds(PDO $pdo): array {
 $sql=itemBrandOrderMode($pdo)==='manual'
  ? "SELECT id FROM item_brands ORDER BY name LIKE 'LAIN%',sort_order,name"
  : "SELECT b.id FROM item_brands b LEFT JOIN items i ON i.item_brand_id=b.id GROUP BY b.id,b.name ORDER BY b.name LIKE 'LAIN%',COUNT(i.id) DESC,b.name ASC";
 return $pdo->query($sql)->fetchAll(PDO::FETCH_COLUMN);
}

// Kode dan sort_order selalu mengikuti posisi di daftar.
function renumberItemBrands(PDO $pdo, array $ids): void {
 if(!$ids)return;
 $pdo->beginTransaction();
 try{
  $temporary=$pdo->prepare("UPDATE item_brands SET code=? WHERE id=?");
  foreach($ids as $index=>$brandId)$temporary->execute(['TMP-'.str_pad((string)($index+1),4,'0',STR_PAD_LEFT),$brandId]);
  $final=$pdo->prepare("UPDATE item_brands SET code=?,sort_order=? WHERE id=?");
  foreach($ids as $index=>$brandId){$order=$index+1;$final->execute([str_pad((string)$order,2,'0',STR_PAD_LEFT),$order,$brandId]);}
  $pdo->commit();
 }catch(Throwable $e){$pdo->rollBack();throw $e;}
}

// Pindahkan satu merek ke posisi tertentu (mulai 1); merek lain bergeser.
function moveItemBrand(PDO $pdo, string $brandId, int $position): void {
 $ids=array_values(array_diff(orderedItemBrandIds($pdo),[$brandId]));
 array_splice($ids,max(0,min(count($ids),$position-1)),0,[$brandId]);
 renumberItemBrands($pdo,$ids);
}

switch ($method) {
 case 'GET':
  renumberItemBrands($pdo,orderedItemBrandIds($pdo));
  $rows=$pdo->query("SELECT b.id,b.code,b.name,b.description,b.is_active AS isActive,b.sort_order AS sortOrder,COUNT(i.id) AS usageCount FROM item_brands b LEFT JOIN items i ON i.item_brand_id=b.id GROUP BY b.id,b.code,b.name,b.description,b.is_active,b.sort_order ORDER BY b.sort_order,b.name")->fetchAll();
  foreach($rows as &$row){$row['isActive']=(bool)$row['isActive'];$row['usageCount']=(int)$row['usageCount'];$row['sortOrder']=(int)$row['sortOrder'];$row['orderMode']=itemBrandOrderMode($pdo);}
  respondSuccess($rows); break;
 case 'POST':
  $d=getInput(); $name=strtoupper(trim((string)($d['name']??''))); $code=strtoupper(trim((string)($d['code']??'')));
  if($name==='')respondError('Nama merek wajib diisi',422);
  if($code==='')$code='NEW-'.substr(sha1($name.microtime(true)),0,12);
  rejectVehicleBrandAsItemBrand($pdo,$name);
  $dup=$pdo->prepare("SELECT id FROM item_brands WHERE UPPER(code)=? OR UPPER(name)=? LIMIT 1");$dup->execute([$code,$name]);if($dup->fetch())respondError('Kode atau nama merek sudah digunakan',409);
  $id=(string)($d['id']??generateId());$last=(int)$pdo->query("SELECT COALESCE(MAX(sort_order),0) FROM item_brands")->fetchColumn();$pdo->prepare("INSERT INTO item_brands(id,code,name,description,is_active,sort_order) VALUES(?,?,?,?,?,?)")->execute([$id,$code,$name,$d['description']??'',!empty($d['isActive'])?1:0,$last+1]);
  if(itemBrandOrderMode($pdo)==='manual'&&(int)($d['sortOrder']??0)>0)moveItemBrand($pdo,$id,(int)$d['sortOrder']);
  respondSuccess(['id'=>$id],'Merek barang ditambahkan'); break;
 case 'PUT':
  if(!$id)respondError('ID required',422);$d=getInput();
  if($id==='order-mode'){
   $mode=($d['orderMode']??'')==='manual'?'manual':'auto';
   $pdo->prepare("INSERT INTO item_brand_settings(id,order_mode) VALUES(1,?) ON DUPLICATE KEY UPDATE order_mode=VALUES(order_mode)")->execute([$mode]);
   renumberItemBrands($pdo,orderedItemBrandIds($pdo));
   respondSuccess(null,'Urutan merek diperbarui');break;
  }
  $name=strtoupper(trim((string)($d['name']??'')));
  if($name==='')respondError('Nama merek wajib diisi',422);
  rejectVehicleBrandAsItemBrand($pdo,$name);
  $dup=$pdo->prepare("SELECT id FROM item_brands WHERE UPPER(name)=? AND id<>? LIMIT 1");$dup->execute([$name,$id]);if($dup->fetch())respondError('Kode atau nama merek sudah digunakan',409);
  $pdo->beginTransaction();try{$pdo->prepare("UPDATE item_brands SET name=?,description=?,is_active=? WHERE id=?")->execute([$name,$d['description']??'',!empty($d['isActive'])?1:0,$id]);$pdo->prepare("UPDATE items SET brand=? WHERE item_brand_id=?")->execute([$name,$id]);$pdo->commit();}catch(Throwable $e){$pdo->rollBack();throw $e;}
  if(itemBrandOrderMode($pdo)==='manual'&&(int)($d['sortOrder']??0)>0)moveItemBrand($pdo,$id,(int)$d['sortOrder']);
  respondSuccess(null,'Merek barang diperbarui'); break;
 case 'DELETE':
  if(!$id)respondError('ID required',422);$used=$pdo->prepare("SELECT COUNT(*) FROM items WHERE item_brand_id=?");$used->execute([$id]);if((int)$used->fetchColumn()>0)respondError('Merek masih digunakan. Nonaktifkan agar histori tetap utuh.',409);$pdo->prepare("DELETE FROM item_brands WHERE id=?")->execute([$id]);respondSuccess(null,'Merek barang dihapus'); break;
 default: respondError('Method not allowed',405);
}
