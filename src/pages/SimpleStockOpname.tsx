import { alignRailTable } from '../lib/alignRailTable';
import { childTabClass, ui } from '../components/ui/interfaceStandards';
import DocumentTabBar from '../components/DocumentTabBar';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, CircleEllipsis, FileText, Info, List, Paperclip, Pencil, Plus, Printer, RefreshCw, Save, Search, Trash2, X } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { api } from '../lib/apiClient';
import { localDateKey } from '../lib/date';
import {ConfigurableTableHeaderCell, useConfigurableTable} from '../components/ConfigurableTable';
import IndonesianDateInput from '../components/IndonesianDateInput';
import './OpeningStockImport.css';
import './SimpleStockOpname.css';
import { InventoryDocumentTable, InventoryListToolbar, matchesInventoryPeriod, useInventoryColumns, useInventoryPeriod } from '../components/InventoryList';
import { useBeforeUnloadWarning } from '../hooks/useBeforeUnloadWarning';
import { useDismissOnOutside } from '../hooks/useDismissOnOutside';
import useAccurateDialogs from '../hooks/useAccurateDialogs';
import { previousOpnameMonth, warehousesMissingOpname } from '../lib/opnameReminder';

type Row = { itemId:string;code:string;name:string;unit:string;categoryName:string;systemQuantity:number;movementIn?:number;movementOut?:number;editVersion:string;finalQuantity:number|null;count:string };
type Document = {id:string;orderNumber:string;endDate:string;warehouseId:string;warehouseName:string;assignedUserName:string;notes:string;revision:number;entryMode:string;createdAt:string;lastUpdatedAt?:string;rows?:Row[];result?:{id?:string;resultNumber?:string;status?:string;adjustmentId?:string;adjustmentNumber?:string;notes?:string}};
type Adjustment = {adjustmentNumber:string;rows:{itemCode:string;itemName:string;quantity:number;unit:string}[]};
type Column='name'|'code'|'systemQuantity'|'count'|'variance'|'unit';
type DocumentColumn='orderNumber'|'endDate'|'warehouseName'|'notes'|'adjustment';
type WorkspaceSnapshot = {
  tab:boolean; list:boolean; info:boolean; document:Document|null; rows:Row[]; catalog:Row[];
  date:string; warehouse:string; notes:string; requestKey:string; dirty:boolean;
};
const detailTabs = ['Rincian Barang', 'Info Lainnya', 'Gambar'] as const;
const columns:Column[]=['name','code','systemQuantity','count','variance','unit'];
const labels:Record<Column,string>={name:'Nama Barang',code:'Kode Barang',systemQuantity:'Stok Sistem',count:'Hitung Fisik',variance:'Selisih',unit:'Satuan'};
const widths:Record<Column,number>={name:360,code:180,systemQuantity:130,count:140,variance:120,unit:85};
const documentLabels:Record<DocumentColumn,string>={orderNumber:'Nomor #',endDate:'Tanggal',warehouseName:'Gudang',notes:'Keterangan',adjustment:'Penyesuaian'};
const documentWidths:Record<DocumentColumn,number>={orderNumber:180,endDate:130,warehouseName:220,notes:300,adjustment:190};
const adjustmentLabel=(doc:Document)=>doc.result?.status==='Draft'?'Draf':doc.result?.adjustmentNumber||'Tanpa selisih';
const key = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), n=>n.toString(16).padStart(2,'0')).join('');
const countValue = (text:string):number|null => text===''?null:/^\d+$/.test(text)&&Number(text)<=2147483647?Number(text):NaN;
const normalize = (rows:Row[]) => rows.map(row=>({...row,count:row.finalQuantity===null||row.finalQuantity===undefined?'':String(row.finalQuantity)}));
const normalizeCatalog = (rows:Row[],document:Document) => {
  const originalStock=new Map(document.result?.status==='Posted'?(document.rows||[]).map(row=>[row.itemId,row.systemQuantity]):[]);
  return normalize(rows).map(row=>({...row,systemQuantity:originalStock.get(row.itemId)??row.systemQuantity}));
};
const html = (value:unknown) => String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const readWorkspaceSnapshot = (storageKey:string):WorkspaceSnapshot|null => {
  try {
    const value=JSON.parse(sessionStorage.getItem(storageKey)||'null');
    return value&&typeof value==='object'&&Array.isArray(value.rows)&&Array.isArray(value.catalog)?value:null;
  } catch { return null; }
};

export default function SimpleStockOpname({legacy}:{legacy:ReactNode}) {
  const {data,currentUser,currentBranchId,hasPermission,refreshData}=useApp();
  const {askAccurateConfirmation,accurateDialogs}=useAccurateDialogs();
  const navigate=useNavigate();
  const [searchParams,setSearchParams]=useSearchParams();
  const requestedDocument=searchParams.get('view');
  const [documentsLoaded,setDocumentsLoaded]=useState(false);
  const workspaceKey=`drac-stock-opname-workspace-v1:${currentUser?.id||currentUser?.username||'guest'}:${currentBranchId||'ALL'}`;
  const restored=useRef<WorkspaceSnapshot|null|undefined>(undefined);
  if(restored.current===undefined)restored.current=readWorkspaceSnapshot(workspaceKey);
  const snapshot=restored.current;
  const canSave=hasPermission('stock_opname:count');
  const canApply=canSave&&hasPermission('stock_opname:post');
  const canCreate=canSave&&hasPermission('stock_opname:create');
  const [legacyOpen,setLegacyOpen]=useState(false);
  const [documents,setDocuments]=useState<Document[]>([]);
  const [document,setDocument]=useState<Document|null>(snapshot?.document||null);
  const [tab,setTab]=useState(snapshot?.tab||false),[list,setList]=useState(snapshot?.list??true),[info,setInfo]=useState(snapshot?.info||false);
  const [rows,setRows]=useState<Row[]>(snapshot?.rows||[]),[date,setDate]=useState(snapshot?.date||localDateKey()),[warehouse,setWarehouse]=useState(snapshot?.warehouse||''),[notes,setNotes]=useState(snapshot?.notes||'');
  const [requestKey,setRequestKey]=useState(snapshot?.requestKey||key),[dirty,setDirty]=useState(snapshot?.dirty||false),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
  const [search,setSearch]=useState(''),[filter,setFilter]=useState('all'),[listSearch,setListSearch]=useState('');
  const period = useInventoryPeriod();
  const [listWarehouse, setListWarehouse] = useState('');
  useEffect(() => setListWarehouse(''), [currentBranchId]);
  const [importOpen,setImportOpen]=useState(false),[linked,setLinked]=useState<Adjustment|null>(null);
  const [catalog,setCatalog]=useState<Row[]>(snapshot?.catalog||[]),[addSearch,setAddSearch]=useState(''),[addOpen,setAddOpen]=useState(false),[tableSearchOpen,setTableSearchOpen]=useState(false);
  const [detailItemId,setDetailItemId]=useState('');
  const [detailTab,setDetailTab]=useState<typeof detailTabs[number]>('Rincian Barang');
  const detailRow=rows.find(row=>row.itemId===detailItemId);
  const detailDialog=useRef<HTMLDialogElement>(null);
  const detailPrice = detailRow ? data.items.find(item => item.id === detailRow.itemId)?.sellingPrice : undefined;
  const detailCount = detailRow ? countValue(detailRow.count) : null;
  const detailVariance = detailRow && detailCount !== null ? detailCount - detailRow.systemQuantity : null;
  const stockBeforeText = detailRow && `${detailRow.systemQuantity.toLocaleString('id-ID')} ${detailRow.unit}`;
  const varianceText = detailVariance === null ? '—' : Number.isNaN(detailVariance) ? 'Tidak valid'
    : `${detailVariance > 0 ? '+' : ''}${detailVariance.toLocaleString('id-ID')} ${detailRow?.unit}`;
  const varianceClass = detailVariance !== null && detailVariance < 0 ? 'usage-stock-short' : undefined;
  useEffect(()=>{if(detailRow&&!detailDialog.current?.open)detailDialog.current?.showModal();},[detailRow]);
  const [selectedCategories,setSelectedCategories]=useState<string[]>([]);
  const [categoryOpen,setCategoryOpen]=useState(false),[scope,setScope]=useState('activity'),[categorySearch,setCategorySearch]=useState('');
  const table=useConfigurableTable<Column>({storageKey:`opname-table-v1:${currentUser?.id||'guest'}`,defaultOrder:columns,defaultWidths:widths,sortableKeys:columns});
  const orderedColumns=table.isDesktop?table.order:columns;
  const documentTable = useInventoryColumns('opname-list-table-v1:' + (currentUser?.id || 'guest'), documentLabels, documentWidths);

  const applied=document?.result?.status==='Posted';
  const [saveMenuOpen,setSaveMenuOpen]=useState(false);
  const saveMenuRef=useRef<HTMLDivElement>(null);
  useDismissOnOutside(saveMenuOpen, saveMenuRef, () => setSaveMenuOpen(false), { focusOut: false });
  const clearWorkspaceSnapshot=()=>{try{sessionStorage.removeItem(workspaceKey);}catch{ /* storage tidak tersedia */ }};
  useEffect(()=>{const closeTab=(event:Event)=>{const path=(event as CustomEvent<{path?:string}>).detail?.path;if(path==='/reports/stock-count-sheet')clearWorkspaceSnapshot();};window.addEventListener('drac:workspace-tab-closing',closeTab);return()=>window.removeEventListener('drac:workspace-tab-closing',closeTab);},[workspaceKey]);
  useEffect(()=>{try{sessionStorage.setItem(workspaceKey,JSON.stringify({tab,list,info,document,rows,catalog,date,warehouse,notes,requestKey,dirty} satisfies WorkspaceSnapshot));}catch{ /* storage tidak tersedia */ }},[workspaceKey,tab,list,info,document,rows,catalog,date,warehouse,notes,requestKey,dirty]);
  const lock=useRef(false),file=useRef<HTMLInputElement>(null);
  const warehouses=data.warehouses.filter(w=>w.isActive&&!w.isSystem&&(currentBranchId==='ALL'||w.branchId===currentBranchId));
  const loadList=async()=>{const result=await api.get<Document[]>('stock-opnames');if(!result.success)throw new Error(result.message);setDocuments(result.data||[]);setDocumentsLoaded(true);};
  useEffect(()=>{void loadList().catch(e=>setMessage(e.message));},[]);
  useBeforeUnloadWarning(dirty);
  const run=async(work:()=>Promise<void>)=>{if(lock.current)return;lock.current=true;setBusy(true);setMessage('');try{await work();}catch(e){setMessage(e instanceof Error?e.message:'Proses gagal.');}finally{lock.current=false;setBusy(false);}};
  const discard=async()=>!dirty||askAccurateConfirmation({title:'Perubahan Belum Disimpan',message:'Perubahan belum disimpan. Tutup tanpa menyimpan?',confirmLabel:'Tutup'});
  const clear=()=>{clearWorkspaceSnapshot();setDetailItemId('');setDocument(null);setRows([]);setCatalog([]);setAddSearch('');setAddOpen(false);setTableSearchOpen(false);setDate(localDateKey());setWarehouse('');setNotes('');setDirty(false);setSearch('');setFilter('all');setRequestKey(key());setInfo(false);setImportOpen(false);setMessage('');setCategoryOpen(false);setSaveMenuOpen(false);};
  const newDocument=async()=>{if(!await discard())return;clear();setTab(true);setList(false);};
  // Dari pengingat bulanan: Data Baru dengan gudang dan tanggal akhir bulan sudah terisi.
  const newDocumentFor=async(warehouseId:string,targetDate:string)=>{if(!await discard())return;clear();setTab(true);setList(false);void run(async()=>{await preview(warehouseId,targetDate);setWarehouse(warehouseId);setDate(targetDate);});};
  const close=async()=>{if(!await discard())return;clear();setTab(false);setList(true);};
  const open=async(id:string)=>{
    const result=await api.get<Document>(`stock-opnames/${encodeURIComponent(id)}`);
    if(!result.success||!result.data)throw new Error(result.message||'Opname tidak ditemukan');
    const doc=result.data;
    const available=await api.get<{rows:Row[]}>(`stock-opnames?preview=1&warehouseId=${encodeURIComponent(doc.warehouseId)}&date=${doc.endDate}`);
    if(!available.success||!available.data)throw new Error(available.message||'Daftar barang gagal dimuat');
    setCatalog(normalizeCatalog(available.data.rows,doc));setAddSearch('');setAddOpen(false);setTableSearchOpen(false);
    setDetailItemId('');setDocument(doc);setRows(normalize(doc.rows||[]));setWarehouse(doc.warehouseId);setDate(doc.endDate);setNotes(doc.notes||'');setDirty(false);setTab(true);setList(false);setInfo(false);setSearch('');setFilter('all');
  };
  useEffect(()=>{
    if(!requestedDocument||!documentsLoaded||busy)return;
    const target=documents.find(row=>row.id===requestedDocument||row.orderNumber===requestedDocument||row.result?.id===requestedDocument||row.result?.resultNumber===requestedDocument);
    if(target&&target.entryMode!=='simple'){setLegacyOpen(true);return;}
    if(target){void discard().then(ok=>{if(ok){setLegacyOpen(false);void run(()=>open(target.id));}});}
    else{setLegacyOpen(false);setList(true);setMessage('Stok opname sumber tidak ditemukan atau sudah tidak dapat diakses.');}
    setSearchParams(params=>{const next=new URLSearchParams(params);next.delete('view');return next;},{replace:true});
  },[requestedDocument,documentsLoaded,documents,busy,setSearchParams]);
  const preview=async(nextWarehouse:string,nextDate:string,preserve=false)=>{
    if(!nextWarehouse){setRows([]);setCatalog([]);return;}
    const result=await api.get<{rows:Row[]}>(`stock-opnames?preview=1&warehouseId=${encodeURIComponent(nextWarehouse)}&date=${nextDate}`);
    if(!result.success||!result.data)throw new Error(result.message||'Stok gagal dimuat');
    const fresh=normalize(result.data.rows);setCatalog(fresh);
    setRows(preserve?rows.map(row=>({...fresh.find(item=>item.itemId===row.itemId)??row,count:row.count})):[]);
    setAddSearch('');setAddOpen(false);
  };
  const changeHeader=(nextWarehouse:string,nextDate:string)=>void run(async()=>{
    if(dirty&&!await askAccurateConfirmation({title:'Ganti Tanggal atau Gudang',message:'Ganti tanggal atau gudang dan kosongkan hasil hitung yang belum disimpan?',confirmLabel:'Ganti'}))return;
    await preview(nextWarehouse,nextDate);setWarehouse(nextWarehouse);setDate(nextDate);setDirty(!!document);
  });
  const reload=()=>void run(async()=>{
    if(!await askAccurateConfirmation({title:'Muat Ulang Stok Acuan',message:'Muat ulang stok acuan? Hasil hitung yang diketik tetap dipertahankan untuk diperiksa kembali.',confirmLabel:'Muat Ulang'}))return;
    if(document&&applied){
      const result=await api.get<Document>(`stock-opnames/${document.id}`);if(!result.success||!result.data)throw new Error(result.message);
      if(result.data.revision!==document.revision)throw new Error('Dokumen telah diubah pengguna lain. Tutup lalu buka ulang dokumen.');
      const available=await api.get<{rows:Row[]}>(`stock-opnames?preview=1&warehouseId=${encodeURIComponent(warehouse)}&date=${date}`);
      if(!available.success||!available.data)throw new Error(available.message);
      const fresh=result.data.rows||[],pool=normalizeCatalog(available.data.rows,result.data);setCatalog(pool);setDocument(result.data);
      setRows(rows.map(row=>{const stored=fresh.find(x=>x.itemId===row.itemId);return stored?{...row,editVersion:stored.editVersion}:{...pool.find(x=>x.itemId===row.itemId)??row,count:row.count};}));
    }else await preview(warehouse,date,true);
    setMessage('Stok dimuat ulang. Periksa hasil hitung sebelum klik Simpan.');
  });
  const candidates=catalog.filter(item=>!rows.some(row=>row.itemId===item.itemId)&&`${item.code} ${item.name}`.toLowerCase().includes(addSearch.toLowerCase())).slice(0,30);
  const addItem=(item:Row)=>{if(busy||!canSave)return;setRows(current=>current.some(row=>row.itemId===item.itemId)?current:[...current,{...item,count:''}]);setDirty(true);setAddSearch('');setAddOpen(false);setSearch('');setFilter('all');};
  const updateCount = (itemId:string, count:string) => {
    setRows(current=>current.map(item=>item.itemId===itemId?{...item,count}:item));
    setDirty(true);
  };
  const removeItem=(itemId:string)=>{
    if(busy||!canSave)return;
    setRows(current=>current.filter(row=>row.itemId!==itemId));
    setDetailItemId('');setDirty(true);
  };
  const save=(mode:'draft'|'apply'='apply')=>void run(async()=>{
    setSaveMenuOpen(false);
    if(!canSave||(!document&&!canCreate)||(mode==='apply'&&!canApply))return;
    if(!warehouse||(mode==='apply'&&!applied&&!rows.some(row=>row.count!=='')))throw new Error('Pilih gudang dan isi hasil hitung minimal satu barang.');
    const remainingIds=new Set(rows.map(row=>row.itemId));
    const payload={action:'save-simple',mode,date,warehouseId:warehouse,notes,requestKey,revision:document?.revision,
      removedItems:(document?.rows||[]).filter(row=>!remainingIds.has(row.itemId)).map(row=>({itemId:row.itemId,editVersion:row.editVersion})),
      rows:rows.map(row=>{const value=countValue(row.count);if(Number.isNaN(value))throw new Error(`Hitung fisik ${row.code} harus bilangan bulat 0–2.147.483.647.`);return{itemId:row.itemId,systemQuantity:row.systemQuantity,editVersion:row.editVersion,finalQuantity:value};})};
    const response=document?await api.update('stock-opnames',document.id,payload):await api.create('stock-opnames',payload);
    if(!response.success)throw new Error(response.message);
    setDirty(false);
    const savedId=(response.data as {id:string}).id;
    await open(savedId);await loadList();
    setMessage(response.message||'Opname disimpan.');
    void refreshData().catch(()=>setMessage('Opname tersimpan. Muat ulang aplikasi untuk memperbarui stok di menu lain.'));
  });
  const remove=()=>void run(async()=>{
    if(!document||!hasPermission('stock_opname:delete'))return;
    if(!await askAccurateConfirmation({title:'Konfirmasi Penghapusan',message:`Hapus ${document.orderNumber} beserta penyesuaian terkait? Dampak opname pada stok akan dikembalikan.`,confirmLabel:'Hapus',destructive:true}))return;
    const result=await api.removeWithBody('stock-opnames',document.id,{target:'simple',revision:document.revision});
    if(!result.success)throw new Error(result.message);clear();setTab(false);setList(true);await loadList();setMessage(result.message||'Opname dihapus.');void refreshData().catch(()=>{});
  });
  const showAdjustment=()=>void run(async()=>{
    const id=document?.result?.adjustmentId;if(!id)return;
    const result=await api.get<Adjustment>(`stock-adjustments/${id}`);if(!result.success||!result.data)throw new Error(result.message);setLinked(result.data);
  });
  const template=()=>void run(async()=>{
    const {Workbook}=await import('exceljs');const book=new Workbook();const sheet=book.addWorksheet('Opname');
    sheet.columns=[{header:'Kode Barang',key:'code',width:25},{header:'Nama Barang',key:'name',width:55},{header:'Hitung Fisik',key:'count',width:18}];
    (rows.length?rows:catalog).forEach(row=>sheet.addRow({code:row.code,name:row.name,count:row.count===''?null:countValue(row.count)}));
    sheet.getRow(1).font={bold:true};const buffer=await book.xlsx.writeBuffer();
    const url=URL.createObjectURL(new Blob([buffer],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));const anchor=window.document.createElement('a');anchor.href=url;anchor.download='Template Stok Opname.xlsx';anchor.click();setTimeout(()=>URL.revokeObjectURL(url),1000);setImportOpen(false);
  });
  const importFile=(selected:File)=>void run(async()=>{
    if(selected.size>10*1024*1024)throw new Error('Ukuran file maksimal 10 MB.');
    const {default:readExcel}=await import('read-excel-file');const sheet=await readExcel(selected);
    const header=(sheet[0]||[]).map(value=>String(value??'').trim().toLowerCase());
    const codeIndex=header.indexOf('kode barang'),countIndex=header.indexOf('hitung fisik');
    if(codeIndex<0||countIndex<0)throw new Error('Gunakan kolom Kode Barang dan Hitung Fisik sesuai template.');
    const available=[...rows,...catalog.filter(item=>!rows.some(row=>row.itemId===item.itemId))];
    const counts=new Map<string,string>();const codes=new Set(available.map(row=>row.code.toUpperCase()));
    for(const [index,cells] of sheet.slice(1).entries()){
      if(cells.every(cell=>cell===null||cell===''))continue;
      const code=String(cells[codeIndex]??'').trim().toUpperCase(),value=String(cells[countIndex]??'').trim();
      if(!codes.has(code))throw new Error(`Baris ${index+2}: kode ${code||'(kosong)'} tidak ada di lembar opname.`);
      if(counts.has(code))throw new Error(`Kode ${code} muncul lebih dari sekali.`);
      if(Number.isNaN(countValue(value)))throw new Error(`Baris ${index+2}: Hitung Fisik harus bilangan bulat tidak negatif.`);
      counts.set(code,value);
    }
    if(!counts.size)throw new Error('Tidak ada baris barang dalam file.');
    setRows(available.filter(row=>rows.some(old=>old.itemId===row.itemId)||counts.has(row.code.toUpperCase())).map(row=>counts.has(row.code.toUpperCase())?{...row,count:counts.get(row.code.toUpperCase())!}:row));setDirty(true);setImportOpen(false);setSearch('');setFilter('all');setMessage(`${counts.size} barang dimuat. Periksa selisih, lalu klik Simpan.`);
  });
  const visible=rows.filter(row=>{
    if(!`${row.name} ${row.code}`.toLowerCase().includes(search.toLowerCase()))return false;
    const count=countValue(row.count),variance=count===null?null:count-row.systemQuantity;
    return filter==='all'||(filter==='blank'?count===null:filter==='match'?variance===0:variance!==null&&variance!==0);
  });
  if(table.sort){const {key:sortKey,direction}=table.sort;const value=(row:Row):string|number|null=>sortKey==='count'?countValue(row.count):sortKey==='variance'?(row.count===''?null:Number(row.count)-row.systemQuantity):row[sortKey];visible.sort((a,b)=>{const x=value(a),y=value(b);if(x===null)return y===null?0:1;if(y===null)return -1;const cmp=typeof x==='number'&&typeof y==='number'?x-y:String(x).localeCompare(String(y),'id',{numeric:true});return (direction==='asc'?cmp:-cmp)||a.itemId.localeCompare(b.itemId);});}
  const visibleDocuments=documents.filter(doc=>doc.entryMode==='simple'&&matchesInventoryPeriod(doc.endDate, period.from, period.to) && (!listWarehouse || doc.warehouseId === listWarehouse)&&`${doc.orderNumber} ${doc.warehouseName} ${doc.notes}`.toLowerCase().includes(listSearch.trim().toLowerCase()));
  const categoryRows=catalog.filter(row=>scope==='all'||row.systemQuantity!==0||(scope==='activity'&&((row.movementIn||0)!==0||(row.movementOut||0)!==0)));
  const categories=[...new Set(catalog.map(row=>row.categoryName))].filter(name=>name.toLowerCase().includes(categorySearch.toLowerCase()));
  const selectedCategoryAvailable=catalog.filter(row=>selectedCategories.includes(row.categoryName)&&!rows.some(old=>old.itemId===row.itemId));
  const selectedCategoryRows=categoryRows.filter(row=>selectedCategories.includes(row.categoryName)&&!rows.some(old=>old.itemId===row.itemId));
  const takeCategories=()=>{if(!selectedCategoryRows.length)return;setRows(current=>[...current,...selectedCategoryRows.filter(row=>!current.some(old=>old.itemId===row.itemId)).map(row=>({...row,count:''}))]);setDirty(true);setCategoryOpen(false);setSearch('');setFilter('all');setMessage(`${selectedCategoryRows.length} barang dari ${selectedCategories.length} kategori ditambahkan.`);};
  const reminder=previousOpnameMonth(localDateKey());
  const missingOpname=documentsLoaded?warehousesMissingOpname(warehouses,documents,reminder.month):[];
  const reminderMonthLabel=new Intl.DateTimeFormat('id-ID',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(`${reminder.lastDate}T00:00:00Z`));
  const checked=rows.filter(row=>row.count!=='').length;
  const differences=rows.filter(row=>row.count!==''&&countValue(row.count)!==row.systemQuantity).length;
  const print=()=>{
    const popup=window.open('','_blank','width=1100,height=800');if(!popup){setMessage('Izinkan jendela cetak pada browser.');return;}
    const selectedWarehouse=data.warehouses.find(w=>w.id===warehouse)?.name||warehouse;
    popup.document.write(`<!doctype html><html><head><title>${html(document?.orderNumber||'Lembar Stok Opname')}</title><style>@page{size:A4 landscape;margin:12mm}body{font:12px Arial}table{border-collapse:collapse;width:100%}td,th{border:1px solid #bbb;padding:6px;text-align:left}thead{display:table-header-group}tr{break-inside:avoid}</style></head><body><h2>DOKTER AC MOBIL — Stok Opname</h2><p>${html(document?.orderNumber||'Belum disimpan')} · ${html(date)} · ${html(selectedWarehouse)}</p><p>${html(notes)}</p><table><thead><tr><th>Nama Barang</th><th>Kode</th><th>Stok Sistem</th><th>Hitung Fisik</th><th>Selisih</th><th>Satuan</th></tr></thead><tbody>${visible.map(row=>`<tr><td>${html(row.name)}</td><td>${html(row.code)}</td><td>${row.systemQuantity}</td><td>${html(row.count)}</td><td>${row.count===''?'':html(Number(row.count)-row.systemQuantity)}</td><td>${html(row.unit)}</td></tr>`).join('')}</tbody></table></body></html>`);popup.document.close();popup.focus();popup.print();
  };
  const notice = message&&<div role="status" className="adjustment-message">{message}<button className="ml-auto" onClick={()=>setMessage('')} aria-label="Tutup pesan"><X size={16}/></button></div>;
  if(legacyOpen)return <><button className="adjustment-outline mb-3" onClick={()=>setLegacyOpen(false)}>Kembali ke Stok Opname</button>{legacy}</>;
  return <div className={list ? 'app-module-page inventory-list-page' : 'app-module-page adjustment-workspace opname-workspace'} aria-busy={busy}>{accurateDialogs}
    <DocumentTabBar label="Tab Stok Opname" activeKey={list ? 'list' : document?.id ?? 'entry'}>
      <button type="button" aria-label="Daftar Stok Opname" title="Daftar Stok Opname" aria-current={list ? 'page' : undefined} className={ui.childListTab} onClick={()=>setList(true)}><List size={20}/></button>
      {tab && <div className={childTabClass(!list)}>
        <button type="button" aria-current={!list ? 'page' : undefined} onClick={()=>setList(false)}>{document?.orderNumber||'Data Baru'}{dirty?' *':''}</button>
        <button type="button" aria-label="Tutup Data Baru" disabled={busy} onClick={close}><X size={17}/></button>
      </div>}
    </DocumentTabBar>
    {list?<div className="app-fill-stack">
      {notice}
      {missingOpname.length>0&&<section className="opname-reminder" aria-label={`Pengingat Stok Opname ${reminderMonthLabel}`}>
        <p>Stok Opname {reminderMonthLabel} belum diterapkan untuk gudang berikut. Buat opname bertanggal {reminder.lastDate.split('-').reverse().join('/')} agar selisih stok bulan itu tercatat.</p>
        <ul>{missingOpname.map(item=><li key={item.warehouseId}>
          <span>{item.warehouseName}{item.draftId?' · masih draf':''}</span>
          {item.draftId
            ?<button type="button" className="adjustment-outline" disabled={busy} onClick={async()=>{const draftId=item.draftId!;if(await discard())void run(()=>open(draftId));}}>Lanjutkan draf</button>
            :<button type="button" className="adjustment-outline" disabled={busy||!canCreate} onClick={()=>void newDocumentFor(item.warehouseId,reminder.lastDate)}>Buat opname</button>}
        </li>)}</ul>
      </section>}
      <InventoryListToolbar name="Stok Opname" {...period} search={listSearch} onSearch={setListSearch} placeholder="Cari nomor, gudang, keterangan…" count={visibleDocuments.length}
        filterCount={[listWarehouse, listSearch.trim()].filter(Boolean).length} clearFilters={() => { setListWarehouse(''); setListSearch(''); }}
        filters={<label>Gudang<select value={listWarehouse} onChange={event => setListWarehouse(event.target.value)}>
          <option value="">Semua gudang</option>{Array.from(new Map(documents.filter(doc => doc.entryMode === 'simple').map(doc => [doc.warehouseId, doc.warehouseName]))).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select></label>}
        actions={<><button className="stock-movement-tool-button" aria-label="Tambah Stok Opname" disabled={!canCreate || busy} onClick={newDocument}><Plus/></button>
          <button className="stock-movement-tool-button" title="Muat ulang daftar" disabled={busy} onClick={() => void run(loadList)}><RefreshCw size={18}/></button></>}
        tools={<button className="adjustment-outline" disabled={busy} onClick={async () => { if (await discard()) setLegacyOpen(true); }}>Dokumen Lama</button>} columns={documentTable.menu}/>
      <InventoryDocumentTable rows={visibleDocuments} layout={documentTable} filterKey={JSON.stringify([currentBranchId, period.from, period.to, listWarehouse, listSearch])}
        empty={documents.some(doc => doc.entryMode === 'simple') ? 'Tidak ada opname yang sesuai filter.' : 'Belum ada Stok Opname. Klik + untuk mulai menghitung.'}
        value={(doc, column) => column === 'adjustment' ? adjustmentLabel(doc) : doc[column] || ''}
        render={(doc, column) => {
          if (column === 'orderNumber') return <button disabled={busy} className="opname-link" onClick={async () => { if (await discard()) void run(() => open(doc.id)); }}>{doc.orderNumber}</button>;
          if (column === 'endDate') return doc.endDate.split('-').reverse().join('/');
          return column === 'adjustment' ? adjustmentLabel(doc) : doc[column] || '—';
        }}/>
    </div>:<div className="app-module-panel !block !p-0">
      {notice}
      <div className="opname-form">
      <main><div className="opname-header"><label><span>Tanggal Opname <b>*</b></span><IndonesianDateInput value={date} max={localDateKey()} disabled={applied||busy} onChange={value=>changeHeader(warehouse,value)}/></label><label><span>No. Opname #</span><input value={document?.orderNumber||'Otomatis'} readOnly/></label><label><span>Gudang <b>*</b></span><select aria-label="Gudang" value={warehouse} disabled={applied||busy} onChange={e=>changeHeader(e.target.value,date)}><option value="">Pilih Gudang</option>{warehouses.map(w=><option key={w.id} value={w.id}>{w.name}</option>)}</select></label><label><span>Penyesuaian</span>{document?.result?.adjustmentId?<button className="opname-link" disabled={busy} onClick={showAdjustment}>{document.result.adjustmentNumber}</button>:<span className="opname-muted">{document?.result?.status==='Draft'?'Draf · stok belum berubah':document?'Tanpa selisih':'Otomatis jika ada selisih'}</span>}</label>{!applied&&<p className="opname-date-hint">Stok Sistem dihitung sampai akhir hari Tanggal Opname (pukul 23.59). Hitung fisik setelah transaksi hari itu selesai.</p>}</div>
      <div className="adjustment-body-wrap"><nav className="adjustment-side-tabs"><button title="Rincian Barang" className={!info?'active':''} onClick={()=>setInfo(false)}><FileText size={18}/></button><button title="Info Lainnya" className={info?'active':''} onClick={()=>setInfo(true)}><Info size={18}/></button></nav><section className={`adjustment-body opname-body ${info?'opname-body-info':''}`}>
        {info?<div className="opname-info">
          <header className="opname-info-heading"><div><Info size={21}/><h2>Info Lainnya</h2></div><span className={`opname-status ${applied?'applied':''}`}>{document?(applied?'Sudah Diterapkan':'Draf'):'Belum disimpan'}</span></header>
          <label className="opname-info-notes"><span>Keterangan</span><textarea aria-label="Keterangan opname" rows={3} value={notes} maxLength={255} disabled={busy||!canSave} placeholder="Tambahkan catatan pemeriksaan atau alasan selisih stok…" onChange={e=>{setNotes(e.target.value);setDirty(true);}}/></label>
          <div className="opname-recap-heading">Rekap Penghitungan</div><dl className="opname-info-summary"><div><dd>{rows.length}</dd><dt>Barang</dt></div><div><dd>{checked}</dd><dt>Dihitung</dt></div><div className="matched"><dd>{rows.filter(row=>row.count!==''&&countValue(row.count)===row.systemQuantity).length}</dd><dt>Cocok</dt></div><div className="variance"><dd>{rows.filter(row=>row.count!==''&&!Number.isNaN(countValue(row.count))&&countValue(row.count)!==row.systemQuantity).length}</dd><dt>Berselisih</dt></div><div><dd>{rows.length-checked}</dd><dt>Belum dihitung</dt></div></dl>
          {rows.some(row=>Number.isNaN(countValue(row.count)))&&<p className="opname-info-warning">{rows.filter(row=>Number.isNaN(countValue(row.count))).length} hitungan perlu diperbaiki sebelum disimpan.</p>}
          <div className="opname-info-metadata"><dl><div><dt>Pemeriksa</dt><dd>{document?.assignedUserName||currentUser?.name||currentUser?.username||'Pengguna saat ini'}</dd></div><div><dt>Penyesuaian</dt><dd>{document?.result?.adjustmentId?<button className="opname-link" disabled={busy} onClick={showAdjustment}>{document.result.adjustmentNumber} ↗</button>:applied?'Tanpa selisih':'Belum diterapkan'}</dd></div></dl><dl><div><dt>Dibuat</dt><dd>{document?.createdAt||'—'}</dd></div><div><dt>Terakhir diperbarui</dt><dd>{document?.lastUpdatedAt||document?.createdAt||'—'}</dd></div></dl></div>
          <footer className="opname-info-footer"><span>{dirty?'Ada perubahan belum disimpan':document?'Perubahan sudah tersimpan':'Dokumen baru'}</span>{document&&<span>Revisi {document.revision}</span>}</footer>
        </div>:<>
        <div className="opname-toolbar opname-entry-toolbar">
          <div className="opname-add-search">
            <div className="opname-search"><input aria-label="Cari atau pilih barang" placeholder="Cari/Pilih Barang & Jasa…" value={addSearch} disabled={!warehouse||busy||!canSave} onFocus={()=>setAddOpen(true)} onChange={e=>{setAddSearch(e.target.value);setAddOpen(true);}} onKeyDown={e=>{if(e.key==='Escape')setAddOpen(false);if(e.key==='Enter'&&candidates.length===1){e.preventDefault();addItem(candidates[0]);}}}/><button aria-label="Pilih barang untuk ditambahkan" disabled={!warehouse||busy||!canSave} onClick={()=>setAddOpen(!addOpen)}><Search size={18}/></button></div>
            {addOpen&&warehouse&&<div className="adjustment-suggestions">{candidates.map(item=><button key={item.itemId} onClick={()=>addItem(item)}><strong>{item.code}</strong><span>{item.name}</span></button>)}{!candidates.length&&<div className="adjustment-empty">{catalog.length===rows.length?'Semua barang sudah ada di tabel.':'Barang tidak ditemukan.'}</div>}</div>}
          </div>
          <div className="adjustment-dropdown"><button className="adjustment-outline" disabled={!catalog.length||busy||!canSave} onClick={()=>{setImportOpen(!importOpen);setAddOpen(false);}}>Ambil <ChevronDown size={14}/></button>{importOpen&&<div className="adjustment-menu"><button onClick={()=>{setSelectedCategories([]);setCategorySearch('');setCategoryOpen(true);setImportOpen(false);}}>Per Kategori</button><button onClick={()=>{setRows(current=>[...current,...catalog.filter(item=>!current.some(row=>row.itemId===item.itemId))]);setDirty(true);setImportOpen(false);setSearch('');setFilter('all');}}>Semua Barang</button><button onClick={()=>file.current?.click()}>Impor dari Excel</button><button onClick={template}>Unduh Template Excel</button></div>}</div>
          <button className="adjustment-icon" title="Muat ulang stok acuan" disabled={busy||!warehouse} onClick={reload}><RefreshCw size={17}/></button>
          <div className="opname-table-search-tools"><button className="adjustment-icon" aria-label="Cari barang di tabel" aria-expanded={tableSearchOpen} title="Cari barang di tabel" onClick={()=>{setTableSearchOpen(!tableSearchOpen);setSearch('');setAddOpen(false);}}><Search size={18}/></button><h2>Rincian Barang <b>*</b></h2></div>
        </div>
        {(tableSearchOpen||rows.length>0)&&<div className="opname-table-filters">{tableSearchOpen&&<div className="opname-search"><input autoFocus placeholder="Cari barang di tabel…" aria-label="Pencarian Barang" value={search} onChange={e=>setSearch(e.target.value)}/><button aria-label="Tutup pencarian tabel" onClick={()=>{setSearch('');setTableSearchOpen(false);}}><X size={16}/></button></div>}<span>{rows.length} Barang</span><button className="adjustment-outline" onClick={table.resetLayout}>Reset Kolom</button><select aria-label="Filter hasil hitung" value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">Semua Barang</option><option value="blank">Belum Dihitung</option><option value="match">Cocok</option><option value="difference">Berselisih</option></select></div>}
        <input ref={file} type="file" hidden accept=".xlsx" onChange={e=>{const selected=e.target.files?.[0];e.target.value='';if(selected)void importFile(selected);}}/>
        <div className="app-table-scroll adjustment-table-scroll opname-items app-rail-table" ref={alignRailTable}><table style={table.isDesktop?{minWidth:orderedColumns.reduce((sum,col)=>sum+table.widths[col],56)}:undefined}><colgroup>{orderedColumns.map(col=><col key={col} style={{width:table.isDesktop?table.widths[col]:widths[col]}}/>)}<col style={{width:56}}/></colgroup><thead><tr>{orderedColumns.map(col=><ConfigurableTableHeaderCell key={col} columnKey={col} label={labels[col]} sortable movable={table.isDesktop} sort={table.sort} onMove={table.moveColumn} onSort={table.toggleSort} onResize={table.beginResize} onResetWidth={table.resetWidth}/>)}<th scope="col" className="opname-action-cell">Aksi</th></tr></thead><tbody>{visible.map(row=>{const value=countValue(row.count),variance=value===null?null:value-row.systemQuantity;
          const cells:Record<Column,ReactNode>={name:row.name,code:row.code,systemQuantity:row.systemQuantity,unit:row.unit,count:<input aria-label={`Hitung ${row.code}`} inputMode="numeric" placeholder="—" value={row.count} disabled={busy||!canSave} className={Number.isNaN(value)?'invalid':''} onChange={e=>updateCount(row.itemId,e.target.value)}/>,variance:variance===null?'—':Number.isNaN(variance)?'Tidak valid':variance>0?`+${variance}`:variance===0?'0 · Cocok':variance};
          return <tr key={row.itemId} className="opname-detail-row" tabIndex={0} aria-label={`Rincian barang ${row.name}`} onClick={event=>{if(!(event.target as HTMLElement).closest('input,button,a,select,textarea'))setDetailItemId(row.itemId);}} onKeyDown={event=>{if(event.target===event.currentTarget&&(event.key==='Enter'||event.key===' ')){event.preventDefault();setDetailItemId(row.itemId);}}}>{orderedColumns.map(col=><td key={col} title={col==='name'?row.name:undefined} className={`${col==='systemQuantity'||col==='variance'?'opname-numeric':''} ${col==='variance'&&variance!==null?(variance<0?'opname-negative':variance>0?'opname-positive':'opname-match'):''}`}>{cells[col]}</td>)}
            <td className="opname-action-cell"><button type="button" className="opname-row-delete" disabled={busy||!canSave} title="Hapus dari opname" aria-label={`Hapus ${row.name} dari opname`} onClick={()=>removeItem(row.itemId)}><Trash2 size={16}/></button></td>
          </tr>;})}</tbody></table>{!visible.length&&<div className="adjustment-empty">{!warehouse?'Pilih gudang untuk menampilkan barang.':busy?'Memuat barang…':!rows.length?'Belum ada data. Tambahkan barang melalui kolom di sebelah kiri.':'Tidak ada barang yang sesuai.'}</div>}</div>
        <footer className="opname-summary"><span>{checked} dihitung · {checked-differences} cocok · {differences} berselisih</span><span>Kosong = belum diperiksa · 0 = barang habis</span></footer></>}
      </section></div></main>
      <aside className="opname-rail"><div className="opname-save-split" ref={saveMenuRef}><button className="save" aria-label="Simpan" title="Simpan dan terapkan hasil opname" disabled={busy||!canApply||(!document&&!canCreate)||(!checked&&!applied)||(!dirty&&applied)} onClick={()=>save('apply')}><Save/><span>Simpan</span></button><button className="opname-save-arrow" aria-label="Pilihan simpan" aria-haspopup="menu" aria-expanded={saveMenuOpen} disabled={busy||applied||!canSave||(!document&&!canCreate)} onClick={()=>setSaveMenuOpen(!saveMenuOpen)}><ChevronDown size={15}/></button>{saveMenuOpen&&<div className="opname-save-menu" role="menu"><button role="menuitem" disabled={!warehouse||(!dirty&&!!document)} onClick={()=>save('draft')}>Simpan Draf</button></div>}</div><button title="Cetak" aria-label="Cetak" disabled={!rows.length||busy} onClick={print}><Printer/></button><button title="Lampiran belum diaktifkan" aria-label="Lampiran" disabled><Paperclip/></button><button title="Menu lainnya belum diaktifkan" aria-label="Menu lainnya" disabled><CircleEllipsis/></button>{document&&<button className="delete" title="Hapus Opname" aria-label="Hapus Opname" disabled={busy||!hasPermission('stock_opname:delete')} onClick={remove}><Trash2/></button>}</aside>
      </div>
    </div>}
    {detailRow&&<dialog ref={detailDialog} className="adjustment-modal opname-detail-dialog" aria-labelledby="opname-detail-title" onClose={()=>{setDetailItemId('');setDetailTab('Rincian Barang');}} onClick={event=>{if(event.target===event.currentTarget){const rect=event.currentTarget.getBoundingClientRect();if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)event.currentTarget.close();}}}>
      <header>
        <h2 id="opname-detail-title"><Pencil size={16}/> Rincian Stok Opname</h2>
        <button type="button" aria-label="Tutup rincian stok opname" onClick={()=>detailDialog.current?.close()}><X size={18}/></button>
      </header>
      <div className="adjustment-modal-content">
        <div className="adjustment-modal-tabs" role="tablist" aria-label="Rincian stok opname">
          {detailTabs.map((tab,index)=><button type="button" key={tab} id={`opname-detail-tab-${index}`} role="tab"
            aria-selected={detailTab===tab} aria-controls="opname-detail-panel" tabIndex={detailTab===tab?0:-1}
            className={detailTab===tab?'active':''} onClick={()=>setDetailTab(tab)}
            onKeyDown={event=>{
              const next = {ArrowRight:(index+1)%detailTabs.length,ArrowLeft:(index+detailTabs.length-1)%detailTabs.length,Home:0,End:detailTabs.length-1}[event.key];
              if(next===undefined)return;
              event.preventDefault();
              setDetailTab(detailTabs[next]);
              event.currentTarget.parentElement?.querySelectorAll('button')[next]?.focus();
            }}>{tab}</button>)}
        </div>
        <div role="tabpanel" id="opname-detail-panel" aria-labelledby={`opname-detail-tab-${detailTabs.indexOf(detailTab)}`}>
          {detailTab==='Rincian Barang' && <>
            <div className="opname-code-field">Kode #<button type="button" className="adjustment-item-link" disabled={!hasPermission('item:view')} onClick={()=>navigate(`/items?view=${encodeURIComponent(detailRow.itemId)}`)}>{detailRow.code}</button></div>
            <label>Nama Barang<input readOnly value={detailRow.name}/></label>
            <div className="opname-quantity-pair">
              <label htmlFor="opname-detail-count">Hitung Fisik</label>
              <input id="opname-detail-count" inputMode="numeric" value={detailRow.count} placeholder="—" readOnly={busy||!canSave} aria-invalid={Number.isNaN(detailCount)} onChange={event=>updateCount(detailRow.itemId,event.target.value)}/>
              <div className="usage-stock-preview opname-count-summary">
                <span>Stok System: <strong>{stockBeforeText}</strong></span>
                <span>Selisih: <strong className={varianceClass}>{varianceText}</strong></span>
              </div>
            </div>
            <label>Gudang<input readOnly value={data.warehouses.find(item=>item.id===warehouse)?.name||document?.warehouseName||warehouse}/></label>
          </>}
          {detailTab==='Info Lainnya' && <>
            <label>Kategori<input readOnly value={detailRow.categoryName||'—'}/></label>
            <label>Harga Jual<input readOnly value={detailPrice == null ? '—' : `Rp ${detailPrice.toLocaleString('id-ID')}`}/></label>
            <label>Satuan<input readOnly value={detailRow.unit}/></label>
          </>}
          {detailTab==='Gambar' && <p className="adjustment-empty-image">Gambar barang belum tersedia.</p>}
        </div>
        <div className="usage-stock-preview" aria-live="polite">
          <span>Stok Sebelum<strong>{stockBeforeText}</strong></span>
          <span>Hitung Fisik<strong>{detailCount === null ? 'Belum dihitung' : Number.isNaN(detailCount) ? 'Tidak valid' : `${detailCount.toLocaleString('id-ID')} ${detailRow.unit}`}</strong></span>
          <span>Selisih<strong className={varianceClass}>{varianceText}</strong></span>
        </div>
      </div>
      <footer><button type="button" className="adjustment-primary" onClick={()=>detailDialog.current?.close()}>Tutup</button></footer>
    </dialog>}
    {categoryOpen&&<div className="adjustment-modal-overlay"><section className="adjustment-modal"><header><h2>Ambil Per Kategori</h2><button aria-label="Tutup kategori" onClick={()=>setCategoryOpen(false)}><X size={18}/></button></header><div className="opname-category"><label>Cakupan barang<select aria-label="Cakupan barang" value={scope} onChange={e=>setScope(e.target.value)}><option value="activity">Stok ≠ 0 atau ada mutasi bulan ini</option><option value="stock">Stok ≠ 0</option><option value="all">Semua barang kategori</option></select></label><p>Gudang terpilih · Mutasi {date.slice(0,7)}-01 s.d. {date}. Hitung fisik tetap kosong.</p><input aria-label="Cari kategori" placeholder="Cari kategori…" value={categorySearch} onChange={e=>setCategorySearch(e.target.value)}/><div className="opname-category-list">{categories.map(name=>{const total=catalog.filter(row=>row.categoryName===name).length;const added=catalog.filter(row=>row.categoryName===name&&rows.some(old=>old.itemId===row.itemId)).length;const count=categoryRows.filter(row=>row.categoryName===name&&!rows.some(old=>old.itemId===row.itemId)).length;return <label className="opname-category-choice" key={name}><input type="checkbox" aria-label={name} checked={selectedCategories.includes(name)} onChange={e=>setSelectedCategories(current=>e.target.checked?[...current,name]:current.filter(category=>category!==name))}/><span>{name}<small className="opname-category-detail">{total} barang total{added>0?` · ${added} sudah di tabel`:""}{total-added-count>0?` · ${total-added-count} di luar cakupan`:""}</small></span><small>{count} barang baru</small></label>;})}{!categories.length&&<p>Kategori tidak ditemukan.</p>}</div>{selectedCategories.length>0&&selectedCategoryAvailable.length>selectedCategoryRows.length&&<div className="opname-category-hint" role="status"><p>{selectedCategoryAvailable.length-selectedCategoryRows.length} barang dari kategori terpilih tidak masuk cakupan stok/mutasi. Pilih semua barang kategori untuk menyertakannya.</p><button type="button" className="adjustment-outline" onClick={()=>setScope("all")}>Pakai semua barang kategori</button></div>}{selectedCategories.length>0&&!selectedCategoryAvailable.length&&<p role="status">Semua barang dari kategori terpilih sudah ada di tabel.</p>}<footer className="opname-category-footer"><span>{selectedCategories.length} kategori dipilih · {selectedCategoryRows.length} barang baru</span><button className="adjustment-outline" disabled={!selectedCategoryRows.length} onClick={takeCategories}>Tambahkan Barang</button></footer></div></section></div>}
    {linked&&<div className="adjustment-modal-overlay"><section className="adjustment-modal"><header><h2>Penyesuaian {linked.adjustmentNumber}</h2><button aria-label="Tutup penyesuaian" onClick={()=>setLinked(null)}><X size={18}/></button></header><div className="app-table-scroll opname-linked"><p>Perubahan dilakukan melalui opname asal.</p><table><thead><tr><th>Barang</th><th>Selisih</th></tr></thead><tbody>{linked.rows.map((row,index)=><tr key={index}><td>{row.itemCode}<br/>{row.itemName}</td><td>{row.quantity>0?'+':''}{row.quantity} {row.unit}</td></tr>)}</tbody></table></div></section></div>}
  </div>;
}
