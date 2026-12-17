import { useEffect, useRef, useState } from "react";
import { Building2, ChevronDown, LogOut, Search, Settings, Star, Wrench, X, type LucideIcon } from "lucide-react";

type MenuItem = { path: string; label: string; group: string; color: string; icon: LucideIcon };
type MenuProps = {
  items: MenuItem[];
  userKey: string;
  userName: string;
  branches: { id: string; name: string }[];
  branchId: string;
  allowAllBranches: boolean;
  currentPath: string;
  onBranchChange: (id: string) => void;
  onNavigate: (path: string) => void;
  onClose: () => void;
  onLogout: () => void;
};

const groups = ["Servis", "Persediaan", "Pembelian", "Umum"];
const all = "Semua";
const favorites = "Favorit";

const initialFavorites = ["/workorders/timeline", "/workorders", "/invoices", "/customer-payments", "/customers", "/items"];

function readFavorites(key: string): string[] | null {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(key) || "null");
    return Array.isArray(stored) ? stored.filter((path): path is string => typeof path === "string") : null;
  } catch { return null; }
}

export default function MobileAppMenu({ items, userKey, userName, branches, branchId, allowAllBranches, currentPath, onBranchChange, onNavigate, onClose, onLogout }: MenuProps) {
  const storageKey = `drac-mobile-menu-favorites:${userKey}`;
  const [saved, setSaved] = useState(() => {
    const previous = readFavorites(storageKey);
    if (previous) return previous;
    const available = initialFavorites.filter(path => items.some(item => item.path === path));
    return available.length ? available : items.slice(0,6).map(item => item.path);
  });
  const favoriteItems = saved.flatMap(path => items.find(item => item.path === path) || []);
  const [selected, setSelected] = useState(favorites);
  const [query, setQuery] = useState("");
  const searching = query.trim().length > 0;
  const results = searching ? items.filter(item => item.label.toLowerCase().includes(query.trim().toLowerCase())) : [];
  const settingsItem = items.find(item => item.path === "/settings");
  const availableGroups = groups.filter(group => items.some(item => item.group === group));
  const tabs = [favorites, all, ...availableGroups];
  const active = tabs.includes(selected) ? selected : favorites;
  const dialog = useRef<HTMLDialogElement>(null);
  const tabList = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  const toggleFavorite = (path: string) => {
    const next = saved.includes(path) ? saved.filter(value => value !== path) : [...saved, path];
    setSaved(next);
    try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* Keep this menu usable when browser storage is unavailable. */ }
  };

  const selectTab = (index: number) => {
    setSelected(tabs[index]);
    const button = tabList.current?.querySelectorAll("button")[index];
    button?.focus({ preventScroll: true });
    button?.scrollIntoView({ block: "nearest", inline: "nearest" });
  };

  const sections = availableGroups.filter(group => active === all || group === active)
      .map(group => ({ group, entries: items.filter(item => item.group === group) }));

  return <dialog ref={dialog} aria-labelledby="mobile-menu-title" onCancel={onClose}
    className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none overflow-hidden border-0 bg-slate-50 p-0 text-slate-900 lg:hidden">
    <div className="flex h-full flex-col">
      <header className="shrink-0 bg-[#112c4a] px-4 pb-4 pt-[max(14px,env(safe-area-inset-top))] text-white">
        <div className="flex items-center gap-3">
          <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-cyan-400/15 text-cyan-300"><Wrench size={21}/></div>
          <div className="min-w-0 flex-1">
            <h2 id="mobile-menu-title" className="text-base font-bold">Menu aplikasi</h2>
            <p className="truncate text-xs text-slate-300">DOKTER AC MOBIL · {userName}</p>
          </div>
          <button type="button" aria-label="Tutup menu aplikasi" onClick={onClose} className="grid size-11 place-items-center rounded-xl bg-white/10"><X size={21}/></button>
        </div>
        <div className="relative mt-3 flex min-h-11 items-center gap-2 rounded-lg border border-white/15 bg-white/5 px-3">
          <Building2 size={16} className="text-cyan-300"/><span className="text-xs text-slate-300">Cabang aktif</span>
          <span className="ml-auto truncate text-sm font-semibold">{branchId === "ALL" && allowAllBranches ? "Semua Cabang" : branches.find(branch => branch.id === branchId)?.name.replace(/^CABANG\s+/i,"") || "Pilih cabang"}</span>
          {(allowAllBranches || branches.length > 1) && <>
            <ChevronDown size={16}/>
            <select aria-label="Cabang aktif" value={branchId} onChange={event => onBranchChange(event.target.value)} className="absolute inset-0 h-full w-full cursor-pointer opacity-0">
              {allowAllBranches && <option value="ALL">Semua Cabang</option>}
              {branches.map(branch => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
            </select>
          </>}
        </div>
      </header>
      <div className="shrink-0 border-b border-slate-200 bg-white px-3 py-2">
        <label className="relative block">
          <span className="sr-only">Cari menu</span>
          <Search size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"/>
          <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Cari menu…" enterKeyHint="search"
            className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 pl-10 pr-3 text-sm text-slate-900 placeholder:text-slate-500 focus:border-cyan-600 focus:outline-none focus:ring-2 focus:ring-cyan-600/20"/>
        </label>
      </div>
      <div ref={tabList} role="tablist" aria-label="Kategori menu" className={`flex shrink-0 gap-1 overflow-x-auto border-b border-slate-200 bg-white px-3 [scrollbar-width:none] ${searching ? "hidden" : ""}`}>
        {tabs.map((tab,index) => <button key={tab} id={`mobile-menu-tab-${index}`} type="button" role="tab" aria-selected={active === tab}
          aria-controls="mobile-menu-panel" tabIndex={active === tab ? 0 : -1} onClick={() => selectTab(index)}
          onKeyDown={event => {
            const next = { ArrowRight: (index+1)%tabs.length, ArrowLeft: (index+tabs.length-1)%tabs.length, Home: 0, End: tabs.length-1 }[event.key];
            if (next !== undefined) { event.preventDefault(); selectTab(next); }
          }}
          className={`flex min-h-12 shrink-0 items-center gap-1.5 border-b-2 px-3 text-sm font-semibold ${active === tab ? "border-cyan-600 text-cyan-800" : "border-transparent text-slate-600"}`}>
          {tab === favorites && <Star size={15}/>} {tab}
        </button>)}
      </div>
      <div key={active} id="mobile-menu-panel" role="tabpanel" aria-labelledby={`mobile-menu-tab-${tabs.indexOf(active)}`}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-4">
        {searching && <ul className="mt-3 divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
          {results.map(item => <li key={item.path}>
            <button type="button" onClick={() => onNavigate(item.path)} className="flex min-h-13 w-full items-center gap-3 px-3 py-2 text-left text-sm font-semibold active:bg-slate-100">
              <span className={`grid size-8 shrink-0 place-items-center rounded-lg bg-gradient-to-br text-white ${item.color}`}><item.icon size={17}/></span>{item.label}
              <span className="ml-auto text-xs font-normal text-slate-500">{item.group}</span>
            </button>
          </li>)}
          {results.length === 0 && <li className="px-3 py-6 text-center text-sm text-slate-600">Tidak ada menu bernama “{query.trim()}”.</li>}
        </ul>}
        {!searching && active === favorites && favoriteItems.length > 0 && <ul className="mt-3 grid grid-cols-4 gap-2">
          {favoriteItems.map(item => <li key={item.path}>
            <button type="button" aria-current={currentPath === item.path ? "page" : undefined} onClick={() => onNavigate(item.path)}
              className={`flex h-[6.25rem] w-full flex-col items-center justify-start gap-1.5 rounded-xl border px-1 pt-3 text-center shadow-sm active:scale-[.97] ${currentPath === item.path ? "border-cyan-500 bg-cyan-50" : "border-slate-200 bg-white"}`}>
              <span className={`grid size-10 place-items-center rounded-lg bg-gradient-to-br text-white ${item.color}`}><item.icon size={20}/></span>
              <span className="text-[11px] font-semibold leading-tight">{item.label}</span>
            </button>
          </li>)}
        </ul>}
        {!searching && sections.map(({group,entries}) => entries.length > 0 && <section key={group} className="mt-3">
          {active === all && <h3 className="mb-1.5 pl-1 text-xs font-bold tracking-wide text-slate-600">{group}</h3>}
          <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
            {entries.map(item => {
              const marked = saved.includes(item.path);
              return <li key={item.path} className={`flex items-center pr-1 ${currentPath === item.path ? "bg-cyan-50" : ""}`}>
                <button type="button" aria-current={currentPath === item.path ? "page" : undefined} onClick={() => onNavigate(item.path)}
                  className="flex min-h-13 min-w-0 flex-1 items-center gap-3 px-3 py-2 text-left text-sm font-semibold active:bg-slate-100">
                  <span className={`grid size-8 shrink-0 place-items-center rounded-lg bg-gradient-to-br text-white ${item.color}`}><item.icon size={17}/></span>{item.label}
                </button>
                <button type="button" aria-label={`Favorit ${item.label}`} aria-pressed={marked}
                  onClick={() => toggleFavorite(item.path)} className="grid size-11 shrink-0 place-items-center rounded-lg active:bg-amber-50">
                  <Star size={19} className={marked ? "fill-amber-400 text-amber-600" : "text-slate-400"}/>
                </button>
              </li>;
            })}
          </ul>
        </section>)}
        {!searching && active === favorites && !favoriteItems.length && <div className="mx-auto mt-12 max-w-64 text-center">
          <Star size={26} className="mx-auto text-amber-500"/>
          <h3 className="mt-3 font-semibold">Belum ada menu favorit</h3>
          <p className="mt-1 text-sm text-slate-600">Ketuk bintang di samping menu yang sering dipakai.</p>
          <button type="button" onClick={() => selectTab(tabs.indexOf(all))} className="mt-3 min-h-11 rounded-lg px-4 font-semibold text-cyan-800">Lihat semua menu</button>
        </div>}
      </div>
      <footer className="flex shrink-0 items-center justify-between border-t border-slate-200 bg-white px-4 pb-[max(4px,env(safe-area-inset-bottom))]">
        {settingsItem ? <button type="button" onClick={() => onNavigate(settingsItem.path)} className="flex min-h-11 items-center gap-2 px-2 text-sm font-semibold text-slate-700"><Settings size={16}/>Akun &amp; Pengaturan</button> : <span/>}
        <button type="button" onClick={onLogout} className="flex min-h-11 items-center gap-2 px-2 text-sm font-semibold text-red-700"><LogOut size={16}/>Keluar</button>
      </footer>
    </div>
  </dialog>;
}
