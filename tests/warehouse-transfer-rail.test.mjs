import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const page = readFileSync(new URL('../src/pages/WarehouseTransfersWorkspace.tsx', import.meta.url), 'utf8');

test('Transfer Gudang: ikon Simpan langsung mengirim, Simpan Draf lewat panah', () => {
  assert.match(page, /newShipment \? \(\) => send\('send'\)/);
  assert.match(page, /label: RAIL_SAVE_DRAFT_LABEL, onSelect: \(\) => void runMutation\(\(\) => send\('draft'\)\)/);
  assert.match(page, /options: saveOptions/);
  assert.doesNotMatch(page, /primaryTitle = [^;]*'Simpan Draft'/);
  // Kirim Barang kini aksi utama, tidak lagi diulang di menu Lain-lain.
  assert.doesNotMatch(page, /label: 'Kirim Barang'/);
});

test('Transfer Gudang: draf di gudang asal dikirim lewat ikon Simpan', () => {
  assert.match(page, /canSendDraft \? \(\) => sendDraft\(selectedTransfer!\)/);
  assert.match(page, /canSendDraft \? 'Kirim Barang'/);
});

test('Transfer Gudang mobile: Simpan Draf ada di menu ••• untuk pengiriman baru', () => {
  assert.match(page, /\{newShipment && <button className="lg:hidden"[^\n]*send\('draft'\)[^\n]*>Simpan Draf<\/button>\}/);
});
