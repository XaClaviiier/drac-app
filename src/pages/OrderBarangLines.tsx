import { useEffect, useMemo, useRef, useState } from 'react';
import { PencilLine, Search, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import ItemSearchOption from '../components/ItemSearchOption';
import { reportNumber } from '../lib/inventoryReports';
import { addOrderItem, ORDER_LINE_MAX_QUANTITY, orderLinesTotal, type OrderLine } from '../lib/orderBarangLines';

type Props = {
  lines: OrderLine[];
  /** Tanpa onChange baris hanya bisa dilihat. */
  onChange?: (lines: OrderLine[]) => void;
  /** Kolom Diterima dan Sisa untuk order yang sudah diajukan. */
  showProgress?: boolean;
  disabled?: boolean;
};

type LineEditor = { line: OrderLine; mode: 'new' | 'edit'; error: string };

/** Bagian barang Order Barang, meniru Terima Barang: cari barang, tabel ringkas, dan dialog Rincian Barang. */
export default function OrderBarangLines({ lines, onChange, showProgress = false, disabled = false }: Props) {
  const { data } = useApp();
  const editable = Boolean(onChange) && !disabled;
  const [search, setSearch] = useState('');
  const [showPicker, setShowPicker] = useState(false);
  const [selectedLineId, setSelectedLineId] = useState('');
  const [draft, setDraft] = useState<LineEditor | null>(null);
  const quantityRef = useRef<HTMLInputElement>(null);
  const itemsById = useMemo(() => new Map(data.items.map(item => [item.id, item])), [data.items]);
  const results = useMemo(() => {
    const keyword = search.trim().toLocaleLowerCase('id-ID');
    return data.items.filter(item => item.type === 'Persediaan' && item.isActive && item.verificationStatus !== 'Merged'
      && (!keyword || item.code.toLocaleLowerCase('id-ID').includes(keyword) || item.name.toLocaleLowerCase('id-ID').includes(keyword)
        || (item.barcode || '').toLocaleLowerCase('id-ID').includes(keyword))).slice(0, 30);
  }, [data.items, search]);
  const total = orderLinesTotal(lines);

  useEffect(() => { if (draft) quantityRef.current?.focus(); }, [draft?.line.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!draft) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setDraft(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [draft]);

  const openLine = (line: OrderLine) => { setSelectedLineId(line.id); setDraft({ line: { ...line }, mode: 'edit', error: '' }); };
  const pick = (item: (typeof data.items)[number]) => {
    setSearch(''); setShowPicker(false);
    const result = addOrderItem(lines, item, `L-${Date.now()}`);
    if (!result.added) { const existing = lines.find(line => line.id === result.lineId); if (existing) openLine(existing); return; }
    setDraft({ line: result.lines[result.lines.length - 1], mode: 'new', error: '' });
  };
  const chooseTyped = () => {
    const keyword = search.trim().toLocaleLowerCase('id-ID');
    if (!keyword) return;
    const exact = results.find(item => [item.code, item.barcode || '', item.name].some(value => value.trim().toLocaleLowerCase('id-ID') === keyword));
    if (exact) pick(exact);
  };
  const confirm = () => {
    if (!draft || !onChange) return;
    const quantity = Number(draft.line.quantity.trim());
    if (!draft.line.quantity.trim() || !Number.isInteger(quantity) || quantity < 1 || quantity > ORDER_LINE_MAX_QUANTITY) {
      setDraft({ ...draft, error: `Isi kuantitas bilangan bulat 1 sampai ${ORDER_LINE_MAX_QUANTITY.toLocaleString('id-ID')}.` });
      quantityRef.current?.focus();
      return;
    }
    const line = { ...draft.line, quantity: String(quantity), note: draft.line.note.trim() };
    onChange(draft.mode === 'new' ? [...lines, line] : lines.map(row => row.id === line.id ? line : row));
    setSelectedLineId(line.id);
    setDraft(null);
  };
  const removeDraft = () => {
    if (!draft || !onChange) return;
    if (draft.mode === 'edit') { onChange(lines.filter(row => row.id !== draft.line.id)); setSelectedLineId(''); }
    setDraft(null);
  };
  // Kuantitas dan catatan bisa diketik langsung di tabel; isian tidak valid ditolak saat disimpan.
  const updateLine = (id: string, change: Partial<OrderLine>) => onChange?.(lines.map(row => row.id === id ? { ...row, ...change } : row));
  const invalidQuantity = (raw: string) => !(Number(raw) >= 1 && Number(raw) <= ORDER_LINE_MAX_QUANTITY);
  const quantityInput = (line: OrderLine) => <input className="order-barang-inline-input order-barang-inline-qty" type="text" inputMode="numeric" value={line.quantity}
    aria-label={`Kuantitas ${line.name}`} aria-invalid={invalidQuantity(line.quantity)} onDoubleClick={event => event.stopPropagation()}
    onFocus={event => event.target.select()} onChange={event => updateLine(line.id, { quantity: event.target.value.replace(/\D/g, '') })}
    onKeyDown={event => { if (event.key === 'Enter') event.preventDefault(); }}/>;
  const noteInput = (line: OrderLine) => <input className="order-barang-inline-input" type="text" maxLength={255} value={line.note} placeholder="Catatan"
    aria-label={`Catatan ${line.name}`} onDoubleClick={event => event.stopPropagation()} onChange={event => updateLine(line.id, { note: event.target.value })}
    onKeyDown={event => { if (event.key === 'Enter') event.preventDefault(); }}/>;
  const editDraft = (change: Partial<OrderLine>) => setDraft(current => current ? { ...current, line: { ...current.line, ...change }, error: '' } : current);
  const master = draft ? itemsById.get(draft.line.itemId) : undefined;
  const remainingOf = (line: OrderLine) => line.remainingQuantity ?? Math.max(0, Number(line.quantity) - (line.receivedQuantity ?? 0));

  return <div className="order-barang-items">
    <div className="order-barang-items-bar">
      <div className="order-barang-search" onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setShowPicker(false); }}>
        <input disabled={!editable} value={search} aria-label="Cari barang untuk ditambahkan" placeholder="Cari kode, nama, atau barcode..."
          onFocus={() => setShowPicker(true)} onChange={event => { setSearch(event.target.value); setShowPicker(true); }}
          onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); chooseTyped(); } }}/>
        <Search size={18} aria-hidden="true"/>
        {showPicker && editable && <div className="order-barang-picker" role="listbox" aria-label="Hasil cari barang">
          {results.map(item => <button type="button" role="option" aria-selected="false" key={item.id}
            onMouseDown={event => { event.preventDefault(); pick(item); }}><ItemSearchOption name={item.name} code={item.code}/></button>)}
          {!results.length && <p>Barang tidak ditemukan.</p>}
        </div>}
      </div>
      <h3>{total.count} Barang ({reportNumber(total.totalQty)}) {editable && <span className="order-barang-required">*</span>}</h3>
    </div>

    <div className="order-barang-item-cards">
      {lines.map(line => <article key={line.id}>
        <button type="button" onClick={() => openLine(line)}>
          <span className="order-barang-card-code">{line.code}</span>
          <b>{line.name}</b>
        </button>
        <dl>
          <div><dt>Jumlah</dt><dd>{editable ? <>{quantityInput(line)} {line.unit}</> : <>{line.quantity} {line.unit}</>}</dd></div>
          {showProgress && <><div><dt>Diterima</dt><dd>{reportNumber(line.receivedQuantity ?? 0)}</dd></div><div><dt>Sisa</dt><dd>{reportNumber(remainingOf(line))}</dd></div></>}
        </dl>
        {editable ? noteInput(line) : line.note && <p>{line.note}</p>}
      </article>)}
      {!lines.length && <p className="order-barang-items-empty">{editable ? 'Belum ada barang. Cari barang di atas untuk menambahkan.' : 'Belum ada barang.'}</p>}
    </div>

    <div className="order-barang-items-table app-table-scroll">
      <table>
        <thead><tr>
          <th>Kode #</th><th>Nama Barang</th>
          {showProgress ? <th className="numeric">Diminta</th> : <th className="numeric">Kuantitas</th>}
          {showProgress && <><th className="numeric">Diterima</th><th className="numeric">Sisa</th></>}
          <th>Satuan</th><th>Catatan</th><th><span className="sr-only">Rincian</span></th>
        </tr></thead>
        <tbody>
          {lines.map(line => {
            const remaining = remainingOf(line);
            return <tr key={line.id} tabIndex={0} aria-selected={selectedLineId === line.id} onFocus={() => setSelectedLineId(line.id)}
              onDoubleClick={() => openLine(line)} onKeyDown={event => { if (event.key === 'Enter' && event.target === event.currentTarget) openLine(line); }}>
              <td className="order-barang-cell-code" title={line.code}>{line.code}</td>
              <td title={line.name}>{line.name}</td>
              <td className="numeric">{editable ? quantityInput(line) : line.quantity}</td>
              {showProgress && <><td className="numeric">{reportNumber(line.receivedQuantity ?? 0)}</td>
                <td className={`numeric ${remaining > 0 ? 'order-barang-remaining' : 'order-barang-muted'}`}>{reportNumber(remaining)}</td></>}
              <td>{line.unit}</td>
              <td className="order-barang-cell-note" title={line.note}>{editable ? noteInput(line) : line.note || '—'}</td>
              <td><button type="button" className="order-barang-edit" title="Rincian barang" aria-label={`Rincian ${line.name}`}
                onClick={event => { event.stopPropagation(); openLine(line); }}><PencilLine size={16}/></button></td>
            </tr>;
          })}
        </tbody>
      </table>
      {!lines.length && <p className="order-barang-items-empty">Belum ada data</p>}
    </div>

    {draft && <div className="order-barang-dialog-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setDraft(null); }}>
      <div className="order-barang-dialog" role="dialog" aria-modal="true" aria-labelledby="order-barang-line-title">
        <header>
          <h2 id="order-barang-line-title"><PencilLine size={18}/>Rincian Barang</h2>
          <button type="button" aria-label="Tutup rincian barang" onClick={() => setDraft(null)}><X size={22}/></button>
        </header>
        <div className="order-barang-dialog-body">
          <span>Kode #</span><b className="order-barang-cell-code">{draft.line.code}</b>
          <span>Nama Barang</span><b>{draft.line.name}</b>
          <label htmlFor="order-barang-line-qty">Kuantitas</label>
          <div className="order-barang-dialog-qty">
            <input id="order-barang-line-qty" ref={quantityRef} type="text" inputMode="numeric" readOnly={!editable} value={draft.line.quantity}
              aria-invalid={Boolean(draft.error)} aria-describedby={draft.error ? 'order-barang-line-error' : undefined}
              onChange={event => editDraft({ quantity: event.target.value })} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); confirm(); } }}/>
            <span>{draft.line.unit}</span>
          </div>
          <span>Stok saat ini</span><span>{master ? `${reportNumber(master.stock)} ${master.unit}` : '—'}</span>
          <label htmlFor="order-barang-line-note">Catatan</label>
          <input id="order-barang-line-note" readOnly={!editable} maxLength={255} value={draft.line.note} placeholder="Contoh: merk Denso"
            onChange={event => editDraft({ note: event.target.value })}/>
          {draft.error && <p id="order-barang-line-error" role="alert" className="order-barang-dialog-error">{draft.error}</p>}
        </div>
        <footer>
          {editable ? <>
            <button type="button" className="order-barang-dialog-secondary" onClick={removeDraft}>{draft.mode === 'edit' ? 'Hapus' : 'Batal'}</button>
            <button type="button" className="order-barang-dialog-primary" onClick={confirm}>Lanjut</button>
          </> : <button type="button" className="order-barang-dialog-primary" onClick={() => setDraft(null)}>Tutup</button>}
        </footer>
      </div>
    </div>}
  </div>;
}
