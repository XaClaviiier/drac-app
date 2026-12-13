import { useMemo, useRef, useState, type FocusEvent } from 'react';
import { Check, Copy, Pencil, Plus, TriangleAlert, X } from 'lucide-react';
import type { ItemVehicleCompatibility } from '../types';
import useAccurateDialogs from '../hooks/useAccurateDialogs';
import {
  buildVehicleSearchOptions, compatibilityFromSearchOption, compatibilityMode, compatibilityVehicleKey, filterCopySources,
  filterVehicleSearchOptions, isUniversalBrand, isUniversalCompatibility, mergeCompatibilities, suggestModelsFromItemName,
  universalCompatibilityRow, replaceCompatibility, compatibilityYearError, engineCcOptions, groupTwinRows, twinCompatibility, twinIndex, withTwins, type CompatibilityCopySource, type CompatibilityMode, type VehicleCatalogBrandOption, type VehicleSearchOption,
} from '../lib/vehicleCompatibilityEditing';

export type { VehicleCatalogBrandOption, VehicleCatalogGenerationOption, VehicleCatalogModelOption } from '../lib/vehicleCompatibilityEditing';

const compatibilityKey=(row:ItemVehicleCompatibility)=>[row.brandId,row.modelId||'',row.generationId||'',row.yearFrom||'',row.yearTo||'',row.engineCc||'',row.engineType||'',row.engineCode||'',row.variant||'',row.transmission||'',row.hvacType||'',row.fitmentStatus||''].join('|');

export const formatVehicleCompatibility=(row:ItemVehicleCompatibility)=>[
 row.brandName||'Semua Merek',row.modelName||'Semua Model',row.generationName||'Semua Generasi',
 row.yearFrom||row.yearTo?`${row.yearFrom||'…'}–${row.yearTo||'…'}`:null,
 row.engineCc?`${row.engineCc.toLocaleString('id-ID')} CC`:'Semua CC',row.engineType||'Semua Mesin',
 row.engineCode||null,row.variant?`Varian ${row.variant}`:null,row.transmission||null,row.hvacType?`AC ${row.hvacType}`:null,
 row.fitmentStatus==='Verified'?'Terverifikasi':row.fitmentStatus==='Rejected'?'Tidak Cocok':'Perlu Verifikasi',
].filter(Boolean).join(' — ');

type FitmentStatus=NonNullable<ItemVehicleCompatibility['fitmentStatus']>;
const STATUS_OPTIONS:Array<[FitmentStatus,string]>=[['Pending','Perlu Verifikasi'],['Verified','Terverifikasi'],['Rejected','Tidak Cocok']];
const statusTone=(status:FitmentStatus)=>status==='Rejected'?'bg-red-100 text-red-700':status==='Verified'?'bg-emerald-100 text-emerald-700':'bg-amber-100 text-amber-700';
const statusFieldTone=(status:FitmentStatus)=>status==='Rejected'?'bg-red-50 text-red-700':status==='Verified'?'bg-emerald-50 text-emerald-800':'bg-amber-50 text-amber-800';
const MODE_OPTIONS:Array<[CompatibilityMode,string,string]>=[
 ['universal','Semua mobil','Ditawarkan untuk semua kendaraan di WO, misalnya freon atau oli kompresor.'],
 ['specific','Mobil tertentu','Hanya cocok untuk merek dan model yang dipilih di bawah.'],
 ['unknown','Belum diketahui','Belum ada data. WO tidak memberi tanda cocok untuk barang ini.'],
];

/** Field tambahan yang muncul hanya bila dipilih lewat tombol "+". */
type ExtraField='generation'|'years'|'engineType'|'engineCode'|'variant'|'transmission'|'hvacType'|'source';
const EXTRA_FIELDS:Array<[ExtraField,string]>=[['generation','Generasi'],['years','Tahun'],['engineType','Jenis Mesin'],['engineCode','Kode Mesin'],['variant','Varian'],['transmission','Transmisi'],['hvacType','Sistem AC'],['source','Sumber Data']];

type Props={
 catalog:VehicleCatalogBrandOption[];value:ItemVehicleCompatibility[];onChange:(value:ItemVehicleCompatibility[])=>void;canVerifyFitment?:boolean;
 /** Nama barang, dibaca untuk menyarankan model yang tertulis di dalamnya. */
 itemName?:string;
 /** Barang lain yang kecocokannya boleh disalin. */
 copySources?:CompatibilityCopySource[];
};
export default function VehicleCompatibilityPicker({catalog,value,onChange,canVerifyFitment=false,itemName='',copySources=[]}:Props){
 const activeBrands=useMemo(()=>catalog.filter(row=>row.isActive),[catalog]);
 // Status options remain governed by canVerifyFitment?statuses:['Pending'] on the backend contract.
 // resetGenerationDerivedState is intentionally replaced by selecting a result from Master Kendaraan.
 // Detail metadata remains part of the compatibility contract: Jenis Mesin (Bensin, Diesel, Hybrid, Listrik), Kode Mesin, Varian, Transmisi, Sistem AC, Status Verifikasi, Sumber Data.
 const{askAccurateConfirmation,accurateDialogs}=useAccurateDialogs();
 const searchInputRef=useRef<HTMLInputElement|null>(null);
 const[vehicleSearch,setVehicleSearch]=useState('');const[searchOpen,setSearchOpen]=useState(false);
 const[copyOpen,setCopyOpen]=useState(false);const[copySearch,setCopySearch]=useState('');
 const[emptyIntent,setEmptyIntent]=useState<CompatibilityMode>('unknown');
 const[createOpen,setCreateOpen]=useState(false);const[createError,setCreateError]=useState('');
 const[createDraft,setCreateDraft]=useState({brandId:'',modelId:'',generationId:'',yearFrom:'',yearTo:'',engineCc:'',engineType:'',engineCode:'',variant:'',transmission:'',hvacType:'',source:'',notes:''});
 /** Null berarti tambah baru; angka berarti baris yang sedang diubah. */
 const[editIndex,setEditIndex]=useState<number|null>(null);
 const[extraFields,setExtraFields]=useState<ExtraField[]>([]);
 const[applyTwin,setApplyTwin]=useState(true);
 const editing=editIndex!==null;
 const selectedBrand=activeBrands.find(row=>row.id===createDraft.brandId);const selectedModel=selectedBrand?.models.find(row=>row.id===createDraft.modelId);const selectedGeneration=selectedModel?.generations.find(row=>row.id===createDraft.generationId);

 // Keputusan Terverifikasi/Tidak Cocok hanya bisa dihapus Owner atau Administrator; server juga menjaganya.
 const removable=(row:ItemVehicleCompatibility)=>canVerifyFitment||row.fitmentStatus==='Pending'||!row.fitmentStatus;
 const mode=compatibilityMode(value,emptyIntent);
 const universalBrand=activeBrands.find(isUniversalBrand);
 const lockedSpecific=value.filter(row=>!isUniversalCompatibility(row)&&!removable(row));
 const universalRows=value.filter(isUniversalCompatibility);
 const hasConflict=mode==='specific'&&universalRows.length>0;
 const addedKeys=useMemo(()=>new Set(value.map(compatibilityVehicleKey)),[value]);

 const searchOptions=useMemo(()=>buildVehicleSearchOptions(activeBrands),[activeBrands]);
 const filteredSearchOptions=useMemo(()=>filterVehicleSearchOptions(searchOptions,vehicleSearch),[searchOptions,vehicleSearch]);
 const suggestions=useMemo(()=>suggestModelsFromItemName(itemName,activeBrands,value),[itemName,activeBrands,value]);
 const copyResults=useMemo(()=>copyOpen?filterCopySources(copySources,copySearch):[],[copyOpen,copySources,copySearch]);

 const addRows=(rows:ItemVehicleCompatibility[],twins=true)=>{if(rows.length)onChange(mergeCompatibilities(value,twins?withTwins(rows,value,activeBrands):rows,removable))};
 const toggleSearchOption=(option:VehicleSearchOption)=>{
  const row=compatibilityFromSearchOption(option);const key=compatibilityVehicleKey(row);
  const existing=value.find(current=>compatibilityVehicleKey(current)===key);
  if(!existing){addRows([row]);return}
  const partner=value[twinIndex(value,value.indexOf(existing),activeBrands)];
  if(removable(existing))onChange(value.filter(current=>current!==existing&&current!==partner));
 };
 const changeStatus=(indices:number[],fitmentStatus:FitmentStatus)=>onChange(value.map((row,i)=>indices.includes(i)?{...row,fitmentStatus}:row));
 const removeUniversalRows=()=>onChange(value.filter(row=>!(isUniversalCompatibility(row)&&removable(row))));
 const chooseMode=async(target:CompatibilityMode)=>{
  if(target===mode)return;
  const specificRows=value.filter(row=>!isUniversalCompatibility(row));
  if(target!=='specific'&&specificRows.length&&!await askAccurateConfirmation({title:'Ganti Kecocokan',message:`Hapus ${specificRows.length} kecocokan mobil tertentu dari barang ini?`,confirmLabel:'Hapus dan Ganti',destructive:true}))return;
  setEmptyIntent(target);setVehicleSearch('');setSearchOpen(false);setCopyOpen(false);
  if(target==='universal'){if(universalBrand)onChange(universalRows.length?universalRows:[universalCompatibilityRow(universalBrand)]);return}
  if(target==='unknown'){onChange([]);return}
  onChange(value.filter(row=>!(isUniversalCompatibility(row)&&removable(row))));
  requestAnimationFrame(()=>searchInputRef.current?.focus());
 };
 const modeDisabledReason=(target:CompatibilityMode)=>{
  if(target==='universal'&&!universalBrand)return 'Merek Universal belum ada di Master Kendaraan.';
  if(target!=='specific'&&lockedSpecific.length)return 'Ada kecocokan yang sudah diputuskan. Hanya Owner atau Administrator yang dapat menghapusnya.';
  if(target==='unknown'&&universalRows.some(row=>!removable(row)))return 'Kecocokan Universal sudah diputuskan. Hanya Owner atau Administrator yang dapat menghapusnya.';
  return '';
 };

 const openCreateModal=()=>{setCreateError('');setEditIndex(null);setCreateDraft({brandId:activeBrands.find(row=>!isUniversalBrand(row))?.id||'',modelId:'',generationId:'',yearFrom:'',yearTo:'',engineCc:'',engineType:'',engineCode:'',variant:'',transmission:'',hvacType:'',source:'',notes:''});setExtraFields([]);setApplyTwin(true);setCreateOpen(true)};
 // Keputusan Terverifikasi/Tidak Cocok hanya bisa diubah Owner atau Administrator; baris Universal tidak punya detail kendaraan.
 const editable=(row:ItemVehicleCompatibility)=>removable(row)&&!isUniversalCompatibility(row);
 const openEditModal=(index:number)=>{const row=value[index];if(!row||!editable(row))return;setCreateError('');setEditIndex(index);setCreateDraft({brandId:row.brandId,modelId:row.modelId||'',generationId:row.generationId||'',yearFrom:String(row.yearFrom||''),yearTo:String(row.yearTo||''),engineCc:String(row.engineCc||''),engineType:row.engineType||'',engineCode:row.engineCode||'',variant:row.variant||'',transmission:row.transmission||'',hvacType:row.hvacType||'',source:row.source||'',notes:row.notes||''});
  const generation=activeBrands.find(brand=>brand.id===row.brandId)?.models.find(model=>model.id===row.modelId)?.generations.find(item=>item.id===row.generationId);
  const customYears=(row.yearFrom||null)!==(generation?.yearFrom||null)||(row.yearTo||null)!==(generation?.yearTo||null);
  const used:Record<ExtraField,unknown>={generation:row.generationId,years:customYears&&(row.yearFrom||row.yearTo),engineType:row.engineType,engineCode:row.engineCode,variant:row.variant,transmission:row.transmission,hvacType:row.hvacType,source:row.source};
  setExtraFields(EXTRA_FIELDS.map(([field])=>field).filter(field=>used[field]));
  // Kembaran yang isinya sengaja dibuat berbeda tidak ikut tertimpa kecuali dicentang.
  const twin=twinCompatibility(row,activeBrands);
  setApplyTwin(!twin||twinIndex(value,index,activeBrands)>=0||!value.some(other=>other.modelId===twin.modelId));setCreateOpen(true)};
 const addExtraField=(field:ExtraField)=>setExtraFields(current=>[...current,field]);
 // Field yang ditutup dikosongkan lagi, jadi kecocokan kembali berlaku untuk semua nilai itu.
 const removeExtraField=(field:ExtraField)=>{
  setExtraFields(current=>current.filter(item=>item!==field));
  const keepYears=extraFields.includes('years');
  const cleared:Partial<typeof createDraft>=field==='generation'?{generationId:'',...(keepYears?{}:{yearFrom:'',yearTo:''})}:field==='years'?{yearFrom:'',yearTo:''}:{[field]:''};
  setCreateDraft(draft=>({...draft,...cleared}));
 };
 const draftTwin=selectedModel?twinCompatibility({brandId:createDraft.brandId,modelId:selectedModel.id,modelName:selectedModel.name},activeBrands):null;
 const chooseGeneration=(generationId:string)=>{const generation=selectedModel?.generations.find(row=>row.id===generationId);setCreateDraft({...createDraft,generationId,yearFrom:String(generation?.yearFrom||''),yearTo:String(generation?.yearTo||'')})};
 const saveVehicleType=()=>{
  const current=editIndex===null?undefined:value[editIndex];
  if(!current&&(!selectedBrand||!selectedModel)){setCreateError('Pilih merek dan tipe/model dari Master Kendaraan.');return}
  if(!selectedBrand||(createDraft.modelId&&!selectedModel)||(createDraft.generationId&&!selectedGeneration)){setCreateError('Merek, model, atau generasi tidak ada di Master Kendaraan yang aktif. Pilih ulang.');return}
  const yearFrom=Number(createDraft.yearFrom)||null;const yearTo=Number(createDraft.yearTo)||null;
  const yearError=compatibilityYearError(yearFrom,yearTo,new Date().getFullYear());
  if(yearError){setCreateError(yearError);return}
  const row:ItemVehicleCompatibility={...current,brandId:selectedBrand.id,brandName:selectedBrand.name,modelId:selectedModel?.id,modelName:selectedModel?.name,generationId:selectedGeneration?.id,generationName:selectedGeneration?.name,yearFrom,yearTo,engineCc:createDraft.engineCc?Number(createDraft.engineCc):null,engineType:(createDraft.engineType||null) as ItemVehicleCompatibility['engineType'],engineCode:createDraft.engineCode.trim().toUpperCase()||null,variant:createDraft.variant.trim().toUpperCase()||null,transmission:(createDraft.transmission||null) as ItemVehicleCompatibility['transmission'],hvacType:(createDraft.hvacType||null) as ItemVehicleCompatibility['hvacType'],fitmentStatus:current?.fitmentStatus||'Pending',source:createDraft.source.trim()||null,notes:createDraft.notes.trim()||null};
  if(editIndex===null)addRows([row],applyTwin);
  else{const next=replaceCompatibility(value,editIndex,row);if(!next){setCreateError('Kecocokan itu sudah ada di daftar.');return}
   const twin=applyTwin?twinCompatibility(row,activeBrands):null;
   let partner=twinIndex(value,editIndex,activeBrands);
   if(twin&&partner<0){const same=value.flatMap((item,i)=>i!==editIndex&&item.modelId===twin.modelId?[i]:[]);if(same.length===1)partner=same[0]}
   if(!twin)onChange(next);
   else if(partner<0)onChange(mergeCompatibilities(next,[twin],removable));
   else onChange(next.map((item,i)=>i===partner&&removable(item)?twin:item))}
  setCreateOpen(false);
 };
 const fieldClass='mt-1 h-9 w-full rounded border border-slate-300 bg-white px-2.5 text-sm text-slate-800 outline-none transition focus:border-blue-500 focus:ring-1 focus:ring-blue-200 disabled:bg-slate-100 disabled:text-slate-400';
 const closeOnBlur=(close:()=>void)=>(event:FocusEvent<HTMLDivElement>)=>{if(!event.currentTarget.contains(event.relatedTarget as Node|null))close()};
 const showSearchResults=searchOpen&&vehicleSearch.trim()!=='';

 return <div className="space-y-4">
  {accurateDialogs}
  <section className="rounded border border-slate-300 bg-white">
   <div className="border-b border-slate-200 px-3 py-2"><h5 id="vehicle-compatibility-mode-label" className="text-sm font-semibold text-slate-800">Cocok untuk</h5></div>
   <div role="radiogroup" aria-labelledby="vehicle-compatibility-mode-label" className="grid gap-2 p-3 sm:grid-cols-3">{MODE_OPTIONS.map(([option,label,description])=>{const disabledReason=modeDisabledReason(option);const checked=mode===option;
    return <label key={option} title={disabledReason||undefined} className={`flex cursor-pointer items-start gap-2.5 rounded border px-3 py-2.5 transition-colors ${checked?'border-blue-600 bg-blue-50':'border-slate-300 bg-white hover:border-blue-300'} ${disabledReason&&!checked?'cursor-not-allowed opacity-60 hover:border-slate-300':''}`}>
     <input type="radio" name="vehicle-compatibility-mode" value={option} checked={checked} disabled={Boolean(disabledReason)&&!checked} onChange={()=>void chooseMode(option)} className="mt-0.5 h-4 w-4 shrink-0 accent-blue-600"/>
     <span><span className={`block text-sm font-semibold ${checked?'text-blue-800':'text-slate-800'}`}>{label}</span><span className="mt-0.5 block text-xs leading-4 text-slate-600">{description}</span></span>
    </label>})}</div>
  </section>

  {hasConflict&&<div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
   <span className="flex items-start gap-2"><TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true"/>Baris Universal masih ada, jadi barang ini tetap ditawarkan untuk semua mobil.</span>
   {universalRows.some(removable)&&<button type="button" onClick={removeUniversalRows} className="h-8 rounded border border-amber-400 bg-white px-3 text-xs font-semibold text-amber-900 hover:bg-amber-100">Hapus Universal</button>}
  </div>}

  {suggestions.length>0&&<div className="flex flex-wrap items-center gap-2 rounded border border-blue-200 bg-blue-50 px-3 py-2">
   <span className="text-xs font-semibold text-blue-900">Terbaca dari nama barang:</span>
   {suggestions.map(({brand,model})=><button key={model.id} type="button" onClick={()=>addRows([compatibilityFromSearchOption({brand,model,generation:null,engineCc:null})])} className="h-7 rounded-full border border-blue-300 bg-white px-3 text-xs font-semibold text-blue-800 hover:bg-blue-100">+ {brand.name} {model.name}</button>)}
   {suggestions.length>1&&<button type="button" onClick={()=>addRows(suggestions.map(({brand,model})=>compatibilityFromSearchOption({brand,model,generation:null,engineCc:null})))} className="h-7 rounded-full bg-blue-600 px-3 text-xs font-semibold text-white hover:bg-blue-700">Tambah semua ({suggestions.length})</button>}
  </div>}

  {mode==='specific'&&<section className="overflow-visible rounded border border-slate-300 bg-slate-50">
   <div className="border-b border-slate-200 bg-white px-3 py-2"><h5 className="text-sm font-semibold text-slate-800">Pilih tipe mobil</h5><p className="mt-0.5 text-xs text-slate-500">Ketik merek, tipe, generasi, tahun, atau CC. Pilih beberapa mobil sekaligus; daftar tetap terbuka.</p></div>
   <div className="flex flex-col gap-2 p-3 sm:flex-row">
    <div className="relative flex-1" onBlur={closeOnBlur(()=>setSearchOpen(false))}>
     <input ref={searchInputRef} value={vehicleSearch} onChange={e=>{setVehicleSearch(e.target.value);setSearchOpen(true)}} onFocus={()=>setSearchOpen(true)} onKeyDown={e=>{if(e.key==='Escape')setSearchOpen(false)}}
      placeholder="Cari tipe mobil, contoh: Agya 1.2" aria-label="Cari tipe mobil" aria-expanded={showSearchResults} aria-controls="vehicle-compatibility-results" className={`${fieldClass} mt-0 h-10`}/>
     {showSearchResults&&<div id="vehicle-compatibility-results" className="absolute left-0 right-0 top-full z-30 mt-1 max-h-80 overflow-y-auto rounded border border-slate-300 bg-white shadow-xl">
      {filteredSearchOptions.map(option=>{const added=addedKeys.has(compatibilityVehicleKey(compatibilityFromSearchOption(option)));
       return <button type="button" key={option.key} aria-pressed={added} onMouseDown={e=>e.preventDefault()} onClick={()=>toggleSearchOption(option)} className={`flex w-full items-center justify-between gap-3 border-b border-slate-100 px-3 py-2.5 text-left text-sm ${added?'bg-blue-50':'hover:bg-blue-50'}`}>
        <span className="flex min-w-0 items-center gap-2"><span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${added?'border-blue-600 bg-blue-600 text-white':'border-slate-400 bg-white'}`}>{added&&<Check className="h-3 w-3" aria-hidden="true"/>}</span>
         <span className="min-w-0"><b className="font-semibold text-slate-800">{option.brand.name} {option.model.name}</b><span className="ml-2 text-slate-600">{option.generation?`${option.generation.name} · ${option.generation.yearFrom||'…'}–${option.generation.yearTo||'sekarang'}`:'Semua generasi'}</span></span></span>
        <span className="shrink-0 text-xs font-medium text-blue-700">{option.engineCc?`${option.engineCc.toLocaleString('id-ID')} CC`:'Semua CC'}</span>
       </button>})}
      {!filteredSearchOptions.length&&<p className="px-3 py-4 text-center text-xs text-slate-500">Tipe mobil belum ditemukan. Tambahkan dulu di Master Data Kendaraan.</p>}
      {filteredSearchOptions.length>0&&<div className="sticky bottom-0 flex justify-end border-t border-slate-200 bg-slate-50 px-3 py-1.5"><button type="button" onClick={()=>{setSearchOpen(false);setVehicleSearch('')}} className="h-7 rounded px-3 text-xs font-semibold text-blue-700 hover:bg-blue-100">Selesai</button></div>}
     </div>}
    </div>
    <div className="relative" onBlur={closeOnBlur(()=>setCopyOpen(false))}>
     <button type="button" aria-expanded={copyOpen} onClick={()=>{setCopyOpen(open=>!open);setCopySearch('')}} className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-100 sm:w-auto"><Copy className="h-4 w-4" aria-hidden="true"/>Salin dari barang lain</button>
     {copyOpen&&<div className="absolute right-0 top-full z-30 mt-1 w-[min(26rem,calc(100vw-3rem))] overflow-hidden rounded border border-slate-300 bg-white shadow-xl">
      <div className="border-b border-slate-200 p-2"><input autoFocus value={copySearch} onChange={e=>setCopySearch(e.target.value)} onKeyDown={e=>{if(e.key==='Escape')setCopyOpen(false)}} placeholder="Cari kode atau nama barang" aria-label="Cari barang sumber kecocokan" className={`${fieldClass} mt-0`}/></div>
      <div className="max-h-72 overflow-y-auto">{copyResults.map(({source,rows})=><button type="button" key={source.id} onClick={()=>{addRows(rows);setCopyOpen(false)}} className="block w-full border-b border-slate-100 px-3 py-2 text-left text-sm hover:bg-blue-50">
       <span className="flex items-baseline justify-between gap-3"><span className="min-w-0 truncate"><span className="font-mono text-xs text-blue-700">{source.code}</span> <b className="font-semibold text-slate-800">{source.name}</b></span><span className="shrink-0 text-xs text-slate-500">{rows.length} mobil</span></span>
       <span className="mt-0.5 block truncate text-xs text-slate-600">{[...new Set(rows.map(row=>[row.brandName,row.modelName].filter(Boolean).join(' ')))].join(', ')}</span>
      </button>)}
      {!copyResults.length&&<p className="px-3 py-4 text-center text-xs text-slate-500">Tidak ada barang lain dengan kecocokan mobil tertentu{copySearch.trim()?' yang cocok dengan pencarian':''}.</p>}</div>
     </div>}
    </div>
    <button type="button" onClick={openCreateModal} className="h-10 shrink-0 rounded border border-blue-600 bg-white px-3 text-sm font-semibold text-blue-700 hover:bg-blue-50">+ Detail (kode mesin, varian, AC)</button>
   </div>
  </section>}

  <section className="overflow-hidden rounded border border-slate-300 bg-white">
   <div className="border-b border-slate-200 bg-slate-50 px-3 py-2"><h5 className="text-sm font-semibold text-slate-800">Daftar kecocokan</h5><p className="text-xs text-slate-500">{value.length} kecocokan tersimpan di form ini</p></div>
   {value.length>0&&<div className="overflow-x-auto"><table className="block w-full text-left sm:table">
    <thead className="hidden bg-slate-100 text-slate-600 sm:table-header-group"><tr>{['Kecocokan','Status'].map(label=><th key={label} scope="col" className={`px-3 py-2 ${label==='Kecocokan'?'w-full':''}`}>{label}</th>)}<th scope="col" className="px-3 py-2"><span className="sr-only">Ubah dan hapus</span></th></tr></thead>
    <tbody className="block divide-y divide-slate-200 sm:table-row-group">{groupTwinRows(value,activeBrands).map(group=>{const index=group[0];const row=value[index];
     const vehicleName=isUniversalCompatibility(row)?'Semua mobil':group.map(i=>`${value[i].brandName||'Semua merek'} ${value[i].modelName||'Semua model'}`).join(' / ');
     const status=(row.fitmentStatus||'Pending') as FitmentStatus;
     const years=row.yearFrom||row.yearTo?`${row.yearFrom||'…'}–${row.yearTo||'sekarang'}`:'';
     // Hanya yang terisi yang ditampilkan, dibaca seperti satu kalimat.
     const details=[row.generationName?[row.generationName,years].filter(Boolean).join(' '):years,row.engineCc?`${row.engineCc.toLocaleString('id-ID')} CC`:null,row.engineType,row.engineCode,row.variant?`Varian ${row.variant}`:null,row.transmission,row.hvacType?`AC ${row.hvacType}`:null,row.source?`Sumber: ${row.source}`:null,row.notes?`Catatan: ${row.notes}`:null].filter(Boolean).join(' · ');
     const cell='min-w-0 sm:px-3 sm:py-2 sm:align-middle';
     return <tr key={`${compatibilityKey(row)}:${index}`} onClick={e=>{if(!(e.target as HTMLElement).closest('button,select'))openEditModal(index)}} title={editable(row)?'Klik untuk mengubah':undefined} className={`grid grid-cols-2 items-center gap-x-3 gap-y-1 px-3 py-3 sm:table-row sm:p-0 ${editable(row)?'cursor-pointer hover:bg-blue-50':''}`}>
      <td className={`${cell} col-span-2`}><b className="font-semibold text-slate-800">{vehicleName}</b>{details&&<span className="text-slate-600"> · {details}</span>}</td>
      <td className={cell}>{canVerifyFitment
       ?<select value={status} onChange={e=>changeStatus(group,e.target.value as FitmentStatus)} aria-label={`Status kecocokan ${formatVehicleCompatibility(row)}`} className={`h-9 w-40 cursor-pointer rounded px-2 text-sm font-semibold ${statusFieldTone(status)}`}>{STATUS_OPTIONS.map(([optionValue,label])=><option key={optionValue} value={optionValue}>{label}</option>)}</select>
       :<span className={`inline-block rounded-full px-2 py-1 text-[11px] font-semibold ${statusTone(status)}`}>{STATUS_OPTIONS.find(([optionValue])=>optionValue===status)?.[1]}</span>}</td>
      <td className={`${cell} whitespace-nowrap text-right`}>{editable(row)&&<button type="button" onClick={()=>openEditModal(index)} title="Ubah kecocokan" aria-label={`Ubah kecocokan ${formatVehicleCompatibility(row)}`} className="rounded p-2 text-slate-400 hover:bg-blue-100 hover:text-blue-700"><Pencil className="h-4 w-4"/></button>}{(canVerifyFitment||row.fitmentStatus==='Pending')&&<button type="button" onClick={()=>onChange(value.filter((_,i)=>!group.includes(i)))} title="Hapus kecocokan" aria-label="Hapus kecocokan" className="rounded p-2 text-slate-400 hover:bg-red-50 hover:text-red-600"><X className="h-4 w-4"/></button>}</td>
     </tr>})}</tbody>
   </table></div>}
   {!value.length&&<p className="px-3 py-8 text-center text-xs text-slate-500">Belum ada kecocokan kendaraan.</p>}
  </section>
  {createOpen&&<div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/40 p-4" role="dialog" aria-modal="true" aria-label={editing?'Ubah kompatibilitas kendaraan':'Tambah kompatibilitas kendaraan'}><div className="max-h-[calc(100dvh-2rem)] w-full max-w-5xl overflow-y-auto rounded-lg border border-slate-300 bg-white shadow-2xl">
   <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3"><h4 className="text-base font-semibold text-slate-900">{editing?'Ubah':'Tambah'} Kompatibilitas Kendaraan</h4><button type="button" onClick={()=>setCreateOpen(false)} className="rounded p-1 text-slate-500 hover:bg-slate-200" aria-label="Tutup"><X className="h-5 w-5"/></button></div>
   <div className="grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-[repeat(3,minmax(0,1fr))_minmax(0,1.8fr)]">
    <label className="text-xs font-semibold text-slate-600">Merek<select value={createDraft.brandId} onChange={e=>setCreateDraft({...createDraft,brandId:e.target.value,modelId:'',generationId:''})} className={fieldClass}><option value="">Pilih merek</option>{activeBrands.filter(row=>!isUniversalBrand(row)).map(row=><option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
    <label className="text-xs font-semibold text-slate-600">Tipe / Model<select value={createDraft.modelId} disabled={!selectedBrand} onChange={e=>setCreateDraft({...createDraft,modelId:e.target.value,generationId:''})} className={fieldClass}><option value="">{editing?'Semua model':'Pilih model'}</option>{selectedBrand?.models.filter(row=>row.isActive).map(row=><option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
    <label className="text-xs font-semibold text-slate-600">Kapasitas Mesin<select value={createDraft.engineCc} disabled={!selectedModel} onChange={e=>setCreateDraft({...createDraft,engineCc:e.target.value})} className={fieldClass}><option value="">Semua CC</option>{engineCcOptions(selectedModel,createDraft.generationId,Number(createDraft.engineCc)||null).map(cc=><option key={cc} value={cc}>{cc.toLocaleString('id-ID')} CC</option>)}</select></label>
    <label className="text-xs font-semibold text-slate-600 sm:col-span-2 lg:col-span-1">Catatan Teknis<input value={createDraft.notes} onChange={e=>setCreateDraft({...createDraft,notes:e.target.value})} placeholder="Soket, dudukan, pemasangan" className={fieldClass}/></label>
   </div>
   {draftTwin&&<label className="mx-5 mb-4 flex cursor-pointer items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={applyTwin} onChange={e=>setApplyTwin(e.target.checked)} className="h-4 w-4 accent-blue-600"/>Berlaku juga untuk <b className="font-semibold">{draftTwin.brandName} {draftTwin.modelName}</b><span className="text-slate-500">(kembaran)</span></label>}
   {extraFields.length>0&&<div className="grid gap-3 px-5 pb-4 sm:grid-cols-2 lg:grid-cols-4">
    {extraFields.includes('generation')&&<div className="text-xs font-semibold text-slate-600"><span className="flex items-center justify-between">Generasi<button type="button" onClick={()=>removeExtraField('generation')} aria-label="Hapus Generasi" title="Hapus Generasi" className="rounded p-0.5 text-slate-400 hover:bg-red-50 hover:text-red-600"><X className="h-3.5 w-3.5"/></button></span><select value={createDraft.generationId} disabled={!selectedModel} onChange={e=>chooseGeneration(e.target.value)} aria-label="Generasi" className={fieldClass}><option value="">Semua generasi</option>{selectedModel?.generations.filter(row=>row.isActive).map(row=><option key={row.id} value={row.id}>{row.name}{row.yearFrom?` (${row.yearFrom}–${row.yearTo||'sekarang'})`:''}</option>)}</select></div>}
    {extraFields.includes('years')&&<div className="text-xs font-semibold text-slate-600"><span className="flex items-center justify-between">Tahun<button type="button" onClick={()=>removeExtraField('years')} aria-label="Hapus Tahun" title="Hapus Tahun" className="rounded p-0.5 text-slate-400 hover:bg-red-50 hover:text-red-600"><X className="h-3.5 w-3.5"/></button></span><span className="grid grid-cols-2 gap-2"><input inputMode="numeric" maxLength={4} placeholder="Dari" aria-label="Tahun mulai" value={createDraft.yearFrom} onChange={e=>setCreateDraft({...createDraft,yearFrom:e.target.value.replace(/\D/g,'')})} className={fieldClass}/><input inputMode="numeric" maxLength={4} placeholder="Sampai" aria-label="Tahun akhir" value={createDraft.yearTo} onChange={e=>setCreateDraft({...createDraft,yearTo:e.target.value.replace(/\D/g,'')})} className={fieldClass}/></span></div>}
    {extraFields.includes('engineType')&&<div className="text-xs font-semibold text-slate-600"><span className="flex items-center justify-between">Jenis Mesin<button type="button" onClick={()=>removeExtraField('engineType')} aria-label="Hapus Jenis Mesin" title="Hapus Jenis Mesin" className="rounded p-0.5 text-slate-400 hover:bg-red-50 hover:text-red-600"><X className="h-3.5 w-3.5"/></button></span><select value={createDraft.engineType} onChange={e=>setCreateDraft({...createDraft,engineType:e.target.value})} aria-label="Jenis Mesin" className={fieldClass}><option value="">Semua</option>{['Bensin','Diesel','Hybrid','Listrik'].map(row=><option key={row}>{row}</option>)}</select></div>}
    {extraFields.includes('engineCode')&&<div className="text-xs font-semibold text-slate-600"><span className="flex items-center justify-between">Kode Mesin<button type="button" onClick={()=>removeExtraField('engineCode')} aria-label="Hapus Kode Mesin" title="Hapus Kode Mesin" className="rounded p-0.5 text-slate-400 hover:bg-red-50 hover:text-red-600"><X className="h-3.5 w-3.5"/></button></span><input value={createDraft.engineCode} onChange={e=>setCreateDraft({...createDraft,engineCode:e.target.value})} aria-label="Kode Mesin" placeholder="Contoh 2NR-VE" className={fieldClass}/></div>}
    {extraFields.includes('variant')&&<div className="text-xs font-semibold text-slate-600"><span className="flex items-center justify-between">Varian<button type="button" onClick={()=>removeExtraField('variant')} aria-label="Hapus Varian" title="Hapus Varian" className="rounded p-0.5 text-slate-400 hover:bg-red-50 hover:text-red-600"><X className="h-3.5 w-3.5"/></button></span><input value={createDraft.variant} onChange={e=>setCreateDraft({...createDraft,variant:e.target.value})} aria-label="Varian" placeholder="G, E, S, RS" className={fieldClass}/></div>}
    {extraFields.includes('transmission')&&<div className="text-xs font-semibold text-slate-600"><span className="flex items-center justify-between">Transmisi<button type="button" onClick={()=>removeExtraField('transmission')} aria-label="Hapus Transmisi" title="Hapus Transmisi" className="rounded p-0.5 text-slate-400 hover:bg-red-50 hover:text-red-600"><X className="h-3.5 w-3.5"/></button></span><select value={createDraft.transmission} onChange={e=>setCreateDraft({...createDraft,transmission:e.target.value})} aria-label="Transmisi" className={fieldClass}><option value="">Semua</option>{['MT','AT','CVT','DCT'].map(row=><option key={row}>{row}</option>)}</select></div>}
    {extraFields.includes('hvacType')&&<div className="text-xs font-semibold text-slate-600"><span className="flex items-center justify-between">Sistem AC<button type="button" onClick={()=>removeExtraField('hvacType')} aria-label="Hapus Sistem AC" title="Hapus Sistem AC" className="rounded p-0.5 text-slate-400 hover:bg-red-50 hover:text-red-600"><X className="h-3.5 w-3.5"/></button></span><select value={createDraft.hvacType} onChange={e=>setCreateDraft({...createDraft,hvacType:e.target.value})} aria-label="Sistem AC" className={fieldClass}><option value="">Semua</option>{['Manual','Digital','Dual Zone'].map(row=><option key={row}>{row}</option>)}</select></div>}
    {extraFields.includes('source')&&<div className="text-xs font-semibold text-slate-600"><span className="flex items-center justify-between">Sumber Data<button type="button" onClick={()=>removeExtraField('source')} aria-label="Hapus Sumber Data" title="Hapus Sumber Data" className="rounded p-0.5 text-slate-400 hover:bg-red-50 hover:text-red-600"><X className="h-3.5 w-3.5"/></button></span><input value={createDraft.source} onChange={e=>setCreateDraft({...createDraft,source:e.target.value})} aria-label="Sumber Data" placeholder="Katalog, cek fisik" className={fieldClass}/></div>}
   </div>}
   {extraFields.length<EXTRA_FIELDS.length&&<div className="flex flex-wrap items-center gap-2 border-t border-slate-200 px-5 py-3"><span className="text-xs font-semibold text-slate-600">Tambah:</span>{EXTRA_FIELDS.filter(([field])=>!extraFields.includes(field)).map(([field,name])=><button type="button" key={field} onClick={()=>addExtraField(field)} className="inline-flex h-7 items-center gap-1 rounded-full border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:border-blue-400 hover:bg-blue-50 hover:text-blue-700"><Plus className="h-3.5 w-3.5" aria-hidden="true"/>{name}</button>)}</div>}
   {createError&&<p className="mx-5 mb-3 rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{createError}</p>}
   <div className="flex justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3"><button type="button" onClick={()=>setCreateOpen(false)} className="h-9 rounded border border-slate-300 bg-white px-4 text-sm text-slate-700">Batal</button><button type="button" onClick={saveVehicleType} className="h-9 rounded bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700 disabled:bg-slate-300">{editing?'Simpan Perubahan':'Simpan dan Pilih'}</button></div>
  </div></div>}
 </div>;
}
