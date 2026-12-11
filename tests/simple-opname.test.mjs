import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
const fixture=fileURLToPath(new URL('./fixtures/simple-opname.php',import.meta.url));
const date=new Date().toISOString().slice(0,10);
const setup=t=>{const dir=mkdtempSync(join(tmpdir(),'simple-opname-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));return input=>{
 const result=spawnSync('php',[fixture,join(dir,'db.sqlite'),JSON.stringify(input)],{encoding:'utf8'});assert.ifError(result.error);assert.equal(result.status,0,result.stderr);try{return JSON.parse(result.stdout);}catch{throw new Error(result.stdout+result.stderr);}
};};
const payload=(counts=[5,7,null])=>({action:'save-simple',date,warehouseId:'W1',notes:'Hitung fisik',requestKey:'abcdef123456abcdef123456',rows:counts.map((count,i)=>({itemId:`I${i+1}`,systemQuantity:[5,10,5][i],editVersion:'1',finalQuantity:count}))});
const edit=(doc,counts)=>({action:'save-simple',date,warehouseId:'W1',revision:doc.revision,notes:'Koreksi',rows:doc.rows.map((row,i)=>({...row,finalQuantity:counts[Number(row.itemId.slice(1))-1]}))});
const removeItems=(doc,itemIds)=>({action:'save-simple',date,warehouseId:'W1',revision:doc.revision,notes:'Hapus rincian',
 rows:doc.rows.filter(row=>!itemIds.includes(row.itemId)),
 removedItems:doc.rows.filter(row=>itemIds.includes(row.itemId)).map(row=>({itemId:row.itemId,editVersion:row.editVersion}))});
const ok=r=>{assert.equal(r.success,true,r.message);return r;};
test('one save records matches and blanks, posts only the difference, and supports safe retry',t=>{
 const run=setup(t),p=payload(),first=ok(run({payload:p}));
 assert.deepEqual(first.tables.warehouse_stocks.map(x=>x.quantity),[5,7,5]);
 assert.equal(first.tables.stock_movements.length,1);assert.equal(first.tables.stock_adjustment_items.length,1);
 assert.deepEqual(first.tables.stock_count_result_items.map(x=>x.variance),[0,-3,null]);
 const retry=ok(run({payload:p}));assert.equal(retry.data.id,first.data.id);assert.equal(retry.tables.stock_count_orders.length,1);assert.equal(retry.tables.stock_movements.length,1);
});
test('editing retains adjustment number, applies only delta difference, and preserves later stock changes',t=>{
 const run=setup(t),first=ok(run({payload:payload()})),id=first.data.id;
 run({bump:{itemId:'I2',delta:4}});
 const doc=ok(run({method:'GET',id})).data;
 const updated=ok(run({method:'PUT',id,payload:edit(doc,[5,8,null])}));
 assert.equal(updated.data.adjustmentNumber,first.data.adjustmentNumber);
 assert.deepEqual(updated.tables.warehouse_stocks.map(x=>x.quantity),[5,12,5]);
 assert.equal(updated.tables.stock_movements.length,1);assert.equal(updated.tables.stock_movements[0].quantity,2);
 assert.equal(updated.tables.stock_opname_audit.length,2);
});
test('edit all matched removes linked adjustment, subsequent difference creates one, delete restores stock',t=>{
 const run=setup(t),first=ok(run({payload:payload()})),id=first.data.id;
 let doc=ok(run({method:'GET',id})).data;
 const matched=ok(run({method:'PUT',id,payload:edit(doc,[5,10,null])}));
 assert.equal(matched.tables.stock_adjustments.length,0);assert.equal(matched.tables.stock_movements.length,0);
 assert.deepEqual(matched.tables.warehouse_stocks.map(x=>x.quantity),[5,10,5]);
 doc=ok(run({method:'GET',id})).data;
 ok(run({method:'PUT',id,payload:edit(doc,[0,10,null])}));
 doc=ok(run({method:'GET',id})).data;
 const removed=ok(run({method:'DELETE',id,payload:{target:'simple',revision:doc.revision}}));
 assert.deepEqual(removed.tables.warehouse_stocks.map(x=>x.quantity),[5,10,5]);assert.equal(removed.tables.stock_adjustments.length,0);assert.equal(removed.tables.stock_count_orders.length,0);assert.equal(removed.tables.stock_opname_audit.length,4);
});
test('all matched counts save a record without mutation or stock-version bump',t=>{
 const run=setup(t),r=ok(run({payload:payload([5,10,5])}));assert.equal(r.data.adjustmentId,null);assert.equal(r.tables.stock_movements.length,0);assert.deepEqual(r.tables.warehouse_stocks.map(x=>x.stock_version),[1,1,1]);
});
test('stale stock, stale document and unauthorized warehouse reject atomically',t=>{
 const run=setup(t);run({bump:{itemId:'I1',delta:1}});
 let r=run({payload:payload()});assert.equal(r.status,409);assert.equal(r.tables.stock_count_orders.length,0);
 const p=payload();p.rows[0].editVersion='2';p.rows[0].systemQuantity=6;const first=ok(run({payload:p}));
 const doc=ok(run({method:'GET',id:first.data.id})).data;
 ok(run({method:'PUT',id:first.data.id,payload:edit(doc,[5,8,null])}));
 r=run({method:'PUT',id:first.data.id,payload:edit(doc,[5,9,null])});assert.equal(r.status,409);assert.equal(r.tables.warehouse_stocks[1].quantity,8);
 r=run({payload:{...payload(),requestKey:'111111111111111111111111',warehouseId:'W2'}});assert.equal(r.status,403);
});
test('failed movement rolls back documents, balances and audit together',t=>{
 const run=setup(t),r=run({payload:payload(),failMovement:true});assert.equal(r.success,false);assert.deepEqual(r.tables.warehouse_stocks.map(x=>x.quantity),[5,10,5]);assert.equal(r.tables.stock_count_orders.length,0);assert.equal(r.tables.stock_opname_audit.length,0);
});
test('failed correction restores the prior adjustment and stock, deletion requires permission',t=>{
 const run=setup(t),first=ok(run({payload:payload()})),id=first.data.id;
 const doc=ok(run({method:'GET',id})).data;
 const failed=run({method:'PUT',id,payload:edit(doc,[5,8,null]),failMovement:true});
 assert.equal(failed.success,false);assert.deepEqual(failed.tables.warehouse_stocks.map(x=>x.quantity),[5,7,5]);
 assert.equal(failed.tables.stock_adjustments[0].adjustment_number,first.data.adjustmentNumber);assert.equal(failed.tables.stock_movements[0].quantity,3);assert.equal(failed.tables.stock_opname_audit.length,1);
 const denied=run({method:'DELETE',id,payload:{target:'simple',revision:doc.revision},deny:['stock_opname:delete']});assert.equal(denied.status,403);assert.equal(denied.tables.stock_count_orders.length,1);
});
test('preview and save use a verified stock snapshot, including zero and blank distinction',t=>{
 const run=setup(t),preview=ok(run({method:'GET',query:{preview:'1',date,warehouseId:'W1'}}));
 assert.equal(preview.data.rows.length,3);assert.ok(preview.data.rows.every(row=>row.finalQuantity===null&&row.editVersion==='1'));
 const p=payload([0,null,5]),saved=ok(run({payload:p}));
 assert.deepEqual(saved.tables.warehouse_stocks.map(x=>x.quantity),[0,10,5]);assert.deepEqual(saved.tables.stock_count_result_items.map(x=>x.variance),[-5,null,0]);
});
test('an earlier count cannot change stock beneath a newer completed count',t=>{
 const run=setup(t),first=ok(run({payload:payload()}));
 const p=payload([5,8,null]);p.requestKey='999999999999999999999999';p.rows[1].editVersion='2';p.rows[1].systemQuantity=7;
 ok(run({payload:p}));const doc=ok(run({method:'GET',id:first.data.id})).data;
 const denied=run({method:'PUT',id:first.data.id,payload:edit(doc,[5,9,null])});
 assert.equal(denied.status,409);assert.match(denied.message,/opname lebih baru/);assert.equal(denied.tables.warehouse_stocks[1].quantity,8);
});
for(const mode of ['count','post','create'])test(`save requires ${mode} permission`,t=>{
 const run=setup(t),r=run({payload:payload(),deny:[`stock_opname:${mode}`]});assert.equal(r.status,403);assert.equal(r.tables.stock_count_orders.length,0);
});
test('manual selection saves only selected items and allows adding an item to the same adjustment',t=>{
 const run=setup(t),p=payload([4,7,null]);p.rows=p.rows.slice(0,1);
 const first=ok(run({payload:p})),doc=ok(run({method:'GET',id:first.data.id})).data;
 assert.equal(doc.rows.length,1);
 const update=edit(doc,[4,7,null]);update.rows.push(payload([4,7,null]).rows[1]);
 const saved=ok(run({method:'PUT',id:first.data.id,payload:update}));
 assert.equal(saved.data.adjustmentNumber,first.data.adjustmentNumber);assert.deepEqual(saved.tables.warehouse_stocks.map(x=>x.quantity),[4,7,5]);
 const fresh=ok(run({method:'GET',id:first.data.id})).data;const incomplete=edit(fresh,[4,7,null]);incomplete.rows=incomplete.rows.slice(0,1);
 const rejected=run({method:'PUT',id:first.data.id,payload:incomplete});assert.equal(rejected.success,false);assert.equal(rejected.tables.stock_count_result_items.length,2);
});
for(const [name,counts] of Object.entries({blank:[null,null,null],negative:[-1,7,null],fraction:[1.5,7,null],overflow:[2147483648,7,null]}))test(`invalid ${name} count is rejected without changes`,t=>{
 const run=setup(t),r=run({payload:payload(counts)});assert.equal(r.success,false);assert.equal(r.tables.stock_movements.length,0);assert.equal(r.tables.stock_count_orders.length,0);
});
test('draft can be saved incomplete, resumed and applied once without premature stock mutation',t=>{
 const run=setup(t),p={...payload([4,null,null]),mode:'draft'};
 const draft=ok(run({payload:p,deny:['stock_opname:post']})),id=draft.data.id;
 assert.deepEqual(draft.tables.warehouse_stocks.map(row=>row.quantity),[5,10,5]);assert.equal(draft.tables.stock_movements.length,0);assert.equal(draft.tables.stock_count_results[0].status,'Draft');
 let doc=ok(run({method:'GET',id})).data;assert.equal(doc.rows.find(row=>row.itemId==='I1').finalQuantity,4);
 ok(run({method:'PUT',id,payload:{...edit(doc,[4,7,null]),mode:'draft'}}));
 doc=ok(run({method:'GET',id})).data;const applied=ok(run({method:'PUT',id,payload:edit(doc,[4,7,null])}));
 assert.deepEqual(applied.tables.warehouse_stocks.map(row=>row.quantity),[4,7,5]);assert.equal(applied.tables.stock_count_results[0].status,'Posted');
 doc=ok(run({method:'GET',id})).data;const downgrade=run({method:'PUT',id,payload:{...edit(doc,[4,7,null]),mode:'draft'}});assert.equal(downgrade.success,false);
});
test('deleting a draft does not reverse unapplied variances; blank draft is allowed',t=>{
 const run=setup(t),saved=ok(run({payload:{...payload([0,null,null]),mode:'draft'}}));
 const doc=ok(run({method:'GET',id:saved.data.id})).data;
 const deleted=ok(run({method:'DELETE',id:doc.id,payload:{target:'simple',revision:doc.revision}}));assert.deepEqual(deleted.tables.warehouse_stocks.map(row=>row.quantity),[5,10,5]);
 ok(run({payload:{...payload([null,null,null]),mode:'draft',requestKey:'555555555555555555555555'}}));
});
test('draft retains its old snapshot and refuses apply until stale stock is reviewed',t=>{
 const run=setup(t),saved=ok(run({payload:{...payload(),mode:'draft'}})),id=saved.data.id;
 run({bump:{itemId:'I2',delta:1}});
 const doc=ok(run({method:'GET',id})).data;assert.equal(doc.rows.find(row=>row.itemId==='I2').editVersion,'1');
 const rejected=run({method:'PUT',id,payload:edit(doc,[5,7,null])});assert.equal(rejected.status,409);assert.equal(rejected.tables.stock_adjustments.length,0);
 const reviewed=edit(doc,[5,7,null]);const row=reviewed.rows.find(row=>row.itemId==='I2');row.editVersion='2';row.systemQuantity=11;
 const applied=ok(run({method:'PUT',id,payload:reviewed}));assert.equal(applied.tables.warehouse_stocks[1].quantity,7);
});
test('category preview includes month-to-date activity even when final stock is zero',t=>{
 const run=setup(t);run({seedActivity:[date.slice(0,7)+'-01 12:00:00','2020-01-01 12:00:00']});
 const result=ok(run({method:'GET',query:{preview:'1',warehouseId:'W1',date}}));
 const row=result.data.rows.find(row=>row.itemId==='I3');assert.equal(row.systemQuantity,0);assert.equal(row.movementIn,2);assert.equal(row.movementOut,2);
});

test('removing a draft item persists the remaining rows without changing stock',t=>{
 const run=setup(t),first=ok(run({payload:{...payload([4,7,null]),mode:'draft'}}));
 const doc=ok(run({method:'GET',id:first.data.id})).data;
 const saved=ok(run({method:'PUT',id:doc.id,payload:{...removeItems(doc,['I2']),mode:'draft'},deny:['stock_opname:post']}));
 assert.deepEqual(saved.tables.stock_count_result_items.map(row=>row.item_id).sort(),['I1','I3']);
 assert.deepEqual(saved.tables.warehouse_stocks.map(row=>row.quantity),[5,10,5]);
 assert.equal(saved.tables.stock_adjustments.length,0);assert.equal(saved.tables.stock_movements.length,0);
 assert.deepEqual(ok(run({method:'GET',id:doc.id})).data.rows.map(row=>row.itemId).sort(),['I1','I3']);
});

test('removing a posted item reverses only its variance and preserves subsequent stock movements',t=>{
 const run=setup(t),first=ok(run({payload:payload([4,7,null])}));
 run({bump:{itemId:'I2',delta:4}});
 const doc=ok(run({method:'GET',id:first.data.id})).data,change=removeItems(doc,['I2']);
 const saved=ok(run({method:'PUT',id:doc.id,payload:change}));
 assert.deepEqual(saved.tables.warehouse_stocks.map(row=>row.quantity),[4,14,5]);
 assert.deepEqual(saved.tables.stock_count_result_items.map(row=>row.item_id).sort(),['I1','I3']);
 assert.equal(saved.data.adjustmentNumber,first.data.adjustmentNumber);
 assert.deepEqual(saved.tables.stock_adjustment_items.map(row=>[row.item_id,row.quantity]),[['I1',-1]]);
 assert.deepEqual(saved.tables.stock_movements.map(row=>[row.item_id,row.quantity]),[['I1',1]]);
 const audit=JSON.parse(saved.tables.stock_opname_audit.at(-1).snapshot);
 assert.deepEqual(audit.removedItemIds,['I2']);assert.equal(audit.before.rows.length,3);
 const retry=run({method:'PUT',id:doc.id,payload:change});assert.equal(retry.status,409);
 assert.deepEqual(retry.tables.warehouse_stocks,saved.tables.warehouse_stocks);
});

test('removing the final posted item keeps the opname and clears its adjustment even if reversal makes stock negative',t=>{
 const run=setup(t),p=payload([null,12,null]);p.rows=p.rows.filter(row=>row.itemId==='I2');
 const first=ok(run({payload:p}));run({bump:{itemId:'I2',delta:-11}});
 const doc=ok(run({method:'GET',id:first.data.id})).data;
 const saved=ok(run({method:'PUT',id:doc.id,payload:removeItems(doc,['I2'])}));
 assert.equal(saved.tables.warehouse_stocks[1].quantity,-1);
 assert.equal(saved.tables.stock_count_orders.length,1);assert.equal(saved.tables.stock_count_results[0].status,'Posted');
 assert.equal(saved.tables.stock_count_result_items.length,0);assert.equal(saved.tables.stock_adjustments.length,0);
 assert.equal(saved.tables.stock_adjustment_items.length,0);assert.equal(saved.tables.stock_movements.length,0);
 const fresh=ok(run({method:'GET',id:doc.id})).data;assert.deepEqual(fresh.rows,[]);assert.equal(fresh.result.adjustmentId,null);
});

test('removing an uncounted posted item does not alter balances or stock versions',t=>{
 const run=setup(t),first=ok(run({payload:payload()})),doc=ok(run({method:'GET',id:first.data.id})).data;
 const saved=ok(run({method:'PUT',id:doc.id,payload:removeItems(doc,['I3'])}));
 assert.deepEqual(saved.tables.warehouse_stocks,first.tables.warehouse_stocks);
 assert.deepEqual(saved.tables.stock_count_result_items.map(row=>row.item_id).sort(),['I1','I2']);
});

test('removing a posted item rejects stale stock until its version is reviewed',t=>{
 const run=setup(t),first=ok(run({payload:payload()})),doc=ok(run({method:'GET',id:first.data.id})).data;
 const bumped=ok(run({bump:{itemId:'I2',delta:2}}));
 const rejected=run({method:'PUT',id:doc.id,payload:removeItems(doc,['I2'])});
 assert.equal(rejected.status,409);assert.match(rejected.message,/Muat ulang stok/);
 assert.deepEqual(rejected.tables,bumped.tables);
 const reviewed=ok(run({method:'GET',id:doc.id})).data;
 const saved=ok(run({method:'PUT',id:doc.id,payload:removeItems(reviewed,['I2'])}));assert.equal(saved.tables.warehouse_stocks[1].quantity,12);
});

test('removing a posted item below a newer completed opname is rejected atomically',t=>{
 const run=setup(t),first=ok(run({payload:payload()}));
 const p=payload([5,8,null]);p.requestKey='999999999999999999999999';p.rows[1].editVersion='2';p.rows[1].systemQuantity=7;
 const later=ok(run({payload:p})),doc=ok(run({method:'GET',id:first.data.id})).data;
 const rejected=run({method:'PUT',id:doc.id,payload:removeItems(doc,['I2'])});
 assert.equal(rejected.status,409);assert.match(rejected.message,/opname lebih baru/);assert.deepEqual(rejected.tables,later.tables);
});

for(const permission of ['count','post'])test(`removing a posted item requires ${permission} permission`,t=>{
 const run=setup(t),first=ok(run({payload:payload()})),doc=ok(run({method:'GET',id:first.data.id})).data;
 const rejected=run({method:'PUT',id:doc.id,payload:removeItems(doc,['I2']),deny:[`stock_opname:${permission}`]});
 assert.equal(rejected.status,403);assert.deepEqual(rejected.tables,first.tables);
});

test('a failure rebuilding remaining movements rolls back item deletion and stock reversal',t=>{
 const run=setup(t),first=ok(run({payload:payload([4,7,null])})),doc=ok(run({method:'GET',id:first.data.id})).data;
 const failed=run({method:'PUT',id:doc.id,payload:removeItems(doc,['I2']),failMovement:true});
 assert.equal(failed.success,false);assert.deepEqual(failed.tables,first.tables);
});

for(const kind of ['missing','unknown','duplicate','retained'])test(`invalid ${kind} removal cannot silently drop posted rows`,t=>{
 const run=setup(t),first=ok(run({payload:payload()})),doc=ok(run({method:'GET',id:first.data.id})).data;
 const change=removeItems(doc,['I2']);
 if(kind==='missing')delete change.removedItems;
 if(kind==='unknown')change.removedItems=[{itemId:'UNKNOWN',editVersion:'1'}];
 if(kind==='duplicate')change.removedItems.push(change.removedItems[0]);
 if(kind==='retained')change.rows=doc.rows;
 const rejected=run({method:'PUT',id:doc.id,payload:change});
 assert.equal(rejected.success,false);assert.deepEqual(rejected.tables,first.tables);
});
const journalOf=tables=>tables.journal_lines.map(({account_id,debit,credit})=>[account_id,debit,credit]);
test('applied opname posts a balanced journal valued at the movement unit cost',t=>{
 const run=setup(t),r=ok(run({payload:payload()}));
 assert.equal(r.tables.journal_postings.length,1);
 const [posting]=r.tables.journal_postings;
 assert.equal(posting.source_type,'stock_adjustment');assert.equal(posting.source_id,r.data.adjustmentId);
 assert.equal(posting.posting_key,'ADJUSTMENT');assert.equal(posting.entry_date,date);assert.equal(posting.branch_id,'BR1');
 assert.deepEqual(journalOf(r.tables),[['COA-VAR',3000,0],['COA-INV',0,3000]]);
 assert.equal(r.tables.stock_movements[0].unit_cost,1000);assert.equal(r.tables.stock_adjustment_items[0].unit_cost,1000);
});
test('editing replaces the journal, matching all removes it, and delete leaves no journal',t=>{
 const run=setup(t),first=ok(run({payload:payload()})),id=first.data.id;
 let doc=ok(run({method:'GET',id})).data;
 const edited=ok(run({method:'PUT',id,payload:edit(doc,[6,8,null])}));
 assert.equal(edited.tables.journal_postings.length,1);
 assert.deepEqual(journalOf(edited.tables),[['COA-INV',1000,0],['COA-VAR',2000,0],['COA-INV',0,2000],['COA-VAR',0,1000]]);
 doc=ok(run({method:'GET',id})).data;
 const matched=ok(run({method:'PUT',id,payload:edit(doc,[5,10,null])}));
 assert.equal(matched.tables.journal_postings.length,0);assert.equal(matched.tables.journal_lines.length,0);
 doc=ok(run({method:'GET',id})).data;
 ok(run({method:'PUT',id,payload:edit(doc,[5,4,null])}));
 doc=ok(run({method:'GET',id})).data;
 const removed=ok(run({method:'DELETE',id,payload:{target:'simple',revision:doc.revision}}));
 assert.equal(removed.tables.journal_postings.length,0);assert.equal(removed.tables.journal_lines.length,0);
});
test('draft posts no journal; zero cost adjusts stock without an empty journal',t=>{
 const run=setup(t),draft=ok(run({payload:{...payload(),mode:'draft'}}));
 assert.equal(draft.tables.journal_postings.length,0);
 const zero=ok(run({payload:{...payload(),requestKey:'222222222222222222222222'},unitCosts:{I2:0}}));
 assert.equal(zero.tables.journal_postings.length,0);assert.equal(zero.tables.warehouse_stocks[1].quantity,7);
});
test('journal failure or missing accounts roll back stock and documents',t=>{
 const run=setup(t),failed=run({payload:payload(),failJournal:true});
 assert.equal(failed.success,false);assert.deepEqual(failed.tables.warehouse_stocks.map(x=>x.quantity),[5,10,5]);
 assert.equal(failed.tables.stock_count_orders.length,0);assert.equal(failed.tables.stock_adjustments.length,0);assert.equal(failed.tables.stock_movements.length,0);
 const fallback=run({payload:{...payload(),requestKey:'333333333333333333333333'},accounts:{}});
 assert.deepEqual(journalOf(fallback.tables),[['6002',3000,0],['110401',0,3000]]);
 const missing=setup(t)({payload:payload(),accounts:{},coaCodes:[]});
 assert.equal(missing.status,422);assert.match(missing.message,/Akun Default/);assert.equal(missing.tables.warehouse_stocks[1].quantity,10);
});
const legacyOpname=run=>ok(run({payload:payload(),legacyNoJournal:true}));
test('repair journals a legacy opname from its recorded movement cost, once',t=>{
 const run=setup(t),saved=legacyOpname(run);assert.equal(saved.tables.journal_postings.length,0);
 const repaired=ok(run({repair:true,sql:["UPDATE stock_movements SET unit_cost=2500"]}));
 assert.deepEqual(repaired.data,{posted:1,zero:0,skipped:0});
 const [posting]=repaired.tables.journal_postings;
 assert.equal(posting.source_id,saved.data.adjustmentId);assert.equal(posting.posting_key,'ADJUSTMENT');assert.equal(posting.entry_date,date);
 assert.deepEqual(journalOf(repaired.tables),[['COA-VAR',7500,0],['COA-INV',0,7500]]);
 const [audit]=repaired.tables.stock_opname_journal_repair_audit;assert.equal(audit.status,'posted');assert.equal(audit.inventory_value,-7500);assert.equal(audit.journal_id,posting.journal_id);
 const again=ok(run({repair:true}));assert.deepEqual(again.data,{posted:0,zero:0,skipped:0});assert.equal(again.tables.journal_postings.length,1);
});
test('repair falls back to estimated cost when the movement has none',t=>{
 const run=setup(t);legacyOpname(run);
 const repaired=ok(run({repair:true,sql:["UPDATE stock_movements SET unit_cost=NULL"],unitCosts:{I2:1200}}));
 assert.deepEqual(journalOf(repaired.tables),[['COA-VAR',3600,0],['COA-INV',0,3600]]);
});
test('repair skips missing accounts and mismatched ledgers without stopping, and records why',t=>{
 const run=setup(t);legacyOpname(run);
 const missing=ok(run({repair:true,accounts:{},coaCodes:[]}));
 assert.deepEqual(missing.data,{posted:0,zero:0,skipped:1});assert.equal(missing.tables.journal_postings.length,0);
 assert.equal(missing.tables.stock_opname_journal_repair_audit[0].status,'skipped');assert.match(missing.tables.stock_opname_journal_repair_audit[0].message,/Akun Default/);
 const run2=setup(t);legacyOpname(run2);
 const mismatch=ok(run2({repair:true,sql:["UPDATE stock_movements SET quantity=2"]}));
 assert.deepEqual(mismatch.data,{posted:0,zero:0,skipped:1});assert.equal(mismatch.tables.journal_postings.length,0);
 assert.match(mismatch.tables.stock_opname_journal_repair_audit[0].message,/tidak sesuai/);
});
test('repair ignores drafts and opnames that already have a journal; zero value is audited',t=>{
 const run=setup(t);ok(run({payload:{...payload(),mode:'draft'},legacyNoJournal:true}));
 assert.deepEqual(ok(run({repair:true})).data,{posted:0,zero:0,skipped:0});
 const run2=setup(t);ok(run2({payload:payload()}));
 const current=ok(run2({repair:true}));assert.deepEqual(current.data,{posted:0,zero:0,skipped:0});assert.equal(current.tables.journal_postings.length,1);
 const run3=setup(t);legacyOpname(run3);
 const zero=ok(run3({repair:true,sql:["UPDATE stock_movements SET unit_cost=0"],unitCosts:{I2:0}}));
 assert.deepEqual(zero.data,{posted:0,zero:1,skipped:0});assert.equal(zero.tables.stock_opname_journal_repair_audit[0].status,'zero');
});
const yesterday=(()=>{const d=new Date(date+'T00:00:00Z');d.setUTCDate(d.getUTCDate()-1);return d.toISOString().slice(0,10);})();
test('a new backdated opname cannot change stock of an item counted by a later opname',t=>{
 const run=setup(t),first=ok(run({payload:payload()}));
 // I2 sudah dihitung hari ini (selisih -3). Opname kemarin untuk I2 harus ditolak utuh.
 const backdated={...payload([null,9,4]),date:yesterday,requestKey:'555555555555555555555555'};
 backdated.rows[1].editVersion='2';
 const denied=run({payload:backdated});
 assert.equal(denied.status,409);assert.match(denied.message,/BRG-002 sudah dihitung pada opname SO-/);
 assert.deepEqual(denied.tables.warehouse_stocks.map(x=>x.quantity),[5,7,5]);
 assert.equal(denied.tables.stock_count_orders.length,1);assert.equal(denied.tables.journal_postings.length,1);
 // I3 belum pernah dihitung di opname lebih baru, jadi opname kemarin untuknya boleh.
 const allowed=ok(run({payload:{...backdated,rows:[backdated.rows[2]]}}));
 assert.deepEqual(allowed.tables.warehouse_stocks.map(x=>x.quantity),[5,7,4]);
 // Barang yang cocok (selisih 0) tidak mengubah stok, jadi tidak dihalangi.
 const matched={...backdated,requestKey:'666666666666666666666666',rows:[{...backdated.rows[1],finalQuantity:10}]};
 ok(run({payload:matched}));
});
test('a new opname dated the same day as an existing one is treated as later and allowed',t=>{
 const run=setup(t);ok(run({payload:payload()}));
 const p={...payload([null,6,null]),requestKey:'777777777777777777777777'};p.rows[1].editVersion='2';p.rows[1].systemQuantity=7;
 const r=ok(run({payload:p}));assert.equal(r.tables.warehouse_stocks[1].quantity,6);
});
// Opname bulanan sering disimpan setelah tanggal opname. Mutasi sesudah tanggal itu menaikkan
// versi stok, tetapi tidak mengubah stok per tanggal opname, jadi tidak boleh menolak simpan.
const laterSale=(itemId,qty)=>{const next=new Date(Date.now()+86400000).toISOString().slice(0,10);return [
 `INSERT INTO stock_movements(id,item_id,source_warehouse_id,quantity,movement_type,reference_type,reference_id,notes,occurred_at) VALUES('LATER-${itemId}','${itemId}','W1',${qty},'sale','sales_invoice','INV-LATER','Penjualan sesudah opname','${next} 10:00:00')`,
 `UPDATE warehouse_stocks SET quantity=quantity-${qty},stock_version=stock_version+1 WHERE warehouse_id='W1' AND item_id='${itemId}'`];};
test('a draft applies after later-dated movements without reloading, measured at the opname date',t=>{
 const run=setup(t),saved=ok(run({payload:{...payload(),mode:'draft'}})),id=saved.data.id;
 const doc=ok(run({sql:laterSale('I2',3),method:'GET',id})).data;
 const applied=ok(run({method:'PUT',id,payload:edit(doc,[5,7,null])}));
 // Stok per tanggal opname 10, hitung 7: selisih -3 dari stok sekarang 7.
 assert.equal(applied.tables.stock_count_result_items.find(row=>row.item_id==='I2').variance,-3);
 assert.equal(applied.tables.warehouse_stocks[1].quantity,4);
});
test('a new opname saves with a stale version when stock at the opname date is unchanged',t=>{
 const run=setup(t);ok(run({sql:laterSale('I2',3),method:'GET',query:{preview:'1',warehouseId:'W1',date}}));
 const saved=ok(run({payload:payload([5,7,null])}));assert.equal(saved.tables.warehouse_stocks[1].quantity,4);
});
test('a change at or before the opname date still rejects and names the item and both quantities',t=>{
 const run=setup(t),saved=ok(run({payload:{...payload(),mode:'draft'}})),id=saved.data.id;
 run({bump:{itemId:'I2',delta:1}});
 const doc=ok(run({method:'GET',id})).data;const rejected=run({method:'PUT',id,payload:edit(doc,[5,7,null])});
 assert.equal(rejected.status,409);assert.match(rejected.message,/BRG-002/);assert.match(rejected.message,/10/);assert.match(rejected.message,/11/);
 assert.equal(rejected.tables.stock_adjustments.length,0);
});
