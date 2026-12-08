import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const layout = fs.readFileSync(new URL('../src/components/Layout.tsx', import.meta.url), 'utf8');
const app = fs.readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
const shareButton = fs.readFileSync(new URL('../src/components/ReceiptShareButton.tsx', import.meta.url), 'utf8');

test('menu Persediaan opens Permintaan Barang with the request:view permission', () => {
  assert.match(layout, /\{ label: "Permintaan Barang", path: "\/requests", icon: FilePlus2, perm: "request:view", tone: "green" \}/);
  assert.doesNotMatch(layout, /\{ label: "Permintaan Barang", icon: FilePlus2, tone: "green" \}/, 'the placeholder entry without a path is gone');
});

test('tab titles exist for the request pages and the reorder report', () => {
  assert.match(layout, /"\/requests": "Permintaan Barang"/);
  assert.match(layout, /"\/reports\/stock-reorder": "Stok Kurang \/ Perlu Dipesan"/);
  assert.match(layout, /location\.pathname\.startsWith\("\/requests\/"\)/, 'detail page has its own title');
  assert.match(layout, /path\.startsWith\("\/requests\/"\) \? "\/requests"/, 'detail shares the list workspace tab');
});

test('request routes are guarded by request:view', () => {
  assert.match(app, /path="requests" element=\{protectedPage\('request:view', <PurchaseRequests \/>\)\}/);
  assert.match(app, /path="requests\/:id" element=\{protectedPage\('request:view', <PurchaseRequestDetail \/>\)\}/);
});

test('the share dialog can be reused for other documents than goods receipts', () => {
  assert.match(shareButton, /subject = 'Penerimaan Barang'/);
  assert.match(shareButton, /navigator\.share\(\{ title: subject, text \}\)/);
  assert.doesNotMatch(shareButton, /<h2[^>]*>Bagikan Penerimaan Barang<\/h2>/);
});
