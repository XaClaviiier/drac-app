<?php
$defaultSettings = require __DIR__ . '/../settings-defaults.php';

if ($method === 'GET') {
    $stmt = $pdo->prepare("SELECT settings_json FROM app_settings WHERE id = 1");
    $stmt->execute();
    $row = $stmt->fetch();
    $storedSettings = $row ? json_decode($row['settings_json'], true) : [];
    respondSuccess(array_replace($defaultSettings, is_array($storedSettings) ? $storedSettings : []));
}

if ($method === 'PUT') {
    $settings = getInput();
    if (!isset($settings['company'], $settings['documents'], $settings['branchDocumentCodes'])) {
        respondError('Format pengaturan tidak valid');
    }
    // Kode dokumen cabang diatur di halaman Cabang; draf Preferensi yang lama
    // tidak boleh menimpanya.
    $storedRow = $pdo->query('SELECT settings_json FROM app_settings WHERE id = 1')->fetch();
    $storedSettings = $storedRow ? json_decode($storedRow['settings_json'], true) : null;
    if (isset($storedSettings['branchDocumentCodes'])) $settings['branchDocumentCodes'] = $storedSettings['branchDocumentCodes'];
    $stmt = $pdo->prepare("
        INSERT INTO app_settings (id, settings_json) VALUES (1, ?)
        ON DUPLICATE KEY UPDATE settings_json = VALUES(settings_json), updated_at = CURRENT_TIMESTAMP
    ");
    $stmt->execute([json_encode($settings, JSON_UNESCAPED_UNICODE)]);
    respondSuccess($settings, 'Pengaturan berhasil disimpan');
}

respondError('Method not allowed', 405);
