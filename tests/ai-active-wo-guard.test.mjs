import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const assistant = readFileSync(new URL('../src/pages/AIAssistant.tsx', import.meta.url), 'utf8');

test('kartu konfirmasi WO AI memblokir kendaraan yang masih punya WO aktif', () => {
  assert.match(assistant, /const pendingActiveWO = pendingAction\?\.action === 'create_wo'/);
  assert.match(assistant, /findActiveWoByPlate\(String\(pendingAction\.plateNumber \|\| ''\)\)/);
  assert.match(assistant, /disabled=\{busy \|\| !!pendingActiveWO \|\|/);
  assert.match(assistant, /Buka \{pendingActiveWO\.woNumber\}/);
});

test('gagal membuat WO memuat ulang data agar WO aktif terbaru terdeteksi', () => {
  assert.match(assistant, /if \(pendingAction\.action === 'create_wo'\) void refreshData\(\);/);
});
