import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { AlertCircle, Check, CheckCircle2, Copy, LoaderCircle, RefreshCw, Save, Search, X } from 'lucide-react';
import { api } from '../lib/apiClient';
import { useDismissOnOutside } from '../hooks/useDismissOnOutside';
import './BranchCashMappingSettings.css';

interface Branch { id: string; name: string; isActive?: boolean }
interface CashAccount {
  id: string;
  code?: string;
  name: string;
  accountType: 'cash' | 'bank' | 'coa';
  /** Jenis akun perkiraan (Expense, Equity, ...) untuk accountType 'coa'. */
  coaType?: string;
  branchId?: string | null;
  isActive?: boolean;
  postingEnabled?: boolean;
  mappingError?: string | null;
  ledgerAccountCode?: string | null;
  ledgerAccountName?: string | null;
}

type MappingField = 'cashAccountId' | 'bankAccountId' | 'inventoryUsageCoaId' | 'cogsCoaId' | 'stockVarianceCoaId'
  | 'inventoryAdjustmentCoaId' | 'salaryExpenseCoaId' | 'operatingExpenseCoaId';
type Mapping = { branchId: string; branchName?: string } & Partial<Record<MappingField, string | null>>;

interface FieldConfig {
  key: MappingField;
  label: string;
  /** Transaksi yang memakai akun ini, supaya pengguna tahu dampak pilihannya. */
  use: string;
  kind: CashAccount['accountType'];
  coaTypes?: string[];
  required: boolean;
  /** Boleh kosong: transaksi memakai default global di Pengaturan · Akun Perkiraan. */
  followsDefault?: boolean;
}
interface SectionConfig { title: string; description: string; rows: FieldConfig[] }

// Harus sejajar dengan BRANCH_COA_FIELDS di api/branch-setup.php.
const sections: SectionConfig[] = [
  { title: 'Kas & Bank', description: 'Kas tunai dan rekening milik cabang ini.', rows: [
    { key: 'cashAccountId', label: 'Kas default tunai', use: 'Pembayaran tunai dari pelanggan', kind: 'cash', required: true },
    { key: 'bankAccountId', label: 'Kas default transfer', use: 'Pembayaran transfer dan setoran cabang', kind: 'bank', required: true },
  ] },
  { title: 'Persediaan & HPP', description: 'Akun beban yang dibukukan saat stok berubah.', rows: [
    { key: 'inventoryUsageCoaId', label: 'Biaya pemakaian barang', use: 'Pemakaian Barang', kind: 'coa', coaTypes: ['Expense'], required: true },
    { key: 'cogsCoaId', label: 'Beban pokok penjualan', use: 'Faktur penjualan (HPP barang)', kind: 'coa', coaTypes: ['Expense'], required: true, followsDefault: true },
    { key: 'stockVarianceCoaId', label: 'Beban selisih stok', use: 'Stok opname', kind: 'coa', coaTypes: ['Expense'], required: true, followsDefault: true },
    { key: 'inventoryAdjustmentCoaId', label: 'Akun penyesuaian persediaan', use: 'Penyesuaian Persediaan', kind: 'coa', coaTypes: ['Equity', 'Expense'], required: true, followsDefault: true },
  ] },
  { title: 'Beban Cabang', description: 'Disiapkan lebih dulu. Belum ada transaksi yang membukukan ke akun ini.', rows: [
    { key: 'salaryExpenseCoaId', label: 'Beban gaji', use: 'Penggajian (modul belum tersedia)', kind: 'coa', coaTypes: ['Expense'], required: false },
    { key: 'operatingExpenseCoaId', label: 'Beban operasional', use: 'Biaya operasional (modul belum tersedia)', kind: 'coa', coaTypes: ['Expense'], required: false },
  ] },
];
const allRows = sections.flatMap(section => section.rows);
const mappingFields = allRows.map(row => row.key);
const copyableFields = allRows.filter(row => row.kind === 'coa').map(row => row.key);

function accountIssue(account: CashAccount, branchId: string, type: CashAccount['accountType']) {
  if (account.accountType !== type) return 'Jenis akun tidak sesuai.';
  if (type === 'cash' && account.branchId !== branchId) return 'Akun milik cabang lain.';
  if (type === 'bank' && account.branchId && account.branchId !== branchId) return 'Akun milik cabang lain.';
  if (account.isActive === false) return 'Akun nonaktif.';
  return account.mappingError || (account.postingEnabled !== true ? 'Kode perkiraan belum siap digunakan.' : '');
}

function AccountPicker({ label, branchId, type, coaTypes, placeholder = 'Cari/Pilih...', value, accounts, disabled, onChange }: {
  label: string; branchId: string; type: CashAccount['accountType']; coaTypes?: string[]; placeholder?: string; value?: string | null;
  accounts: CashAccount[]; disabled: boolean; onChange: (value: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [activeIndex, setActiveIndex] = useState(-1);
  const [position, setPosition] = useState({ top: 0, left: 0, width: 0, maxHeight: 264 });
  const container = useRef<HTMLDivElement>(null);
  const control = useRef<HTMLDivElement>(null);
  const dropdown = useRef<HTMLDivElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const id = useId();
  const current = accounts.find(account => account.id === value);
  const issue = current ? accountIssue(current, branchId, type) : value ? 'Akun tersimpan tidak tersedia. Pilih akun pengganti.' : '';
  const options = accounts.filter(account => account.accountType === type
    && (type === 'cash' ? account.branchId === branchId : type === 'bank' ? !account.branchId || account.branchId === branchId : !!account.coaType && !!coaTypes?.includes(account.coaType))
    && [account.code, account.name, account.ledgerAccountCode, account.ledgerAccountName].join(' ').toLocaleLowerCase('id').includes(search.trim().toLocaleLowerCase('id')));

  useDismissOnOutside(open, [container, dropdown], () => setOpen(false), { focusOut: false, escape: false });

  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const anchor = control.current;
      const menu = dropdown.current;
      if (!anchor || !menu) return;
      const rect = anchor.getBoundingClientRect();
      const viewport = window.visualViewport;
      const viewportTop = viewport?.offsetTop || 0;
      const viewportLeft = viewport?.offsetLeft || 0;
      const viewportWidth = viewport?.width || window.innerWidth;
      const viewportBottom = viewportTop + (viewport?.height || window.innerHeight);
      const below = Math.max(0, viewportBottom - rect.bottom - 8);
      const above = Math.max(0, rect.top - viewportTop - 8);
      const flip = below < Math.min(264, menu.scrollHeight) && above > below;
      const maxHeight = Math.min(264, flip ? above : below);
      const width = Math.min(rect.width, viewportWidth - 16);
      const next = {
        top: flip ? rect.top - Math.min(menu.scrollHeight, maxHeight) - 4 : rect.bottom + 4,
        left: Math.max(viewportLeft + 8, Math.min(rect.left, viewportLeft + viewportWidth - width - 8)),
        width, maxHeight,
      };
      setPosition(previous => Object.keys(next).every(key => previous[key as keyof typeof next] === next[key as keyof typeof next]) ? previous : next);
    };
    place();
    const observer = new ResizeObserver(place);
    if (control.current) observer.observe(control.current);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    window.visualViewport?.addEventListener('resize', place);
    window.visualViewport?.addEventListener('scroll', place);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
      window.visualViewport?.removeEventListener('resize', place);
      window.visualViewport?.removeEventListener('scroll', place);
    };
  }, [open, search, options.length]);

  useEffect(() => {
    if (open && activeIndex >= 0) dropdown.current?.querySelector(`[data-option-index="${activeIndex}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [open, activeIndex]);
  const choose = (next: string | null) => {
    onChange(next); searchInput.current?.focus(); setOpen(false); setSearch(''); setActiveIndex(-1);
  };
  const descriptionIds = [current ? `${id}-selection` : '', issue ? `${id}-description` : ''].filter(Boolean).join(' ') || undefined;
  return <div className="branch-cash-picker" ref={container} onKeyDown={event => {
    if (event.key === 'Escape') { event.preventDefault(); setOpen(false); setSearch(''); setActiveIndex(-1); }
  }} onBlur={event => {
    const next = event.relatedTarget as Node | null;
    if (!container.current?.contains(next) && !dropdown.current?.contains(next)) setOpen(false);
  }}>
    <div ref={control} className={`branch-cash-control ${open ? 'is-open' : ''} ${issue ? 'has-error' : ''}`}>
      {value && <div className="branch-cash-selection">
        <span id={`${id}-selection`}>{current ? `${current.code ? `[${current.code}] ` : ''}${current.name}` : 'Akun tersimpan tidak tersedia'}</span>
        <button type="button" className="branch-cash-clear" aria-label={`Kosongkan ${label.toLowerCase()}`} disabled={disabled} onClick={() => choose(null)}><X size={14} aria-hidden="true" /></button>
      </div>}
      <div className="branch-cash-search">
        <input ref={searchInput} className="app-field-unstyled" role="combobox" autoComplete="off" aria-autocomplete="list" aria-label={label} aria-expanded={open} aria-controls={open ? id : undefined} aria-describedby={descriptionIds} aria-activedescendant={open && activeIndex >= 0 ? `${id}-option-${activeIndex}` : undefined}
          disabled={disabled} placeholder={placeholder} value={search}
          onFocus={() => { setOpen(true); setActiveIndex(-1); }} onClick={() => setOpen(true)}
          onChange={event => { setSearch(event.target.value); setOpen(true); setActiveIndex(-1); }}
          onKeyDown={event => {
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault(); setOpen(true);
              const available = options.flatMap((account, index) => accountIssue(account, branchId, type) ? [] : [index]);
              const currentIndex = available.indexOf(activeIndex);
              const nextIndex = event.key === 'ArrowDown' ? (currentIndex + 1) % available.length : currentIndex < 0 ? available.length - 1 : (currentIndex - 1 + available.length) % available.length;
              setActiveIndex(available[nextIndex] ?? -1);
            } else if (event.key === 'Enter' && open && activeIndex >= 0) {
              event.preventDefault();
              const account = options[activeIndex];
              if (account && !accountIssue(account, branchId, type)) choose(account.id);
            }
          }} />
        <button type="button" className="branch-cash-search-button" disabled={disabled} aria-label={`Buka pilihan ${label.toLowerCase()}`} onClick={() => { searchInput.current?.focus(); setOpen(true); }}><Search size={17} aria-hidden="true" /></button>
      </div>
    </div>
    {issue && <div id={`${id}-description`} className="branch-cash-description is-warning"><AlertCircle size={13} aria-hidden="true" /><span>{issue}</span></div>}
    {open && createPortal(<div ref={dropdown} id={id} role="listbox" aria-label={`Pilihan ${label.toLowerCase()}`} className="branch-cash-options" style={position}>
      {options.map((account, index) => { const problem = accountIssue(account, branchId, type); return <button key={account.id} id={`${id}-option-${index}`} data-option-index={index} type="button" role="option" aria-selected={account.id === value} disabled={disabled || !!problem} className={index === activeIndex ? 'is-highlighted' : ''}
        onMouseDown={event => event.preventDefault()} onClick={() => choose(account.id)}>
        <span className="branch-cash-option-check" aria-hidden="true">{account.id === value && <Check size={14} />}</span>
        <span><strong>{account.name}</strong><small>{account.code}{problem ? ` · ${problem}` : type === 'coa' ? ` · ${account.coaType === 'Equity' ? 'Ekuitas' : 'Beban'}` : ` · Akun perkiraan:${account.ledgerAccountCode ? `[${account.ledgerAccountCode}] ` : ''}${account.ledgerAccountName || 'Belum dikaitkan'}`}</small></span>
      </button>; })}
      {!options.length && <p role="status">{search ? 'Akun tidak ditemukan.' : `Belum ada ${type === 'cash' ? 'kas tunai' : type === 'bank' ? 'rekening bank' : 'akun detail yang cocok'} untuk cabang ini.`}</p>}
    </div>, document.body)}
  </div>;
}

export default function BranchCashMappingSettings({ branch }: { branch: Branch }) {
  const { data } = useApp();
  const [accounts, setAccounts] = useState<CashAccount[]>([]);
  const [draft, setDraft] = useState<Mapping>({ branchId: branch.id });
  const [saved, setSaved] = useState<Mapping>({ branchId: branch.id });
  const [others, setOthers] = useState<Mapping[]>([]);
  const [copyFrom, setCopyFrom] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [notice, setNotice] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true); setLoadError('');
    Promise.all([api.get<CashAccount[]>('cash-accounts'), api.get<Mapping[]>('branch-account-settings'), api.get<Array<{ id: string; code: string; name: string; accountType: string; parentId?: string | null; isActive?: boolean }>>('chart-of-accounts')]).then(([cash, mappings, chart]) => {
      if (!active) return;
      if (!cash.success || !mappings.success || !chart.success) { setLoadError((!cash.success ? cash.message : !mappings.success ? mappings.message : chart.message) || 'Gagal memuat pemetaan akun cabang.'); return; }
      const parentIds = new Set((chart.data || []).map(account => account.parentId).filter((parentId): parentId is string => Boolean(parentId)));
      const detailAccounts = (chart.data || []).filter(account => ['Expense', 'Equity'].includes(account.accountType) && account.isActive !== false && !parentIds.has(account.id)).map(account => ({
        id: account.id, code: account.code, name: account.name, accountType: 'coa' as const, coaType: account.accountType, branchId: null, isActive: true, postingEnabled: true,
      }));
      const mine = (mappings.data || []).find(mapping => mapping.branchId === branch.id) || { branchId: branch.id };
      setAccounts([...(cash.data || []), ...detailAccounts]); setDraft(mine); setSaved(mine);
      setOthers((mappings.data || []).filter(mapping => mapping.branchId !== branch.id));
    }).catch(() => { if (active) setLoadError('Gagal memuat pemetaan akun cabang.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [reload, branch.id]);

  const patch: Partial<Record<MappingField, string | null>> = {};
  for (const field of mappingFields) if ((draft[field] || null) !== (saved[field] || null)) patch[field] = draft[field] || null;
  const changeCount = Object.keys(patch).length;
  // Akun yang boleh kosong karena transaksi memakai default global (Pengaturan · Akun Perkiraan).
  const defaultFor = (row: FieldConfig) => {
    const id = row.followsDefault ? data.settings.defaultAccounts?.[row.key] : null;
    return id ? accounts.find(account => account.id === id) : undefined;
  };
  const missing = allRows.filter(row => row.required && !draft[row.key] && !defaultFor(row)).length;
  const busy = loading || saving || !!loadError;

  const setAccount = (field: MappingField, value: string | null) => {
    setDraft(previous => ({ ...previous, [field]: value })); setNotice(''); setSaveError('');
  };
  const copyAccounts = () => {
    const source = others.find(mapping => mapping.branchId === copyFrom);
    if (!source) return;
    setDraft(previous => ({ ...previous, ...Object.fromEntries(copyableFields.filter(field => source[field]).map(field => [field, source[field]])) }));
    setNotice(`Akun beban disalin dari ${source.branchName || 'cabang lain'}. Periksa lalu simpan.`); setSaveError('');
  };
  const save = async () => {
    if (busy || !changeCount) return;
    setSaving(true); setNotice(''); setSaveError('');
    try {
      const result = await api.update('branch-account-settings', branch.id, patch);
      if (!result.success) throw new Error(result.message || 'Gagal menyimpan pemetaan.');
      setSaved(draft);
      setNotice('Akun cabang berhasil disimpan.');
    } catch (error) {
      setSaveError(`${error instanceof Error ? error.message : 'Gagal menyimpan pemetaan.'} Perubahan belum tersimpan dan dapat dicoba kembali.`);
    } finally { setSaving(false); }
  };

  return <div className="branch-cash-settings">
    <header className="bas-header">
      <div><h2>Akun Cabang</h2><p>Akun jurnal yang dipakai transaksi cabang {branch.name}.</p></div>
      {!loading && !loadError && (missing
        ? <p className="bas-status is-warning" role="status"><AlertCircle size={16} aria-hidden="true" />{missing} akun wajib belum diatur</p>
        : <p className="bas-status is-ok" role="status"><CheckCircle2 size={16} aria-hidden="true" />Semua akun wajib sudah diatur</p>)}
    </header>
    {loading ? <p className="branch-cash-state" role="status"><LoaderCircle size={18} className="animate-spin" />Memuat akun cabang...</p>
      : loadError ? <div className="branch-cash-error" role="alert"><p>{loadError}</p><button type="button" onClick={() => setReload(value => value + 1)}><RefreshCw size={16} />Muat ulang</button></div>
      : <>
        {!!others.length && <div className="bas-copy">
          <Copy size={16} aria-hidden="true" />
          <label>Salin akun beban dari
            <select value={copyFrom} disabled={busy} onChange={event => setCopyFrom(event.target.value)}>
              <option value="">Pilih cabang...</option>
              {others.map(mapping => <option key={mapping.branchId} value={mapping.branchId}>{mapping.branchName || mapping.branchId}</option>)}
            </select>
          </label>
          <button type="button" disabled={busy || !copyFrom} onClick={copyAccounts}>Salin</button>
          <small>Kas dan bank tidak ikut disalin karena milik masing-masing cabang.</small>
        </div>}
        {sections.map((section, index) => <section key={section.title} className="bas-section" aria-labelledby={`bas-section-${index}`}>
          <div className="bas-section-head"><h3 id={`bas-section-${index}`}>{section.title}</h3><p>{section.description}</p></div>
          {section.rows.map(row => <div className="bas-row" key={row.key}>
            <div className="bas-label"><span>{row.label}{row.required && <abbr title="Wajib diisi"> *</abbr>}</span><small>{row.use}</small></div>
            <div className="bas-control"><AccountPicker label={`${row.label} ${branch.name}`} branchId={branch.id} type={row.kind} coaTypes={row.coaTypes}
              placeholder={defaultFor(row) ? 'Kosongkan untuk ikut default' : undefined}
              value={draft[row.key]} accounts={accounts} disabled={busy} onChange={value => setAccount(row.key, value)} />
              {!draft[row.key] && defaultFor(row) && <p className="bas-default-note">Ikuti default: [{defaultFor(row)?.code}] {defaultFor(row)?.name}</p>}</div>
            <div className={`bas-state ${draft[row.key] ? 'is-set' : defaultFor(row) ? 'is-default' : row.required ? 'is-missing' : ''}`}>
              {draft[row.key] ? <><CheckCircle2 size={14} aria-hidden="true" />Terisi</>
                : defaultFor(row) ? <><CheckCircle2 size={14} aria-hidden="true" />Ikuti default</>
                : row.required ? <><AlertCircle size={14} aria-hidden="true" />Belum diatur</> : 'Opsional'}
            </div>
          </div>)}
        </section>)}
        <p className="bas-shared">Piutang, pendapatan, persediaan, dan hutang supplier berlaku sama untuk semua cabang. Atur di <Link to="/settings">Pengaturan · Akun Perkiraan</Link>.</p>
        <footer className="branch-cash-footer"><div aria-live="polite"><strong>{changeCount ? `${changeCount} akun diubah` : 'Tidak ada perubahan'}</strong></div>
          <div className="branch-cash-actions"><button type="button" disabled={saving || !changeCount} onClick={() => { setDraft(saved); setSaveError(''); setNotice(''); }}>Batal perubahan</button><button type="button" className="branch-cash-save" disabled={saving || !changeCount} onClick={save}><Save size={16} />{saving ? 'Menyimpan...' : 'Simpan akun cabang'}</button></div>
        </footer>
      </>}
    {saveError && <p className="branch-cash-error" role="alert">{saveError}</p>}
    {notice && <p className="branch-cash-notice" role="status">{notice}</p>}
  </div>;
}
