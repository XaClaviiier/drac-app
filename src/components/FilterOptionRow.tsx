import { useState } from 'react';
import { Check } from 'lucide-react';

export type FilterOption = { value: string; label: string };

/** Satu baris filter: keterangan di kiri, pilihan berupa teks yang diklik untuk dicentang. */
export default function FilterOptionRow({ label, options, selected, onToggle }: {
  label: string; options: FilterOption[]; selected: string[]; onToggle: (value: string) => void;
}) {
  const [query, setQuery] = useState('');
  const keyword = query.trim().toLocaleLowerCase('id-ID');
  const shown = options.filter(option => option.label.toLocaleLowerCase('id-ID').includes(keyword));
  return <div className="item-filter-row" role="group" aria-label={label}>
    <span>{label}</span>
    <div>
      {options.length > 8 && <input className="item-filter-search" aria-label={`Cari ${label.toLocaleLowerCase('id-ID')}`} placeholder={`Cari ${label.toLocaleLowerCase('id-ID')}…`} value={query} onChange={event => setQuery(event.target.value)}/>}
      <div className="item-filter-options">
        {shown.map(option => {
          const checked = selected.includes(option.value);
          return <button key={option.value} type="button" aria-pressed={checked} onClick={() => onToggle(option.value)}>
            {checked && <Check size={12} aria-hidden="true"/>}{option.label}
          </button>;
        })}
        {!shown.length && <em>Tidak ada pilihan</em>}
      </div>
    </div>
  </div>;
}
