<?php
// Absen dan tugas tim. Sesi aktif sudah diperiksa router; hak per aksi ada di handleTeamBoard.
try {
    $result = handleTeamBoard($pdo, $requestUser, $method, $_GET, $method === 'GET' ? [] : (getInput() ?: []));
    respondSuccess($result['data'], $result['message']);
} catch (InvalidArgumentException $error) {
    respondError($error->getMessage(), 422);
} catch (DomainException $error) {
    respondError($error->getMessage(), $error->getCode() ?: 403);
}
