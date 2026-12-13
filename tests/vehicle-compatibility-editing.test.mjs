import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';

async function loadBundled(path) {
  const result = await build({ entryPoints: [new URL(path, import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')], bundle: true, write: false, format: 'esm', platform: 'node' });
  return import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);
}

const lib = await loadBundled('../src/lib/vehicleCompatibilityEditing.ts');

const generation = (id, name, yearFrom, yearTo, engineCcs = []) => ({ id, name, isActive: true, yearFrom, yearTo, engineCcs });
const catalog = [
  { id: 'VB-UNI', name: 'Universal', isActive: true, models: [] },
  { id: 'VB-TOY', name: 'Toyota', isActive: true, models: [
    { id: 'VM-AGYA', name: 'Agya', isActive: true, generations: [generation('VG-AGYA-1', 'B100', 2013, 2022, [1000, 1200]), generation('VG-AGYA-2', 'B400', 2023, null, [1200])] },
    { id: 'VM-CALYA', name: 'Calya', isActive: true, generations: [generation('VG-CALYA', 'B400', 2016, null, [1200])] },
    { id: 'VM-86', name: '86', isActive: true, generations: [generation('VG-86', 'ZN6', 2012, 2021, [2000])] },
    { id: 'VM-OLD', name: 'Kijang', isActive: false, generations: [] },
  ] },
  { id: 'VB-DAI', name: 'Daihatsu', isActive: true, models: [
    { id: 'VM-AYLA', name: 'Ayla', isActive: true, generations: [generation('VG-AYLA', 'B100', 2013, 2022, [1000, 1200])] },
  ] },
];
const universal = { brandId: 'VB-UNI', brandName: 'Universal', fitmentStatus: 'Pending' };
const agyaRow = { brandId: 'VB-TOY', brandName: 'Toyota', modelId: 'VM-AGYA', modelName: 'Agya', fitmentStatus: 'Pending' };
const pendingOnly = row => row.fitmentStatus === 'Pending';

test('mode follows the rows: universal only, any specific car, or nothing', () => {
  assert.equal(lib.compatibilityMode([universal]), 'universal');
  assert.equal(lib.compatibilityMode([universal, agyaRow]), 'specific');
  assert.equal(lib.compatibilityMode([]), 'unknown');
  assert.equal(lib.compatibilityMode([], 'specific'), 'specific');
  assert.equal(lib.isUniversalCompatibility({ brandId: 'UNIVERSAL', brandName: 'Universal / Semua Mobil' }), true);
});

test('search offers all generations of a model, each generation and each CC; every word must match', () => {
  const options = lib.buildVehicleSearchOptions(catalog);
  assert.ok(options.some(option => option.key === 'VM-AGYA:all' && option.generation === null));
  assert.ok(!options.some(option => option.key === 'VM-CALYA:all'), 'single-generation models need no "all" option');
  assert.ok(!options.some(option => option.brand.id === 'VB-UNI' || option.model.id === 'VM-OLD'));
  const agya12 = lib.filterVehicleSearchOptions(options, 'agya 1.2').map(option => option.key);
  assert.deepEqual(agya12, ['VG-AGYA-1:1200', 'VG-AGYA-2:1200']);
  assert.deepEqual(lib.filterVehicleSearchOptions(options, '   '), []);
});

test('item name suggests whole model names not yet listed, skipping short or numeric names', () => {
  const names = rows => lib.suggestModelsFromItemName('MGC AGYA 1.2, AYLA 1.2, CALYA 1.2 TOYOTA 86', catalog, rows).map(({ model }) => model.name);
  assert.deepEqual(names([]), ['Agya', 'Calya', 'Ayla']);
  assert.deepEqual(names([agyaRow]), ['Calya', 'Ayla']);
  assert.deepEqual(lib.suggestModelsFromItemName('KOMPRESOR AGYAX', catalog, []), []);
});

test('adding a specific car drops a removable Universal row and never duplicates a vehicle', () => {
  const merged = lib.mergeCompatibilities([universal], [agyaRow, { ...agyaRow, fitmentStatus: 'Verified' }], pendingOnly);
  assert.deepEqual(merged, [agyaRow]);
  const lockedUniversal = { ...universal, fitmentStatus: 'Verified' };
  assert.deepEqual(lib.mergeCompatibilities([lockedUniversal], [agyaRow], pendingOnly), [lockedUniversal, agyaRow]);
});

test('a model-level row keeps the model but no generation or CC', () => {
  const row = lib.compatibilityFromSearchOption({ brand: catalog[1], model: catalog[1].models[0], generation: null, engineCc: 1200 });
  assert.equal(row.modelId, 'VM-AGYA');
  assert.equal(row.generationId, undefined);
  assert.equal(row.engineCc, null);
  assert.equal(row.fitmentStatus, 'Pending');
});

test('copying takes specific, non-rejected cars and resets them to Perlu Verifikasi', () => {
  const sources = [
    { id: 'I1', code: '100001', name: 'MGC AGYA', vehicleCompatibilities: [universal, { ...agyaRow, fitmentStatus: 'Verified', source: 'katalog', notes: 'x' }, { ...agyaRow, modelId: 'VM-CALYA', fitmentStatus: 'Rejected' }] },
    { id: 'I2', code: '100002', name: 'FREON', vehicleCompatibilities: [universal] },
  ];
  const results = lib.filterCopySources(sources, '');
  assert.deepEqual(results.map(({ source }) => source.id), ['I1']);
  assert.deepEqual(results[0].rows, [{ ...agyaRow, fitmentStatus: 'Pending', source: null, notes: null }]);
  assert.deepEqual(lib.filterCopySources(sources, 'mgc 100001').length, 1);
  assert.deepEqual(lib.filterCopySources(sources, 'avanza').length, 0);
});

test('edit mengganti satu baris dan menolak kendaraan yang sudah ada di baris lain', () => {
  const jazz = { brandId: 'H', modelId: 'J', engineCc: null, fitmentStatus: 'Pending' };
  const agya = { brandId: 'T', modelId: 'A', engineCc: null, fitmentStatus: 'Pending' };
  const edited = { ...agya, variant: 'G' };
  assert.deepEqual(lib.replaceCompatibility([jazz, agya], 1, edited), [jazz, edited]);
  assert.deepEqual(lib.replaceCompatibility([jazz, agya], 0, { ...jazz, notes: 'soket 4 pin' }), [{ ...jazz, notes: 'soket 4 pin' }, agya]);
  assert.equal(lib.replaceCompatibility([jazz, agya], 1, { ...jazz }), null);
});

test('rentang tahun hasil edit diperiksa', () => {
  assert.equal(lib.compatibilityYearError(2014, null, 2026), '');
  assert.equal(lib.compatibilityYearError(null, null, 2026), '');
  assert.match(lib.compatibilityYearError(2018, 2014, 2026), /akhir/);
  assert.match(lib.compatibilityYearError(18, null, 2026), /1900/);
  assert.match(lib.compatibilityYearError(2014, 2030, 2026), /2028/);
});

test('CC bisa dipilih tanpa generasi: gabungan CC generasi aktif, dan server memeriksanya per model', async () => {
  const fs = (await import('node:fs')).default;
  const { build } = await import('esbuild');
  const out = await build({ entryPoints: ['src/lib/vehicleCompatibilityEditing.ts'], bundle: true, write: false, format: 'esm', platform: 'node' });
  const { modelEngineCcs, engineCcOptions } = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString('base64')}`);
  const model = { generations: [
    { id: 'g1', isActive: true, engineCcs: [1200, 1000] },
    { id: 'g2', isActive: true, engineCcs: [1200] },
    { id: 'g3', isActive: false, engineCcs: [1500] },
  ] };
  assert.equal(JSON.stringify(modelEngineCcs(model, '')), '[1000,1200]');
  assert.equal(JSON.stringify(modelEngineCcs(model, 'g2')), '[1200]');
  assert.equal(modelEngineCcs(undefined, '').length, 0);
  assert.equal(JSON.stringify(engineCcOptions(undefined, '', null)), '[1000,1200,1300,1500,1800,2000,2400,2500]');
  assert.ok(engineCcOptions({ generations: [{ id: 'g', isActive: true, engineCcs: [1197] }] }, '', 998).includes(1197));
  assert.ok(engineCcOptions(undefined, '', 998).includes(998));
  const endpoint = fs.readFileSync('api/endpoints/items.php', 'utf8');
  assert.ok(!endpoint.includes('vehicle_generation_engines'));
  assert.ok(endpoint.includes("$engineCc > 10000"));
  assert.ok(!endpoint.includes('Pilih generasi kendaraan sebelum CC'));
});

test('mobil kembar ikut ditambah dan tampil satu baris', async () => {
  const { build } = await import('esbuild');
  const out = await build({ entryPoints: ['src/lib/vehicleCompatibilityEditing.ts'], bundle: true, write: false, format: 'esm', platform: 'node' });
  const { withTwins, groupTwinRows, twinCompatibility } = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString('base64')}`);
  const catalog = [
    { id: 'T', name: 'Toyota', isActive: true, models: [{ id: 'agya', name: 'Agya', isActive: true, generations: [] }] },
    { id: 'D', name: 'Daihatsu', isActive: true, models: [{ id: 'ayla', name: 'Ayla', isActive: true, generations: [] }] },
  ];
  const agya = { brandId: 'T', brandName: 'Toyota', modelId: 'agya', modelName: 'Agya', generationId: 'g1', engineCc: 1000, fitmentStatus: 'Pending' };
  const rows = withTwins([agya], [], catalog);
  assert.equal(rows.length, 2);
  assert.equal(rows[1].modelName, 'Ayla');
  assert.equal(rows[1].generationId, undefined);
  assert.equal(JSON.stringify(groupTwinRows(rows, catalog)), '[[0,1]]');
  assert.equal(withTwins([agya], [rows[1]], catalog).length, 1);
  assert.equal(JSON.stringify(groupTwinRows([rows[0], { ...rows[1], notes: 'beda' }], catalog)), '[[0],[1]]');
  assert.equal(twinCompatibility({ brandId: 'T', modelId: 'x', modelName: 'Jazz' }, catalog), null);
});

test('entri model kembar di merek yang salah diabaikan', async () => {
  const { build } = await import('esbuild');
  const out = await build({ entryPoints: ['src/lib/vehicleCompatibilityEditing.ts'], bundle: true, write: false, format: 'esm', platform: 'node' });
  const { suggestModelsFromItemName, twinCompatibility, buildVehicleSearchOptions } = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString('base64')}`);
  const model = (id, name) => ({ id, name, isActive: true, generations: [{ id: id + 'g', name: 'G', isActive: true, engineCcs: [] }] });
  const catalog = [
    { id: 'A', name: 'Agya', isActive: true, models: [model('aa', 'Agya')] },
    { id: 'T', name: 'Toyota', isActive: true, models: [model('ta', 'Agya'), model('tt', 'Terios'), model('tr', 'Rush')] },
    { id: 'D', name: 'Daihatsu', isActive: true, models: [model('dt', 'Terios')] },
  ];
  const names = suggestModelsFromItemName('MGC AGYA RUSH TERIOS', catalog, []).map(row => row.brand.name + ' ' + row.model.name).sort();
  assert.equal(names.join(', '), 'Daihatsu Terios, Toyota Agya, Toyota Rush');
  assert.equal(twinCompatibility({ brandId: 'T', modelId: 'tr', modelName: 'Rush' }, catalog).modelId, 'dt');
  assert.equal(buildVehicleSearchOptions(catalog).some(option => option.model.id === 'aa' || option.model.id === 'tt'), false);
});

test('register kendaraan: CC bisa dipilih tanpa generasi, generasi yang punya daftar CC tetap membatasi', async () => {
  const fs = (await import('node:fs')).default;
  const { build } = await import('esbuild');
  const out = await build({ entryPoints: ['src/lib/vehicleCompatibilityEditing.ts'], bundle: true, write: false, format: 'esm', platform: 'node' });
  const { vehicleCcOptions, STANDARD_ENGINE_CCS } = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString('base64')}`);
  const model = { generations: [
    { id: 'g1', isActive: true, engineCcs: [1197] },
    { id: 'kosong', isActive: true, engineCcs: [] },
  ] };
  assert.deepEqual([...vehicleCcOptions(model, 'g1')], [1197]);
  assert.ok(STANDARD_ENGINE_CCS.every(cc => vehicleCcOptions(model, '').includes(cc)));
  assert.ok(vehicleCcOptions(model, '').includes(1197));
  assert.ok(vehicleCcOptions(model, 'kosong').includes(1500));
  assert.ok(vehicleCcOptions(undefined, '', 998).includes(998));

  for (const file of ['src/pages/VehicleRegister.tsx', 'src/components/VehiclePicker.tsx']) {
    const source = fs.readFileSync(file, 'utf8');
    assert.ok(source.includes('vehicleCcOptions('), file);
    assert.ok(!source.includes('disabled={!selectedGeneration}'), file);
  }
  const vehicles = fs.readFileSync('api/endpoints/vehicles.php', 'utf8');
  const readCc = vehicles.indexOf("$engineCc=(int)($data['engineCc']??0) ?: null;");
  assert.ok(readCc > 0 && readCc < vehicles.indexOf("!empty($data['generationId'])"), 'CC dibaca walau generasi kosong');
  const catalog = fs.readFileSync('api/endpoints/vehicle-catalog.php', 'utf8');
  assert.ok(catalog.includes(': "engine_cc") . " WHERE generation_id=?"'), 'generasi tanpa daftar CC tidak menghapus CC kendaraan');
});
