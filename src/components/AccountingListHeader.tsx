import { useState, type ComponentProps, type ReactNode } from 'react';
import { Download, Lightbulb, List, Plus, Printer, RefreshCw, Upload, X } from 'lucide-react';
import { InventoryListToolbar } from './InventoryList';
import { childTabClass, ui } from './ui/interfaceStandards';

type EditorTab = { label: string; active: boolean; onSelect: () => void; onClose: () => void; closeDisabled?: boolean };

export function AccountingModuleTabs({ listActive, listLabel, onList, editor, onHelp }: {
  listActive: boolean;
  listLabel: string;
  onList: () => void;
  editor?: EditorTab;
  onHelp: () => void;
}) {
  return <div className={ui.childBar}>
    <button type="button" className={`${ui.childListTab} ${listActive ? 'app-child-list-tab--active' : ''}`} aria-label={listLabel} onClick={onList}><List size={20} /></button>
    {editor && <div className={childTabClass(editor.active)}>
      <button type="button" onClick={editor.onSelect}>{editor.label}</button>
      <button type="button" aria-label={`Tutup ${editor.label.replace(/^\* /, '')}`} disabled={editor.closeDisabled} onClick={editor.onClose}><X size={15} /></button>
    </div>}
    <button type="button" className={ui.helpButton} title="Petunjuk" aria-label="Petunjuk" onClick={onHelp}><Lightbulb size={19} /></button>
  </div>;
}

type Period = { from: string; to: string; onFrom: (date: string) => void; onTo: (date: string) => void };

/**
 * Header daftar standar (sama dengan keluarga persediaan): baris parameter
 * (periode, filter cepat, panel Filter) lalu baris aksi (+, muat ulang | impor,
 * ekspor, cetak, kolom, cari, jumlah). Pencarian langsung karena daftar akuntansi
 * difilter di sisi klien.
 */
export function AccountingListToolbar({ name, noun, busy, createDisabled, onCreate, onRefresh, onExport, columns, columnOptions, onColumnsChange, search, onSearch, placeholder, count, period, primaryFilters, filters, filterCount, clearFilters, onApply }: {
  name: string;
  noun: string;
  busy: boolean;
  createDisabled?: boolean;
  onCreate: () => void;
  onRefresh: () => void;
  onExport: () => void;
  columns: string[];
  columnOptions: readonly string[];
  onColumnsChange: (columns: string[]) => void;
  search: string;
  onSearch: (search: string) => void;
  placeholder: string;
  count: number;
  period?: Period;
  primaryFilters?: ReactNode;
  filters: ReactNode;
  filterCount: number;
  clearFilters: () => void;
  onApply?: () => void;
}) {
  const shared: Omit<ComponentProps<typeof InventoryListToolbar>, 'from' | 'to' | 'onFrom' | 'onTo'> = {
    name, search, onSearch, placeholder, count, primaryFilters, filters, filterCount, clearFilters, onApply,
    actions: <>
      <button type="button" className="stock-movement-tool-button" aria-label={`Tambah ${noun}`} title="Tambah" disabled={busy || createDisabled} onClick={onCreate}><Plus size={20} /></button>
      <button type="button" className="stock-movement-tool-button" aria-label="Muat ulang" title="Muat ulang" disabled={busy} onClick={onRefresh}><RefreshCw size={18} /></button>
    </>,
    tools: <>
      <button type="button" className="stock-movement-tool-button" aria-label={`Impor ${noun}`} title={`Impor ${noun} belum tersedia`} disabled><Download size={18} /></button>
      <button type="button" className="stock-movement-tool-button" aria-label={`Ekspor ${noun}`} title="Ekspor CSV daftar tampil" onClick={onExport}><Upload size={18} /></button>
      <button type="button" className="stock-movement-tool-button" aria-label="Cetak" title={`Cetak daftar ${noun}`} onClick={() => window.print()}><Printer size={18} /></button>
    </>,
    columns: columnOptions.map(column => <label key={column}><input type="checkbox" checked={columns.includes(column)} disabled={columns.length === 1 && columns.includes(column)} onChange={event => onColumnsChange(event.target.checked ? columnOptions.filter(option => option === column || columns.includes(option)) : columns.filter(option => option !== column))} />{column}</label>),
  };
  return period ? <InventoryListToolbar {...shared} {...period} /> : <InventoryListToolbar {...shared} />;
}

/** Daftar centang multi-pilih (dengan "Semua" dan kotak cari) untuk panel Filter. */
export function AccountingFilterChecklist({ legend, options, selected, onChange }: {
  legend: string;
  options: readonly { value: string; label: string }[];
  selected: string[];
  onChange: (selected: string[]) => void;
}) {
  const [query, setQuery] = useState('');
  const shown = options.filter(option => option.label.toLowerCase().includes(query.toLowerCase()));
  return <fieldset className="m-0 grid min-w-0 gap-1 border-0 p-0">
    <legend className="mb-1 p-0 text-xs text-slate-600">{legend}</legend>
    <input className="h-9" aria-label={`Cari ${legend.toLowerCase()}`} placeholder="Cari/Pilih..." value={query} onChange={event => setQuery(event.target.value)} />
    <div className="max-h-48 overflow-y-auto">
      <label className="grid-cols-[auto_1fr] items-center py-1"><input type="checkbox" checked={!selected.length} onChange={() => onChange([])} />Semua</label>
      {shown.map(option => <label key={option.value} className="grid-cols-[auto_1fr] items-center py-1"><input type="checkbox" checked={selected.includes(option.value)} onChange={event => onChange(event.target.checked ? [...selected, option.value] : selected.filter(value => value !== option.value))} />{option.label}</label>)}
    </div>
  </fieldset>;
}
