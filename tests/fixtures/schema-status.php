<?php
// apiSchemaStatus() against an in-memory SQLite database. No config, network, or production data.
require __DIR__.'/../../api/helpers.php';
$input = json_decode($argv[1], true, 512, JSON_THROW_ON_ERROR);
$pdo = new PDO('sqlite::memory:', null, null, [PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
$pdo->exec('CREATE TABLE app_schema_migrations(migration_key TEXT PRIMARY KEY, applied_at TEXT)');
foreach ($input['applied'] ?? [] as $key) {
    $pdo->prepare("INSERT INTO app_schema_migrations VALUES(?, '2026-12-17 13:00:00')")->execute([$key]);
}
foreach ($input['tables'] ?? [] as $table => $columns) {
    $pdo->exec('CREATE TABLE '.$table.'('.implode(',', $columns).')');
}
echo json_encode(apiSchemaStatus($pdo, $input['expected'] ?? [], $input['columns'] ?? []), JSON_THROW_ON_ERROR);
