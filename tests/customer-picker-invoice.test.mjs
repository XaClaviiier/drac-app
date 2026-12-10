import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { transformSync } from 'esbuild';
import { readWorkOrderSources } from './helpers/work-order-sources.mjs';

const source = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

test('pencarian pelanggan baku mengikat kendaraan pada WO dan Faktur Penjualan', () => {
  const picker = source('src/components/CustomerPicker.tsx');
  const workOrders = source('src/pages/WorkOrders.tsx');
  const invoices = source('src/pages/SalesInvoice.tsx');

  assert.match(picker, /onVehicleSelect\?\.\(vehicle\.id\)/);
  assert.match(picker, /formatPlateNumber\(vehicle\.plateNumber\)/);
  assert.match(picker, /\[\{vehicleLabel\}\]/);
  assert.doesNotMatch(picker, /Belum ada kendaraan|NA#/);
  assert.match(readWorkOrderSources(), /<CustomerPicker[\s\S]*?onVehicleSelect=\{handleVehicleSelect\}/);
  assert.match(invoices, /<CustomerPicker[\s\S]*?onVehicleSelect=\{handleVehicleSelect\}/);
});

test('WO baru langsung aktif untuk penambahan layanan setelah register', () => {
  const context = source('src/context/AppContext.tsx');
  const workOrders = source('src/pages/WorkOrders.tsx');

  assert.match(context, /setData\(prev => \(\{[\s\S]*?workOrders: prev\.workOrders\.some/);
  assert.match(context, /void refreshData\(\);[\s\S]*?return savedWorkOrder/);
  assert.doesNotMatch(context, /await refreshData\(\);\s*return savedWorkOrder/);
  assert.match(workOrders, /setEditingWO\(created\);[\s\S]*?Tambahkan layanan lalu simpan/);
});

test('company and active contact searches resolve the same account and preserve the selected vehicle', async () => {
  const { code } = transformSync(source('src/lib/customerSearch.ts'), { loader: 'ts', format: 'esm' });
  const { searchCustomerVehicles } = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));
  const account = { id: 'az', customerCode: 'PLG-138', name: 'IMRAN', companyName: 'AZKO', phone: '', primaryContactId: 'p1' };
  const personal = { id: 'pr', customerCode: 'PLG-139', name: 'RATNA', phone: '' };
  const contacts = [
    { id: 'p1', customerId: 'az', name: 'IMRAN', phone: '', isActive: true },
    { id: 'p2', customerId: 'az', name: 'DINA', phone: '0812-3456', isActive: true },
    { id: 'p3', customerId: 'az', name: 'NONAKTIF', phone: '', isActive: false },
  ];
  const vehicles = [{ id: 'v1', customerRefId: 'az', plateNumber: 'DD 1234 AB' }];
  const find = query => searchCustomerVehicles([personal, account], contacts, vehicles, query);
  for (const query of ['azko', 'imran', 'dina', '08123456', 'PLG-138', 'DD1234AB']) {
    assert.deepEqual(find(query).map(row => [row.customer.id, row.vehicle.id]), [['az', 'v1']]);
  }
  assert.equal(find('08123456')[0].contact.id, 'p2');
  assert.equal(find('azko')[0].contact.id, 'p1');
  assert.deepEqual(find('nonaktif'), []);
  assert.equal(find('ratna')[0].vehicle, null);
});
