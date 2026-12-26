<?php
requireReportPermission($pdo, $requestUser ?? requireAuthenticatedUser($pdo), 'report:financial');
if($method!=='GET')respondError('Method not allowed',405);
$from=trim((string)($_GET['from']??date('Y-m-01')));
$to=trim((string)($_GET['to']??date('Y-m-d')));
foreach([$from,$to] as $date) {
    $parsed=DateTimeImmutable::createFromFormat('!Y-m-d',$date);
    if(!$parsed||$parsed->format('Y-m-d')!==$date)respondError('Tanggal laporan tidak valid',422);
}
if($from>$to)respondError('Rentang tanggal tidak valid',422);

$actor=$requestUser??requireAuthenticatedUser($pdo);
$accessible=getAccessibleBranchIds($pdo,$actor);
[$scope,$scopeParams]=cashJournalScope($pdo,$actor,'');

$stmt=$pdo->prepare("SELECT COALESCE(j.branch_id,'') branch_id,a.id account_id,a.code,a.name,a.account_type,a.detail_type,
        SUM(l.debit) debit,SUM(l.credit) credit
    FROM journal_lines l
    JOIN journal_entries j ON j.id COLLATE utf8mb4_unicode_ci=l.journal_id COLLATE utf8mb4_unicode_ci
    JOIN chart_of_accounts a ON a.id COLLATE utf8mb4_unicode_ci=l.account_id COLLATE utf8mb4_unicode_ci
    WHERE j.posted=1 AND j.entry_date BETWEEN ? AND ? AND a.account_type IN ('Revenue','Expense') AND $scope
    GROUP BY COALESCE(j.branch_id,''),a.id,a.code,a.name,a.account_type,a.detail_type
    ORDER BY a.code");
$stmt->execute(array_merge([$from,$to],$scopeParams));

// Bagian laporan mengikuti detail_type akun; akun dengan detail tak dikenal jatuh ke bagian utama sesuai tipenya.
$sectionOf=static function(string $type,string $detail):string{
    if($detail==='Beban Pokok Penjualan')return 'cogs';
    if($detail==='Pendapatan Lainnya')return 'other_income';
    if($detail==='Beban Lainnya')return 'other_expense';
    return $type==='Revenue'?'revenue':'expense';
};
$rows=[];$seenBranches=[];
foreach($stmt->fetchAll() as $r){
    $id=(string)$r['account_id'];$branch=(string)$r['branch_id'];
    // Pendapatan = kredit - debit; beban = debit - kredit, sehingga diskon/retur mengurangi pendapatan.
    $amount=$r['account_type']==='Revenue'?(float)$r['credit']-(float)$r['debit']:(float)$r['debit']-(float)$r['credit'];
    $amount=round($amount,2);
    if($amount==0.0)continue;
    if(!isset($rows[$id]))$rows[$id]=['accountId'=>$id,'code'=>$r['code'],'name'=>$r['name'],'section'=>$sectionOf((string)$r['account_type'],(string)$r['detail_type']),'amounts'=>[]];
    $rows[$id]['amounts'][$branch]=$amount;
    $seenBranches[$branch]=true;
}

$branchRows=$pdo->query("SELECT id,name,is_active FROM branches ORDER BY id")->fetchAll();
$branches=[];
foreach($branchRows as $b){
    $id=(string)$b['id'];
    if(!in_array($id,$accessible,true))continue;
    if(!(bool)$b['is_active']&&!isset($seenBranches[$id]))continue;
    $branches[]=['id'=>$id,'name'=>$b['name']];
}
if(isset($seenBranches['']))$branches[]=['id'=>'','name'=>'Tanpa cabang'];
respondSuccess(['from'=>$from,'to'=>$to,'branches'=>$branches,'rows'=>array_values($rows)]);
