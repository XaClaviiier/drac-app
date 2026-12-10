import type { HTMLAttributes } from 'react';
import { formatPaymentInput, parsePaymentInput } from '../../lib/format';
import { discountPercent } from '../../lib/documentLines';

/**
 * Panel Sub Total / Diskon / (Pajak) / Total gaya Accurate untuk WO, Faktur,
 * Faktur Pembelian, dan faktur dari Penerimaan.
 * Atribut data-* dan className (posisi/tampil) diteruskan ke elemen akar,
 * jadi halaman tetap memegang tata letaknya sendiri.
 */
type DocumentTotalsProps = Omit<HTMLAttributes<HTMLDivElement>, 'children'> & {
  subtotal: number;
  discount: number;
  total: number;
  /** Bila diisi, diskon bisa diketik (dibatasi maksimal subtotal). */
  onDiscountChange?: (discount: number) => void;
  /** Bila diisi, kolom Pajak / PPN ditampilkan (panel jadi empat kolom). */
  tax?: number;
  onTaxChange?: (tax: number) => void;
};

const rupiah = (value: number) => value.toLocaleString('id-ID');
const cell = 'flex min-h-[72px] flex-col justify-between bg-white px-4 py-2.5';
const label = 'text-sm font-medium text-gray-900';
const amount = 'text-right text-base font-bold tabular-nums text-gray-950';
const threeColumns = 'grid-cols-3 divide-x divide-gray-300 border border-gray-400 bg-white';
const fourColumns = 'grid-cols-2 gap-px border border-gray-400 bg-gray-300 sm:grid-cols-4';

function MoneyField({ value, ariaLabel, onChange }: { value: number; ariaLabel: string; onChange?: (value: number) => void }) {
  return (
    <div className="flex h-8 items-center border border-gray-400 bg-gray-50">
      <span className="border-r border-gray-300 px-2 text-sm text-gray-500">Rp</span>
      {onChange
        ? <input type="text" inputMode="numeric" aria-label={ariaLabel} value={formatPaymentInput(value)} onChange={event => onChange(parsePaymentInput(event.target.value))} className="min-w-0 flex-1 bg-transparent px-2 text-right text-sm font-semibold tabular-nums outline-none" />
        : <strong className="min-w-0 flex-1 px-2 text-right text-sm font-semibold tabular-nums text-gray-700">{rupiah(value)}</strong>}
    </div>
  );
}

export default function DocumentTotals({ subtotal, discount, total, onDiscountChange, tax, onTaxChange, className = '', ...rest }: DocumentTotalsProps) {
  const showTax = tax !== undefined;
  return (
    <div {...rest} className={`${className} ${showTax ? fourColumns : threeColumns} shadow-[0_2px_7px_rgba(15,23,42,0.2)]`}>
      <div className={cell}>
        <span className={label}>Sub Total</span>
        <strong className={amount}>Rp {rupiah(subtotal)}</strong>
      </div>
      <div className={cell}>
        <div className={`flex items-center gap-1.5 ${label}`}>
          <span>Diskon</span>
          <span className="rounded border border-blue-500 bg-blue-50 px-1 text-[11px] leading-4 text-blue-700">{discountPercent(subtotal, discount)}%</span>
        </div>
        <MoneyField value={discount} ariaLabel="Diskon (Rp)" onChange={onDiscountChange && (next => onDiscountChange(Math.min(subtotal, next)))} />
      </div>
      {showTax && <div className={cell}>
        <span className={label}>Pajak / PPN</span>
        <MoneyField value={tax} ariaLabel="Pajak / PPN (Rp)" onChange={onTaxChange} />
      </div>}
      <div className={cell}>
        <span className={label}>Total</span>
        <strong className={amount}>Rp {rupiah(total)}</strong>
      </div>
    </div>
  );
}
