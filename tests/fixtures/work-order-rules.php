<?php
// Fixture murni: hanya aturan WO dari api/work-order-rules.json, tanpa DB.
require __DIR__.'/../../api/work-order-rules.php';

$statuses = ['Register', 'Proses', 'Selesai', 'Closed', 'Batal', ''];
$stagesFrom = ['diagnosis', 'working', 'approval', 'parts', 'lost', 'tidak-ada'];
$stagesTo = ['diagnosis', 'working', 'approval', 'parts'];
$values = [
    'empty' => '', 'null' => null, 'text' => 'abc', 'zeroString' => '0', 'zero' => 0, 'float' => 12.5,
    'floatString' => '12.5', 'hex' => '0x1A', 'spaces' => '  ', 'padded' => ' 12 ', 'exp' => '1e3', 'bool' => true,
];

$result = ['status' => [], 'statusSame' => [], 'stage' => [], 'technician' => [], 'services' => [], 'measurement' => [], 'measurementSet' => []];
foreach ($statuses as $from) {
    foreach ($statuses as $to) {
        $result['status']["$from>$to"] = workOrderStatusTransitionAllowed($from, $to, false);
        $result['statusSame']["$from>$to"] = workOrderStatusTransitionAllowed($from, $to, true);
    }
    $result['technician'][$from] = workOrderStatusRequiresTechnician($from);
    $result['services'][$from] = workOrderStatusRequiresServices($from);
}
foreach ($stagesFrom as $from) {
    foreach ($stagesTo as $to) {
        $result['stage']["$from>$to"] = workOrderTimelineStageTransitionAllowed($from, $to);
    }
}
foreach ($values as $label => $value) {
    $result['measurement'][$label] = workOrderMeasurementValueValid($value);
}
$keys = ['diagnosisTemperature', 'diagnosisLp', 'diagnosisHp'];
$result['measurementSet']['full'] = workOrderMeasurementSetComplete(['diagnosisTemperature' => 20, 'diagnosisLp' => '30', 'diagnosisHp' => 150.5], $keys);
$result['measurementSet']['missingKey'] = workOrderMeasurementSetComplete(['diagnosisTemperature' => 20, 'diagnosisLp' => 30], $keys);
$result['measurementSet']['emptyString'] = workOrderMeasurementSetComplete(['diagnosisTemperature' => 20, 'diagnosisLp' => 30, 'diagnosisHp' => ''], $keys);
$result['measurementSet']['nullValue'] = workOrderMeasurementSetComplete(['diagnosisTemperature' => 20, 'diagnosisLp' => 30, 'diagnosisHp' => null], $keys);
$result['completionSets'] = workOrderRules()['completionMeasurementSets'];

echo json_encode($result);
