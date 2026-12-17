import { useRef, useState } from 'react';
import { Check, Search, X } from 'lucide-react';
import { useDismissOnOutside } from '../hooks/useDismissOnOutside';
import './SearchableMultiSelect.css';

type SearchableMultiSelectProps = {
  /** Nama field, mis. "Kategori"; dipakai untuk label aksesibel. */
  label: string;
  /** Teks saat tidak ada yang dipilih, mis. "Semua Kategori". */
  allLabel: string;
  values: string[];
  options: string[];
  onChange: (values: string[]) => void;
  /** Teks tampilan bila nilai berupa id, mis. id kategori ke nama kategori. */
  optionLabel?: (value: string) => string;
};

/**
 * Pilih banyak nilai dari daftar yang bisa dicari. Nilai terpilih tampil sebagai
 * chip biru dengan tombol ×, seperti filter di Accurate. Kosong berarti semua.
 */
export default function SearchableMultiSelect({ label, allLabel, values, options, onChange, optionLabel = value => value }: SearchableMultiSelectProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const keyword = query.trim().toLocaleLowerCase('id-ID');
  const shown = options.filter(option => !keyword || optionLabel(option).toLocaleLowerCase('id-ID').includes(keyword));

  useDismissOnOutside(open, rootRef, () => { setOpen(false); setQuery(''); });

  const toggle = (option: string) => {
    onChange(values.includes(option) ? values.filter(value => value !== option) : [...values, option]);
    // Kata pencarian dipertahankan supaya beberapa hasil bisa dicentang berurutan.
    inputRef.current?.focus();
  };
  const openList = () => { setOpen(true); inputRef.current?.focus(); };

  return (
    <div ref={rootRef} className={`searchable-multi${values.length ? ' has-values' : ''}`}>
      <div role="combobox" aria-expanded={open} aria-haspopup="listbox" aria-label={label}
        className={`searchable-multi-field${open ? ' is-open' : ''}`} onClick={openList}>
        {values.map(entry => (
          <span key={entry} className="searchable-multi-chip">
            <span>{optionLabel(entry)}</span>
            <button type="button" aria-label={`Hapus ${label} ${optionLabel(entry)}`}
              onClick={event => { event.stopPropagation(); onChange(values.filter(value => value !== entry)); }}>
              <X size={12} aria-hidden="true"/>
            </button>
          </span>
        ))}
        <input ref={inputRef} value={query} className="app-field-unstyled" aria-label={`Cari ${label.toLocaleLowerCase('id-ID')}`}
          placeholder={values.length ? '' : allLabel}
          onFocus={() => setOpen(true)}
          onChange={event => { setQuery(event.target.value); setOpen(true); }}
          onKeyDown={event => {
            if (event.key === 'Enter') { event.preventDefault(); if (keyword && shown[0]) toggle(shown[0]); }
            else if (event.key === 'Backspace' && !query && values.length) onChange(values.slice(0, -1));
          }}/>
        {values.length > 0 && <button type="button" className="searchable-multi-clear" aria-label={`Hapus semua ${label.toLocaleLowerCase('id-ID')}`}
          onClick={event => { event.stopPropagation(); onChange([]); }}><X size={14} aria-hidden="true"/></button>}
        <button type="button" className="searchable-multi-toggle" aria-expanded={open} aria-label={`Buka pilihan ${label.toLocaleLowerCase('id-ID')}`}
          onClick={event => { event.stopPropagation(); if (open) { setOpen(false); setQuery(''); } else openList(); }}>
          <Search size={16} aria-hidden="true"/>
        </button>
      </div>
      {open && (
        <div className="searchable-multi-panel">
          <div className="searchable-multi-search"><Search size={14} aria-hidden="true"/>{query ? `Hasil untuk “${query.trim()}”` : `Ketik untuk mencari ${label.toLocaleLowerCase('id-ID')}`}</div>
          <div role="listbox" aria-multiselectable="true" aria-label={`Pilihan ${label.toLocaleLowerCase('id-ID')}`} className="searchable-multi-options">
            {shown.map(option => {
              const checked = values.includes(option);
              return (
                <button key={option} type="button" role="option" aria-selected={checked} onClick={() => toggle(option)}>
                  <span className={`searchable-multi-box${checked ? ' is-checked' : ''}`}>{checked && <Check size={12} aria-hidden="true"/>}</span>
                  {optionLabel(option)}
                </button>
              );
            })}
            {!shown.length && <p className="searchable-multi-empty">{keyword ? `Tidak ada ${label.toLocaleLowerCase('id-ID')} “${query.trim()}”` : `Belum ada ${label.toLocaleLowerCase('id-ID')}`}</p>}
          </div>
        </div>
      )}
    </div>
  );
}
