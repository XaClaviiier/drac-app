import { useEffect, useRef, useState, type ButtonHTMLAttributes, type KeyboardEvent, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { useDismissOnOutside } from '../hooks/useDismissOnOutside';
import { hasEnabledOption, menuKeyTarget, type RailMenuOption } from '../lib/railMenu';

type AccurateActionRailTone='primary'|'document'|'success'|'danger';

const toneClass:Record<AccurateActionRailTone,string>={
 primary:'border-[#06457f] bg-[#07579f] text-white hover:bg-[#064b8b]',
 document:'border-[#1680e5] bg-[#abd3f7] text-[#00518b] hover:bg-[#9bcaf4]',
 success:'border-[#21a642] bg-[#8be4a0] text-[#08752a] hover:bg-[#7cdb92]',
 danger:'border-[#ff6b72] bg-[#ffb8bc] text-[#f12d59] hover:bg-[#ffa8ad]',
};
const disabledPart='disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400';

/**
 * Split button rail Accurate: ikon menjalankan aksi utama, panah membuka menu
 * pilihan. Panah tetap tampil tetapi nonaktif bila tidak ada pilihan aktif.
 */
export default function AccurateActionRailButton({title,icon,tone='document',disabled=false,showChevron=true,type='button',form,onClick,options}:{title:string;icon:ReactNode;tone?:AccurateActionRailTone;disabled?:boolean;showChevron?:boolean;type?:ButtonHTMLAttributes<HTMLButtonElement>['type'];form?:string;onClick?:()=>void;options?:RailMenuOption[]}){
 const [open,setOpen]=useState(false);
 const root=useRef<HTMLDivElement>(null),chevron=useRef<HTMLButtonElement>(null),items=useRef<(HTMLButtonElement|null)[]>([]);
 const menuEnabled=showChevron&&hasEnabledOption(options);
 const allDisabled=disabled&&!menuEnabled;
 useDismissOnOutside(open,root,()=>setOpen(false),{escape:false});
 // Pilihan bisa berubah (mis. dokumen selesai disimpan); tutup menu bila tak ada lagi yang aktif.
 useEffect(()=>{if(open&&!menuEnabled)setOpen(false);},[open,menuEnabled]);
 useEffect(()=>{if(!open)return;const first=options?.findIndex(option=>!option.disabled)??-1;if(first>=0)items.current[first]?.focus();},[open]);
 const close=()=>{setOpen(false);chevron.current?.focus();};
 const onMenuKey=(event:KeyboardEvent<HTMLDivElement>)=>{
  if(event.key==='Escape'){event.preventDefault();close();return;}
  if(event.key==='Tab'){setOpen(false);return;}
  const current=items.current.findIndex(item=>item===document.activeElement);
  const next=menuKeyTarget(current<0?0:current,event.key,(options||[]).map(option=>!!option.disabled));
  if(next!==null){event.preventDefault();items.current[next]?.focus();}
 };
 return <div data-rail-button ref={root} className="relative">
  <div className={`grid h-14 w-[72px] ${showChevron?'grid-cols-[1fr_20px]':'grid-cols-1'} overflow-hidden rounded-md border shadow-md transition-colors ${allDisabled?'border-slate-300 bg-slate-200 text-slate-400 shadow-none':toneClass[tone]}`}>
   <button type={type} form={form} title={title} aria-label={title} disabled={disabled} onClick={onClick} className={`flex h-full items-center justify-center ${disabledPart}`}>{icon}</button>
   {showChevron&&<button ref={chevron} type="button" title={`Pilihan ${title}`} aria-label={`Pilihan ${title}`} aria-haspopup="menu" aria-expanded={open} disabled={!hasEnabledOption(options)} onClick={()=>setOpen(value=>!value)} className={`flex h-full items-center justify-center border-l border-black/10 bg-black/5 ${disabledPart}`}><ChevronDown className="h-4 w-4"/></button>}
  </div>
  {open&&<div role="menu" aria-label={`Pilihan ${title}`} onKeyDown={onMenuKey} className="absolute right-full top-0 z-50 mr-2 min-w-[180px] rounded-md border border-slate-300 bg-white py-1 text-left text-sm text-slate-800 shadow-lg">
   {(options||[]).map((option,index)=><button key={option.label} ref={element=>{items.current[index]=element;}} type="button" role="menuitem" tabIndex={-1} disabled={option.disabled} onClick={()=>{setOpen(false);option.onSelect();}} className="block w-full whitespace-nowrap px-4 py-2 text-left hover:bg-slate-100 focus:bg-slate-100 focus:outline-none disabled:cursor-not-allowed disabled:text-slate-400 disabled:hover:bg-transparent">{option.label}</button>)}
  </div>}
 </div>;
}
