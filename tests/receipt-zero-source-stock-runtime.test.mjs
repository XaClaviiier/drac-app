import test from 'node:test';
for(const source of ['0','BR-1','00','0123','123'])for(const scenario of [
 {name:'POST received',method:'POST'},
 {name:'PUT apply'},
 {name:'PUT edit',oldStatus:'Diterima'},
 {name:'PUT cancel',oldStatus:'Diterima',body:()=>body(4,'Batal')},
 {name:'DELETE received',method:'DELETE',oldStatus:'Diterima'},
])test(`${scenario.name} preserves ${JSON.stringify(source)} stock/journal identity`,()=>{
 const {name,body:makeBody,...options}=scenario;
 const r=run({source,...options,...(makeBody?{body:makeBody()}: {})});
 assert.equal(r.status,200,JSON.stringify(r));assert.equal(r.committed,true);parity(r,source);
});
for(const method of ['PUT','DELETE'])for(const source of ['0','00','0123'])test(`${method} rejects locked source revocation for ${source}`,()=>{
 const r=run({method,source,oldStatus:'Diterima',lockedMemberships:['DEST',source==='0'?'00':source==='00'?'0':'123']});
 assert.equal(r.status,403,JSON.stringify(r));assert.equal(r.rolledBack,true);assert.equal(r.committed,false);assert.deepEqual(r.state,r.initial);
});
for(const input of [
 {name:'apply source shortage',sourceStock:2},
 {name:'edit source shortage after undo',oldStatus:'Diterima',body:()=>body(21)},
 {name:'edit permission revoked',permissions:[],oldStatus:'Diterima'},
 {name:'delete permission revoked',method:'DELETE',permissions:[],oldStatus:'Diterima'},
 {name:'delete invoiced',method:'DELETE',oldStatus:'Diterima',linkedInvoices:1},
])test(`${input.name} rolls back all modeled business state`,()=>{
 const {name,body:makeBody,...options}=input;const r=run({...options,...(makeBody?{body:makeBody()}: {})});
 assert.equal(r.status,options.permissions?403:options.method==='DELETE'?409:422,JSON.stringify(r));assert.equal(r.rolledBack,true);assert.equal(r.committed,false);assert.deepEqual(r.state,r.initial);
});
test('notes-only received edit leaves balances, versions and journal unchanged',()=>{
 const r=run({oldStatus:'Diterima',body:{...body(4),notes:'Updated note'}});assert.equal(r.status,200,JSON.stringify(r));
 for(const key of ['warehouse','branch','itemStock','movements','versions'])assert.deepEqual(r.state[key],r.initial[key]);
 parity(r);
});
test('DELETE restores received zero source and voids journal',()=>{
 const r=run({method:'DELETE',oldStatus:'Diterima'});assert.equal(r.status,200,JSON.stringify(r));
 assert.deepEqual(r.state.warehouse,{src:20,dst:0});parity(r);assert.equal(r.state.receipt,null);
});

for(const sourceType of ['Supplier','Transfer Gudang'])for(const consumedQty of [0,3,4,6])test(`DELETE ${sourceType} reverses exactly the receipt after ${consumedQty} units used`,()=>{
 const r=run({method:'DELETE',oldStatus:'Diterima',sourceType,consumedQty});
 assert.equal(r.status,200,JSON.stringify(r));assert.equal(r.committed,true);assert.equal(r.rolledBack,false);
 assert.equal(r.state.receipt,null);assert.deepEqual(r.state.lines,[]);
 assert.equal(r.state.warehouse.dst,0-consumedQty);
 assert.equal(r.state.warehouse.src,20);
 assert.deepEqual(r.state.branch['b:DEST'],[0-consumedQty,0-consumedQty]);
 assert.deepEqual(r.state.branch['b:0'],[20,20]);
 assert.equal(r.state.versions.dst,r.initial.versions.dst+1);
 assert.equal(r.state.movements.find(m=>m.id==='old-movement').is_voided,1);
 assert.deepEqual(r.state.movements.filter(m=>m.reference_type!=='goods_receipt'),r.initial.movements.filter(m=>m.reference_type!=='goods_receipt'));
 assert.equal(r.state.logs.length,1);
 const snapshot=JSON.parse(r.state.logs[0][3]);
 assert.equal(snapshot.document.id,'receipt');assert.equal(snapshot.items[0].qty,4);
 // Remaining stock must still agree with the active stock ledger.
 const net=r.state.movements.filter(m=>!m.is_voided).reduce((n,m)=>n+(m.destination_warehouse_id==='dst'?m.quantity:0)-(m.source_warehouse_id==='dst'?m.quantity:0),0);
 assert.equal(r.state.warehouse.dst,net);
});
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const fixture=fileURLToPath(new URL('./fixtures/receipt-zero-source-stock-runtime.php',import.meta.url));
const php=process.env.PHP_BINARY||'php';
const probe=spawnSync(php,['-r','echo json_encode([extension_loaded("mbstring"),dirname(PHP_BINARY),PHP_OS_FAMILY]);'],{encoding:'utf8'});
assert.ifError(probe.error);assert.equal(probe.status,0,probe.stderr);
const [mb,dir,os]=JSON.parse(probe.stdout);
const args=!mb&&os==='Windows'?['-d',`extension_dir=${dir}/ext`,'-d','extension=mbstring']:[];
const body=(qty=6,status='Diterima')=>({receiptNumber:'GR-TEST',date:'2026-09-08',branchId:'DEST',warehouseId:'dst',sourceType:'Transfer Gudang',sourceWarehouseId:'src',receivedById:'receiver',status,items:[{itemId:'item',qty}]});
function run(input={}) {
 const p=spawnSync(php,[...args,fixture,JSON.stringify({body:body(),...input})],{encoding:'utf8'});
 assert.ifError(p.error);assert.equal(p.status,0,p.stderr||p.stdout);assert.equal(p.stderr,'');return JSON.parse(p.stdout);
}
function parity(r,source='0') {
 const delta={src:0,dst:0};
 for(const m of r.state.movements.filter(m=>!m.is_voided)) {delta[m.source_warehouse_id]-=m.quantity;delta[m.destination_warehouse_id]+=m.quantity;}
 assert.deepEqual(r.state.warehouse,{src:20+delta.src,dst:delta.dst},'physical balances must equal opening plus active journal');
 assert.deepEqual(r.state.branch,{['b:'+source]:[r.state.warehouse.src,r.state.warehouse.src],'b:DEST':[r.state.warehouse.dst,r.state.warehouse.dst]});
 assert.equal(r.state.itemStock,r.state.warehouse.src);
}

for(const method of ['POST','PUT'])for(const shippingCost of [0,25000,999999999999])test(`${method} persists shipping cost ${shippingCost} with the receipt`,()=>{
 const r=run({method,body:{...body(),deliveryMethod:'Maxim',shippingCost}});
 assert.equal(r.status,200,JSON.stringify(r));assert.equal(r.committed,true);
 assert.equal(r.state.receipt.shipping_cost,shippingCost);assert.equal(r.state.receipt.delivery_method,'Maxim');parity(r);
 if(method==='POST'){assert.equal(r.data.shippingCost,shippingCost);assert.equal(r.data.deliveryMethod,'Maxim');}
});
test('legacy update omitting shipping cost preserves the saved amount',()=>{
 const r=run({oldShippingCost:25000});assert.equal(r.status,200,JSON.stringify(r));assert.equal(r.state.receipt.shipping_cost,25000);parity(r);
});
test('receiving a legacy draft preserves its explicitly unknown shipping cost',()=>{
 const r=run({oldStatus:'Draft',body:{...body(),shippingCost:null}});
 assert.equal(r.status,200,JSON.stringify(r));assert.equal(r.committed,true);
 assert.equal(r.state.receipt.status,'Diterima');assert.equal(r.state.receipt.shipping_cost,null);parity(r);
});
test('an explicit zero shipping cost cannot be cleared to unknown',()=>{
 const r=run({oldShippingCost:0,body:{...body(),shippingCost:null}});
 assert.equal(r.status,422,JSON.stringify(r));assert.equal(r.rolledBack,true);assert.deepEqual(r.state,r.initial);
});
for(const method of ['POST','PUT'])for(const shippingCost of [-1,1.5,'1e3',true,null,1000000000000])test(`${method} rejects invalid shipping cost ${JSON.stringify(shippingCost)} without stock changes`,()=>{
 const r=run({method,oldShippingCost:25000,body:{...body(),deliveryMethod:'Grab',shippingCost}});
 assert.equal(r.status,422,JSON.stringify(r));assert.equal(r.committed,false);assert.equal(r.rolledBack,true);assert.deepEqual(r.state,r.initial);
});
test('PUT Draft to received debits exact zero source and balances journal',()=>{
 const r=run();assert.equal(r.status,200,JSON.stringify(r));assert.equal(r.committed,true);
 assert.deepEqual(r.state.warehouse,{src:14,dst:6});parity(r);
});
test('PUT received edit restores old zero-source quantity before applying replacement',()=>{
 const r=run({oldStatus:'Diterima'});assert.equal(r.status,200,JSON.stringify(r));
 assert.deepEqual(r.state.warehouse,{src:14,dst:6});parity(r);
 assert.equal(r.state.movements.filter(m=>m.is_voided).length,1);
 assert.equal(r.state.movements.filter(m=>!m.is_voided).length,1);
});

test('edit reverses a received receipt even when its stock was already used, leaving the balance negative',()=>{
 const r=run({oldStatus:'Diterima',destinationStock:1,body:body(4,'Batal')});
 assert.equal(r.status,200,JSON.stringify(r));assert.equal(r.committed,true);assert.equal(r.rolledBack,false);
 assert.equal(r.state.warehouse.dst,1-4);
});
