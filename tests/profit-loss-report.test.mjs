import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';

// Memakai fixture cash-ledger pada MySQL sekali pakai, tidak pernah DB aplikasi:
// $env:DRAC_CASH_TEST_MYSQL_PORT='33317'; node --test tests/profit-loss-report.test.mjs
const enabled=!!process.env.DRAC_CASH_TEST_MYSQL_PORT;
const run=(name,fn)=>test(name,{skip:enabled?false:'Set DRAC_CASH_TEST_MYSQL_PORT to an isolated MySQL port'},fn);

function fixture(t){
  const db=`drac_cash_test_${process.pid}_${randomBytes(5).toString('hex')}`;
  const call=input=>JSON.parse(execFileSync('php',['tests/fixtures/cash-ledger-mysql.php',db,JSON.stringify(input)],{encoding:'utf8'}).replace(/^﻿/,''));
  const today=call({op:'init'}).data.today;
  t.after(()=>call({op:'drop'}));
  const sql=(statement,params=[])=>call({op:'sql',sql:statement,params}).data;
  const journal=(lines,extra={})=>call({op:'journal',payload:{lines,...extra}});
  const report=(query={},extra={})=>call({endpoint:'profit-loss-report',method:'GET',query:{from:today,to:today,...query},...extra});
  // Akun uji mewakili tiap bagian laporan; detail_type menentukan bagiannya.
  const insert="INSERT INTO chart_of_accounts(id,code,name,account_type,detail_type,normal_balance) VALUES(?,?,?,?,?,?)";
  for(const a of [
    ['PL-REV','PL4001','Penjualan','Revenue','Pendapatan','Credit'],
    ['PL-RET','PL4003','Retur Penjualan','Revenue','Pendapatan','Credit'],
    ['PL-COGS','PL5101','Beban Pokok Penjualan','Expense','Beban Pokok Penjualan','Debit'],
    ['PL-OPEX','PL6001','Biaya Operasional','Expense','Beban','Debit'],
    ['PL-OINC','PL7101','Pendapatan Bunga','Revenue','Pendapatan Lainnya','Credit'],
    ['PL-OEXP','PL7201','Beban Bunga','Expense','Beban Lainnya','Debit'],
    ['PL-UNK','PL6002','Beban tanpa detail','Expense','','Debit'],
  ])sql(insert,a);
  return {call,sql,journal,report,today};
}
const rowOf=(data,code)=>data.rows.find(r=>r.code===code);

run('groups revenue and expense accounts by branch and section',t=>{
  const f=fixture(t);
  f.journal([['AR',950,0],['PL-RET',50,0],['PL-REV',0,1000]],{branchId:'B1'});
  f.journal([['PL-COGS',600,0],['AR',0,600]],{branchId:'B1'});
  f.journal([['AR',2000,0],['PL-REV',0,2000]],{branchId:'B2'});
  f.journal([['PL-OPEX',150,0],['PL-OINC',0,40],['PL-OEXP',25,0],['AR',0,135]],{branchId:'B2'});
  const r=f.report();assert.equal(r.success,true,JSON.stringify(r));
  assert.deepEqual(r.data.branches.map(b=>b.id),['B1','B2']);
  assert.deepEqual(rowOf(r.data,'PL4001').amounts,{B1:1000,B2:2000});
  assert.equal(rowOf(r.data,'PL4001').section,'revenue');
  // Retur (debit pada akun pendapatan) mengurangi pendapatan, bukan menambah beban.
  assert.deepEqual(rowOf(r.data,'PL4003').amounts,{B1:-50});
  assert.equal(rowOf(r.data,'PL5101').section,'cogs');assert.deepEqual(rowOf(r.data,'PL5101').amounts,{B1:600});
  assert.equal(rowOf(r.data,'PL6001').section,'expense');assert.deepEqual(rowOf(r.data,'PL6001').amounts,{B2:150});
  assert.equal(rowOf(r.data,'PL7101').section,'other_income');assert.deepEqual(rowOf(r.data,'PL7101').amounts,{B2:40});
  assert.equal(rowOf(r.data,'PL7201').section,'other_expense');assert.deepEqual(rowOf(r.data,'PL7201').amounts,{B2:25});
});

run('ignores balance sheet accounts, unposted journals, zero net accounts and dates outside the range',t=>{
  const f=fixture(t);
  f.journal([['AR',500,0],['PL-REV',0,500]],{branchId:'B1',posted:0,status:'Draft'});
  f.journal([['AR',300,0],['PL-REV',0,300]],{branchId:'B1',date:'2000-01-01'});
  f.journal([['PL-OPEX',70,0],['AR',0,70]],{branchId:'B1'});
  f.journal([['AR',70,0],['PL-OPEX',0,70]],{branchId:'B1'});
  f.journal([['PL-COGS',10,0],['AR',0,10]],{branchId:'B1'});
  const r=f.report();assert.equal(r.success,true,JSON.stringify(r));
  assert.deepEqual(r.data.rows.map(x=>x.code),['PL5101']);
  assert.equal(r.data.rows.some(x=>x.code==='1101'||x.accountId==='AR'),false);
  const wide=f.report({from:'2000-01-01'});
  assert.deepEqual(rowOf(wide.data,'PL4001').amounts,{B1:300});
});

run('puts journals without a branch in a separate column and falls back to type for unknown detail',t=>{
  const f=fixture(t);
  f.sql("INSERT INTO journal_entries(id,entry_date,entry_number,description,branch_id,source_type,posted,status) VALUES('NB',?,'NB','tanpa cabang',NULL,'manual',1,'Posted')",[f.today]);
  f.sql("INSERT INTO journal_lines(id,journal_id,account_id,debit,credit) VALUES('NB1','NB','PL-UNK',100,0),('NB2','NB','AR',0,100)");
  const r=f.report();assert.equal(r.success,true,JSON.stringify(r));
  assert.deepEqual(r.data.branches.map(b=>b.id),['B1','B2','']);
  assert.equal(r.data.rows.length,1);
  assert.equal(r.data.branches.at(-1).name,'Tanpa cabang');
  assert.equal(rowOf(r.data,'PL6002').section,'expense');
  assert.deepEqual(rowOf(r.data,'PL6002').amounts,{'':100});
});

run('limits restricted users to their own branch and hides inactive branches without activity',t=>{
  const f=fixture(t);
  f.journal([['AR',100,0],['PL-REV',0,100]],{branchId:'B1'});
  f.journal([['AR',900,0],['PL-REV',0,900]],{branchId:'B2'});
  f.sql("INSERT INTO roles(id,code,name,permissions) VALUES('R-PL','R-PL','Laporan','[\"report:financial\"]')");
  f.sql("INSERT INTO users(id,username,name,role_id,branch_id,is_owner,is_active) VALUES('staff','staff','Staff','R-PL','B1',0,1) ON DUPLICATE KEY UPDATE role_id='R-PL'");
  const restricted=f.report({}, {restricted:true,roleId:'R-PL'});assert.equal(restricted.success,true,JSON.stringify(restricted));
  assert.deepEqual(restricted.data.branches.map(b=>b.id),['B1']);
  assert.deepEqual(rowOf(restricted.data,'PL4001').amounts,{B1:100});
  f.sql("INSERT INTO branches(id,code,name,is_active) VALUES('B3','B3','Cabang Tutup',0)");
  assert.equal(f.report().data.branches.some(b=>b.id==='B3'),false);
  f.journal([['AR',5,0],['PL-REV',0,5]],{branchId:'B3'});
  assert.equal(f.report().data.branches.some(b=>b.id==='B3'),true);
});

run('rejects invalid dates, reversed ranges and non-GET methods',t=>{
  const f=fixture(t);
  for(const query of [{from:'2026-13-01'},{to:'bukan-tanggal'},{from:'2026-12-31',to:'2026-12-01'}]){
    const r=f.report(query);assert.equal(r.success,false,JSON.stringify(query));assert.equal(r.status,422);
  }
  const post=f.call({endpoint:'profit-loss-report',method:'POST',query:{from:f.today,to:f.today}});
  assert.equal(post.success,false);assert.equal(post.status,405);
});
