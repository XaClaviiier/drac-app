import { readdirSync, readFileSync } from 'node:fs';

const srcRoot = new URL('../../src/', import.meta.url);

/**
 * Gabungan sumber halaman Work Order: WorkOrders.tsx ditambah komponen yang
 * diekstrak ke src/pages/work-orders/. Test kontrak teks memakai ini supaya
 * tidak bergantung pada file mana tempat sebuah dialog tinggal.
 */
export function readWorkOrderSources() {
  const parts = [readFileSync(new URL('pages/WorkOrders.tsx', srcRoot), 'utf8')];
  const dir = new URL('pages/work-orders/', srcRoot);
  for (const name of readdirSync(dir).filter(file => file.endsWith('.tsx')).sort()) {
    parts.push(readFileSync(new URL(name, dir), 'utf8'));
  }
  return parts.join('\n');
}
