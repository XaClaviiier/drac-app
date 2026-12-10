import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

// Keputusan Owner 2026-12-10: nama modul yang tampil ke pengguna adalah "Order Kerja".
// Singkatan nomor dokumen "WO" tetap boleh. Komentar kode tidak ikut diperiksa.
const files = [];
const walk = dir => {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path);
    else if (/\.(tsx?|mjs)$/.test(name)) files.push(path);
  }
};
walk('src');

test('teks tampilan memakai "Order Kerja", bukan "Work Order" atau "Servis Job"', () => {
  const offenders = [];
  for (const file of files) {
    readFileSync(file, 'utf8').split(/\r?\n/).forEach((line, index) => {
      const code = line.replace(/\/\/.*$/, '').replace(/\/\*.*?\*\//g, '');
      if (/^\s*\*/.test(line)) return;
      if (/work order|servis job/i.test(code)) offenders.push(`${file}:${index + 1}`);
    });
  }
  assert.deepEqual(offenders, []);
});
