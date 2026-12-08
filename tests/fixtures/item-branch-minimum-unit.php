<?php
// Pure PHP + in-memory SQLite check for api/item-branch-minimum.php. No MySQL needed.
require __DIR__ . '/../../api/item-branch-minimum.php';

$checks = 0;
function check(bool $condition, string $message): void {
    global $checks;
    $checks++;
    if (!$condition) { fwrite(STDERR, "FAIL: $message\n"); echo json_encode(['success' => false, 'failed' => $message]); exit(1); }
}
function throwsClass(callable $fn): string {
    try { $fn(); } catch (Throwable $e) { return get_class($e); }
    return '';
}

$allowed = ['A', 'B'];
$rows = parseItemBranchMinimums([
    ['branchId' => 'A', 'minimumStock' => 3, 'targetStock' => 10],
    ['branchId' => 'B', 'minimumStock' => '0', 'targetStock' => null],
    ['branchId' => 'A2', 'minimumStock' => '', 'targetStock' => ''],
], ['A', 'B', 'A2']);
check($rows === [
    ['branchId' => 'A', 'minimumStock' => 3, 'targetStock' => 10],
    ['branchId' => 'B', 'minimumStock' => 0, 'targetStock' => null],
], 'valid rows are normalised, blank minimum falls back to the global value');

foreach ([-1, 1.5, 'abc', '2147483648'] as $bad) {
    check(throwsClass(fn() => parseItemBranchMinimums([['branchId' => 'A', 'minimumStock' => $bad]], $allowed)) === 'InvalidArgumentException', "minimum " . json_encode($bad) . " is rejected");
}
check(throwsClass(fn() => parseItemBranchMinimums([['branchId' => 'A', 'minimumStock' => 5, 'targetStock' => 2]], $allowed)) === 'InvalidArgumentException', 'target below minimum is rejected');
check(throwsClass(fn() => parseItemBranchMinimums([['branchId' => 'Z', 'minimumStock' => 1]], $allowed)) === 'DomainException', 'inaccessible branch is rejected');
check(throwsClass(fn() => parseItemBranchMinimums([['branchId' => 'A', 'minimumStock' => 1], ['branchId' => 'A', 'minimumStock' => 2]], $allowed)) === 'InvalidArgumentException', 'duplicate branch is rejected');
check(throwsClass(fn() => parseItemBranchMinimums('x', $allowed)) === 'InvalidArgumentException', 'non-array input is rejected');
check(parseItemBranchMinimums([], $allowed) === [], 'empty list is valid');

$pdo = new PDO('sqlite::memory:');
$pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
$pdo->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
$pdo->exec('CREATE TABLE item_branch_minimums(item_id TEXT, branch_id TEXT, minimum_stock INTEGER NOT NULL DEFAULT 0, target_stock INTEGER NULL, PRIMARY KEY(item_id, branch_id))');
$pdo->exec("INSERT INTO item_branch_minimums VALUES ('I1','C',9,NULL)");

replaceItemBranchMinimums($pdo, 'I1', [['branchId' => 'A', 'minimumStock' => 3, 'targetStock' => 10]], $allowed);
$loaded = loadItemBranchMinimums($pdo, ['I1'], $allowed);
check($loaded === ['I1' => [['branchId' => 'A', 'minimumStock' => 3, 'targetStock' => 10]]], 'load returns only branches the actor may access');
check((int)$pdo->query("SELECT minimum_stock FROM item_branch_minimums WHERE item_id='I1' AND branch_id='C'")->fetchColumn() === 9, 'replace keeps rows of branches the actor cannot access');

replaceItemBranchMinimums($pdo, 'I1', [['branchId' => 'B', 'minimumStock' => 0, 'targetStock' => null]], $allowed);
$loaded = loadItemBranchMinimums($pdo, ['I1'], $allowed);
check($loaded === ['I1' => [['branchId' => 'B', 'minimumStock' => 0, 'targetStock' => null]]], 'replace swaps the accessible set');

replaceItemBranchMinimums($pdo, 'I1', [], $allowed);
check(loadItemBranchMinimums($pdo, ['I1'], $allowed) === [], 'empty replace clears accessible branches');
check(loadItemBranchMinimums($pdo, [], $allowed) === [], 'no item ids yields no rows');
check(loadItemBranchMinimums($pdo, ['I1'], []) === [], 'no accessible branches yields no rows');

echo json_encode(['success' => true, 'checks' => $checks]);
