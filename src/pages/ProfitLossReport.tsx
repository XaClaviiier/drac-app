import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, RefreshCw } from 'lucide-react';
import { api } from '../lib/apiClient';
import IndonesianDateInput from '../components/IndonesianDateInput';

type Section='revenue'|'cogs'|'expense'|'other_income'|'other_expense';
type Row={accountId:string;code:string;name:string;section:Section;amounts:Record<string,number>};
type Report={from:string;to:string;branches:{id:string;name:string}[];rows:Row[]};
type Line={key:string;kind:'account'|'subtotal'|'result';label:string;code?:string;values:number[]};

const SECTIONS:{id:Section;title:string;total:string;sign:1|-1}[]=[
  {id:'revenue',title:'Pendapatan',total:'Total Pendapatan',sign:1},
  {id:'cogs',title:'Beban Pokok Penjualan',total:'Total Beban Pokok Penjualan',sign:-1},
  {id:'expense',title:'Beban Operasional',total:'Total Beban Operasional',sign:-1},
  {id:'other_income',title:'Pendapatan Lainnya',total:'Total Pendapatan Lainnya',sign:1},
  {id:'other_expense',title:'Beban Lainnya',total:'Total Beban Lainnya',sign:-1},
];
const rupiah=(v:number)=>{const n=Math.round(v||0);return n<0?`(${Math.abs(n).toLocaleString('id-ID')})`:n.toLocaleString('id-ID');};
const localDate=(d=new Date())=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const csv=(v:unknown)=>`"${String(v??'').replace(/"/g,'""')}"`;

export default function ProfitLossReport(){
  const now=new Date();
  const [report,setReport]=useState<Report|null>(null),[loading,setLoading]=useState(false),[error,setError]=useState('');
  const [from,setFrom]=useState(localDate(new Date(now.getFullYear(),now.getMonth(),1))),[to,setTo]=useState(localDate(now));
  const requestId=useRef(0);
  const load=useCallback(async()=>{
    const request=++requestId.current;setLoading(true);setError('');setReport(null);
    if(!from||!to||from>to){setError('Pilih rentang tanggal yang valid.');setLoading(false);return;}
    const result=await api.get<Report>(`profit-loss-report?${new URLSearchParams({from,to})}`);
    if(request!==requestId.current)return;
    if(result.success&&result.data)setReport(result.data);else setError(result.message||'Laporan gagal dimuat.');
    setLoading(false);
  },[from,to]);
  useEffect(()=>{void load();return()=>{requestId.current++}},[load]);

  // Kolom: satu per cabang, lalu konsolidasi di ujung kanan.
  const columns=useMemo(()=>[...(report?.branches||[]).map(b=>b.name),'Konsolidasi'],[report]);
  const lines=useMemo<Line[]>(()=>{
    if(!report)return[];
    const ids=report.branches.map(b=>b.id);
    const withTotal=(values:number[])=>[...values,values.reduce((s,v)=>s+v,0)];
    const out:Line[]=[];
    const totals:Record<string,number[]>={};
    for(const section of SECTIONS){
      const rows=report.rows.filter(r=>r.section===section.id);
      const sum=ids.map(()=>0);
      for(const r of rows){
        const values=ids.map(id=>r.amounts[id]||0);values.forEach((v,i)=>{sum[i]+=v});
        out.push({key:r.accountId,kind:'account',code:r.code,label:r.name,values:withTotal(values)});
      }
      totals[section.id]=sum;
      if(rows.length)out.splice(out.length-rows.length,0,{key:`h-${section.id}`,kind:'subtotal',label:section.title,values:[]});
      out.push({key:`t-${section.id}`,kind:'subtotal',label:section.total,values:withTotal(sum)});
      if(section.id==='cogs')out.push({key:'r-gross',kind:'result',label:'Laba Kotor',values:withTotal(ids.map((_,i)=>totals.revenue[i]-totals.cogs[i]))});
      if(section.id==='expense')out.push({key:'r-operating',kind:'result',label:'Laba Usaha',values:withTotal(ids.map((_,i)=>totals.revenue[i]-totals.cogs[i]-totals.expense[i]))});
    }
    out.push({key:'r-net',kind:'result',label:'Laba (Rugi) Bersih',values:withTotal(ids.map((_,i)=>totals.revenue[i]-totals.cogs[i]-totals.expense[i]+totals.other_income[i]-totals.other_expense[i]))});
    return out;
  },[report]);

  const exportCsv=()=>{
    const head=['Kode','Keterangan',...columns];
    const body=lines.filter(l=>l.values.length).map(l=>[l.code||'',l.label,...l.values.map(v=>Math.round(v))]);
    const blob=new Blob(['﻿'+[head,...body].map(r=>r.map(csv).join(',')).join('\n')],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');
    a.href=url;a.download=`laba_rugi_${from}_${to}.csv`;a.click();URL.revokeObjectURL(url);
  };
  const hasData=!!report?.rows.length;
  return <div className="app-fill-stack space-y-3 pb-4">
    <div className="flex flex-wrap items-center justify-end gap-2">
      <div className="w-36 shrink-0"><IndonesianDateInput ariaLabel="Tanggal awal laporan" value={from} onChange={setFrom} className="h-9 text-sm"/></div>
      <div className="w-36 shrink-0"><IndonesianDateInput ariaLabel="Tanggal akhir laporan" value={to} onChange={setTo} className="h-9 text-sm"/></div>
      <button aria-label="Muat ulang laporan" onClick={()=>void load()} disabled={loading} className="h-9 rounded-lg border px-3 text-blue-700"><RefreshCw className={`h-4 w-4 ${loading?'animate-spin':''}`}/></button>
      <button onClick={exportCsv} disabled={loading||!hasData} className="inline-flex h-9 items-center gap-2 rounded-lg border border-green-300 px-3 text-sm font-semibold text-green-700 disabled:opacity-40"><Download className="h-4 w-4"/>Export CSV</button>
    </div>
    {error&&<p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
    <p className="text-xs text-gray-500">Angka dalam rupiah; tanda kurung berarti rugi atau nilai negatif. Pendapatan dan beban dibagi menurut cabang pada jurnal. Jurnal tanpa cabang tampil di kolom tersendiri.</p>
    <div className="app-fill-stack overflow-hidden rounded-xl border bg-white">
      <div className="app-table-scroll app-table-scroll--fill max-h-[calc(100vh-300px)] overflow-auto">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="sticky top-0 z-10 bg-blue-900 text-xs text-white"><tr>
            <th className="px-3 py-2.5 text-left font-semibold">Keterangan</th>
            {columns.map(c=><th key={c} className="px-3 py-2.5 text-right font-semibold">{c}</th>)}
          </tr></thead>
          <tbody>{lines.map(l=>{
            const heading=l.kind==='subtotal'&&!l.values.length;
            return <tr key={l.key} className={heading?'bg-blue-50':l.kind==='result'?'border-t bg-gray-50 font-bold':l.kind==='subtotal'?'border-t font-semibold':'hover:bg-blue-50/40'}>
              <td className={`px-3 py-1.5 ${l.kind==='account'?'pl-6':''} ${heading?'font-semibold text-blue-900':''}`}>{l.code&&<span className="mr-2 text-xs tabular-nums text-gray-400">{l.code}</span>}{l.label}</td>
              {heading?<td colSpan={columns.length}/>:l.values.map((v,i)=><td key={i} className={`px-3 py-1.5 text-right tabular-nums ${v<0?'text-red-600':''} ${i===l.values.length-1?(l.kind==='account'?'border-l font-semibold':'border-l'):''}`}>{rupiah(v)}</td>)}
            </tr>;
          })}</tbody>
        </table>
      </div>
      {!hasData&&<div className="p-12 text-center text-gray-400">{loading?'Memuat laporan...':error?'Laporan belum tersedia.':'Belum ada jurnal pendapatan atau beban pada periode ini.'}</div>}
    </div>
  </div>;
}
