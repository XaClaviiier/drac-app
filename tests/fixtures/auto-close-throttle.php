<?php
// Fixture murni: hanya fungsi throttle, tanpa DB.
require __DIR__.'/../../api/auto-close-diagnosis.php';

$dir = sys_get_temp_dir().DIRECTORY_SEPARATOR.'drac-auto-close-test-'.bin2hex(random_bytes(4));
mkdir($dir);
$stamp = $dir.DIRECTORY_SEPARATOR.'run.stamp';
$result = [];

$result['firstRunDue'] = autoCloseDue($stamp, 1000, 300);
$result['stampCreated'] = is_file($stamp);
touch($stamp, 1000);
$result['tooSoon'] = autoCloseDue($stamp, 1100, 300);
$result['stillSoonAtBoundaryMinusOne'] = autoCloseDue($stamp, 1299, 300);
$result['dueAtInterval'] = autoCloseDue($stamp, 1300, 300);
$result['stampRefreshed'] = filemtime($stamp) === 1300;
$result['soonAfterRefresh'] = autoCloseDue($stamp, 1400, 300);
// Folder tidak bisa ditulis: jalan seperti sebelumnya (fail-open), tidak membuat error.
$result['unwritableFailsOpen'] = autoCloseDue($dir.DIRECTORY_SEPARATOR.'tidak-ada'.DIRECTORY_SEPARATOR.'x.stamp', 1000, 300);

@unlink($stamp);
@rmdir($dir);
echo json_encode($result);
