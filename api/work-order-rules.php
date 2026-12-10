<?php
/**
 * Aturan WO yang dibaca dari api/work-order-rules.json (sumber tunggal).
 * Klien memantulkan aturan yang sama di src/lib/workOrderStatusRules.ts dan
 * src/lib/workOrderTimeline.ts; tests/work-order-rules-contract.test.mjs
 * membandingkan keputusan ketiganya.
 */

function workOrderRules(): array {
    static $rules = null;
    if ($rules === null) {
        $rules = json_decode((string)file_get_contents(__DIR__ . '/work-order-rules.json'), true, 512, JSON_THROW_ON_ERROR);
    }
    return $rules;
}

/** $allowSame: edit tanpa pindah status (Register->Register) dianggap sah di server. */
function workOrderStatusTransitionAllowed(string $from, string $to, bool $allowSame = true): bool {
    $rules = workOrderRules();
    if ($from === $to) return $allowSame && in_array($from, $rules['statuses'], true);
    return in_array($to, $rules['statusTransitions'][$from] ?? [], true);
}

function workOrderTimelineStageTransitionAllowed(string $current, string $next): bool {
    return in_array($next, workOrderRules()['timelineStageTransitions'][$current] ?? [], true);
}

function workOrderStatusRequiresTechnician(string $status): bool {
    return in_array($status, workOrderRules()['statusesRequiringTechnician'], true);
}

function workOrderStatusRequiresServices(string $status): bool {
    return in_array($status, workOrderRules()['statusesRequiringServices'], true);
}

/** Angka ukur sah: ada, bukan kosong, dan numerik. */
function workOrderMeasurementValueValid($value): bool {
    return $value !== null && $value !== '' && is_numeric($value);
}

function workOrderMeasurementSetComplete(array $data, array $keys): bool {
    foreach ($keys as $key) {
        if (!array_key_exists($key, $data) || !workOrderMeasurementValueValid($data[$key])) return false;
    }
    return true;
}
