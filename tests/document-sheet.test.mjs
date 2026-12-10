import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { readWorkOrderSources } from './helpers/work-order-sources.mjs';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const count = (text, pattern) => (text.match(pattern) || []).length;
const RAIL = '[&>button:first-child]:mb-1.5 [&>div]:mt-1.5';

test('lembar dokumen WO dan Faktur memakai satu komponen DocumentSheet', () => {
  const sheet = read('src/components/document/DocumentSheet.tsx');
  const workOrders = read('src/pages/WorkOrders.tsx');
  const invoice = read('src/pages/SalesInvoice.tsx');

  assert.match(sheet, /lg:ml-10 lg:border lg:border-gray-400 lg:bg-white lg:shadow-\[0_2px_7px_rgba\(15,23,42,0\.18\)\]/);
  assert.match(sheet, /<AccurateDocumentSideTabs \{\.\.\.tabs\} \/>/);

  assert.equal(count(workOrders, /<DocumentSheet\b/g), 1);
  assert.equal(count(invoice, /<DocumentSheet\b/g), 2);
  assert.match(workOrders, /<DocumentSheet\s+data-wo-document-shell[^\n]*tabs=\{\{ active: documentTab, onChange: setDocumentTab, showMobileLabels: true \}\}/);
  assert.match(invoice, /<DocumentSheet\s+as="section"\s+data-invoice-document-shell[^\n]*ariaLabel: 'Bagian dokumen Faktur Penjualan'/);
  assert.match(invoice, /<DocumentSheet\s+data-invoice-view-document-shell[^\n]*ariaLabel: 'Bagian detail Faktur Penjualan'/);
  for (const page of [workOrders, invoice]) {
    assert.doesNotMatch(page, /<AccurateDocumentSideTabs\b/, 'tab samping dirender lewat DocumentSheet');
    assert.doesNotMatch(page, /lg:ml-10 lg:border lg:border-gray-400/, 'kelas lembar tidak disalin di halaman');
  }
});

test('posisi rail aksi dokumen memakai ui.documentRail', () => {
  const standards = read('src/components/ui/interfaceStandards.ts');
  assert.match(standards, /documentRail: 'absolute bottom-4 right-4 top-4 z-50 hidden gap-1\.5 lg:flex \[&>button:first-child\]:mb-1\.5 \[&>div\]:mt-1\.5'/);
  for (const path of ['src/pages/WorkOrders.tsx', 'src/pages/SalesInvoice.tsx', 'src/pages/ItemsAndServices.tsx']) {
    // Markup WO tersebar di WorkOrders.tsx dan src/pages/work-orders/.
    const page = path === 'src/pages/WorkOrders.tsx' ? readWorkOrderSources() : read(path);
    assert.ok(!page.includes(RAIL), `${path} masih menyalin kelas rail`);
    assert.match(page, /className=\{ui\.documentRail\}/);
  }
});

test('DocumentSheet merender atribut data, tab samping, lalu isi', async () => {
  const { buildSync } = await import('esbuild');
  const { createElement } = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const entry = new URL('../src/components/document/DocumentSheet.tsx', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
  const bundle = buildSync({ entryPoints: [entry], bundle: true, write: false, format: 'esm', platform: 'node', jsx: 'automatic', external: ['react', 'react/jsx-runtime', 'lucide-react'] });
  let code = bundle.outputFiles[0].text;
  for (const name of ['react/jsx-runtime', 'lucide-react']) code = code.replaceAll(`from "${name}"`, `from ${JSON.stringify(import.meta.resolve(name))}`);
  const { default: DocumentSheet } = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);

  const html = renderToStaticMarkup(createElement(DocumentSheet, {
    as: 'section', 'data-x-shell': '', className: 'min-h-[320px]',
    tabs: { active: 'info', onChange: () => {}, ariaLabel: 'Bagian uji', visibleTabs: ['details', 'info'] },
  }, createElement('p', null, 'ISI')));
  assert.match(html, /^<section data-x-shell="" class="relative min-h-\[320px\] bg-white /);
  assert.match(html, /aria-label="Bagian uji"/);
  assert.equal(count(html, /aria-pressed=/g), 2);
  assert.match(html, /aria-label="Info lainnya" aria-pressed="true"/);
  assert.ok(html.indexOf('Bagian uji') < html.indexOf('ISI'), 'tab samping sebelum isi');
});
