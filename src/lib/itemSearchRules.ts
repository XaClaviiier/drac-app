export type StockOperator = '=' | '!=' | '>' | '<' | '>=' | '<=';

/** `min` = stok minimum barang tersebut pada cabang aktif. */
export type StockValue = number | 'min';

export interface ItemStockSearch {
  text: string;
  stock?: { operator: StockOperator; value: StockValue };
  stocks?: Array<{ operator: StockOperator; value: StockValue }>;
}

const toStockValue = (raw: string): StockValue => (raw.toLowerCase() === 'min' ? 'min' : Number(raw));

/**
 * Memisahkan pencarian teks dan perintah stok.
 * Format baku: stok=0, stok!=0, stok>0, stok<=1.
 * Alias operator: <> sama dengan !=, => sama dengan >=, =< sama dengan <=.
 * Beberapa kondisi yang dipisahkan koma diterapkan sebagai OR.
 * Kata `min` membandingkan dengan stok minimum barang: <=min, =min, >=min.
 * Alias cepat: =0, >0, <0, 0>, 0<, 1<.
 * Pada alias angka-di-depan, operator tetap dibaca sebagai kondisi stok
 * (contoh 0> sama dengan stok>0), sesuai kebiasaan input pengguna.
 */
export const parseItemStockSearch = (input: string): ItemStockSearch => {
  const normalized = input.trim().replace(/<>/g, '!=').replace(/=>/g, '>=').replace(/=</g, '<=');
  const combined = normalized.match(/(?:^|\s)((?:(?:stok\s*)?(?:<=|>=|!=|=|<|>)\s*(?:-?\d+|min)\s*,\s*)+(?:stok\s*)?(?:<=|>=|!=|=|<|>)\s*(?:-?\d+|min))(?=\s|$)/i);
  if (combined && combined.index !== undefined) {
    const stocks = [...combined[1].matchAll(/(?:stok\s*)?(<=|>=|!=|=|<|>)\s*(-?\d+|min)/gi)]
      .map(match => ({ operator: match[1] as StockOperator, value: toStockValue(match[2]) }));
    const text = `${normalized.slice(0, combined.index)} ${normalized.slice(combined.index + combined[0].length)}`
      .trim()
      .replace(/\s+/g, ' ')
      .toLowerCase();
    return { text, stock: stocks[0], stocks };
  }

  const canonical = normalized.match(/(?:^|\s)(?:stok\s*)?(<=|>=|!=|=|<|>)\s*(-?\d+|min)(?=\s|$)/i);
  const suffix = canonical ? null : normalized.match(/(?:^|\s)(-?\d+)\s*(<=|>=|!=|=|<|>)(?=\s|$)/i);
  const match = canonical || suffix;
  if (!match || match.index === undefined) return { text: normalized.toLowerCase() };

  const operator = (canonical ? match[1] : match[2]) as StockOperator;
  const value = toStockValue(canonical ? match[2] : match[1]);
  const text = `${normalized.slice(0, match.index)} ${normalized.slice(match.index + match[0].length)}`
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
  const stock = { operator, value };
  return { text, stock, stocks: [stock] };
};

const compactPartNumber = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, '');

/** Cocokkan nomor part OEM atau alternatif. Strip, spasi, dan titik diabaikan. */
export const matchesPartNumber = (item: { oemPartNumber?: string; alternatePartNumbers?: string }, query: string) => {
  const needle = compactPartNumber(query);
  return needle.length > 0 && [item.oemPartNumber || '', ...(item.alternatePartNumbers || '').split(/[,;]/)]
    .some(part => compactPartNumber(part).includes(needle));
};

/** `minimum` dipakai bila nilai = `min`. Minimum 0 berarti barang tidak dipantau, jadi tidak cocok. */
export const matchesStockSearch = (stock: number, operator: StockOperator, target: StockValue, minimum = 0) => {
  if (target === 'min' && minimum <= 0) return false;
  const value = target === 'min' ? minimum : target;
  if (operator === '!=') return stock !== value;
  if (operator === '>') return stock > value;
  if (operator === '<') return stock < value;
  if (operator === '>=') return stock >= value;
  if (operator === '<=') return stock <= value;
  return stock === value;
};
