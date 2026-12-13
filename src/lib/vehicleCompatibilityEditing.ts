import type { ItemVehicleCompatibility } from '../types';

export type VehicleCatalogGenerationOption = { id: string; name: string; isActive: boolean; engineCcs: number[]; yearFrom?: number | null; yearTo?: number | null };
export type VehicleCatalogModelOption = { id: string; name: string; isActive: boolean; generations: VehicleCatalogGenerationOption[] };
export type VehicleCatalogBrandOption = { id: string; name: string; isActive: boolean; models: VehicleCatalogModelOption[] };

/** Semua mobil, mobil tertentu, atau belum ada data kecocokan. */
export type CompatibilityMode = 'universal' | 'specific' | 'unknown';

/** Satu baris hasil cari: satu model (semua generasi), satu generasi, atau satu generasi dengan CC tertentu. */
export type VehicleSearchOption = {
  key: string;
  brand: VehicleCatalogBrandOption;
  model: VehicleCatalogModelOption;
  generation: VehicleCatalogGenerationOption | null;
  engineCc: number | null;
};

export type CompatibilityCopySource = { id: string; code: string; name: string; vehicleCompatibilities?: ItemVehicleCompatibility[] };

const upper = (value?: string | null) => (value || '').trim().toLocaleUpperCase('id-ID');
const words = (value?: string | null) => upper(value).split(/[^A-Z0-9]+/).filter(Boolean);

export const isUniversalBrand = (brand: Pick<VehicleCatalogBrandOption, 'id' | 'name'>) =>
  upper(brand.id) === 'UNIVERSAL' || upper(brand.name).includes('UNIVERSAL');

export const isUniversalCompatibility = (row: ItemVehicleCompatibility) =>
  !row.modelId && (upper(row.brandId) === 'UNIVERSAL' || upper(row.brandName) === 'UNIVERSAL');

/** Kunci kendaraan tanpa status, sumber, dan catatan: satu kendaraan tidak boleh tercatat dua kali. */
export const compatibilityVehicleKey = (row: ItemVehicleCompatibility) => [
  row.brandId, row.modelId || '', row.generationId || '', row.yearFrom || '', row.yearTo || '', row.engineCc || '',
  row.engineType || '', row.engineCode || '', row.variant || '', row.transmission || '', row.hvacType || '',
].join('|');

export const compatibilityMode = (rows: ItemVehicleCompatibility[], emptyIntent: CompatibilityMode = 'unknown'): CompatibilityMode => {
  if (rows.some(row => !isUniversalCompatibility(row))) return 'specific';
  if (rows.length) return 'universal';
  return emptyIntent === 'specific' ? 'specific' : 'unknown';
};

export const universalCompatibilityRow = (brand: VehicleCatalogBrandOption): ItemVehicleCompatibility => ({
  brandId: brand.id, brandName: brand.name, modelId: undefined, generationId: undefined, fitmentStatus: 'Pending',
});

export const compatibilityFromSearchOption = (option: Pick<VehicleSearchOption, 'brand' | 'model' | 'generation' | 'engineCc'>): ItemVehicleCompatibility => ({
  brandId: option.brand.id, brandName: option.brand.name,
  modelId: option.model.id, modelName: option.model.name,
  generationId: option.generation?.id || undefined, generationName: option.generation?.name || undefined,
  yearFrom: option.generation?.yearFrom || null, yearTo: option.generation?.yearTo || null,
  engineCc: option.generation ? option.engineCc : null,
  engineType: null, engineCode: null, variant: null, transmission: null, hvacType: null,
  fitmentStatus: 'Pending', source: null, notes: null,
});

/** Merek resmi model kembar. Entri yang sama di merek lain (mis. "Toyota Terios") diabaikan. */
const TWIN_BRANDS: Record<string, string> = { AGYA: 'TOYOTA', CALYA: 'TOYOTA', AVANZA: 'TOYOTA', RUSH: 'TOYOTA', AYLA: 'DAIHATSU', SIGRA: 'DAIHATSU', XENIA: 'DAIHATSU', TERIOS: 'DAIHATSU' };

const isStrayModel = (brand: VehicleCatalogBrandOption, model: VehicleCatalogModelOption, catalog: VehicleCatalogBrandOption[]) => {
  const owner = TWIN_BRANDS[upper(model.name)];
  return Boolean(owner) && upper(brand.name) !== owner
    && catalog.some(other => other.isActive && upper(other.name) === owner && other.models.some(item => item.isActive && upper(item.name) === upper(model.name)));
};

export function buildVehicleSearchOptions(catalog: VehicleCatalogBrandOption[]): VehicleSearchOption[] {
  return catalog.filter(brand => brand.isActive && !isUniversalBrand(brand)).flatMap(brand => brand.models.filter(model => model.isActive && !isStrayModel(brand, model, catalog)).flatMap(model => {
    const generations = model.generations.filter(generation => generation.isActive);
    return [
      // Pilihan "semua generasi" hanya berguna bila model punya lebih dari satu generasi.
      ...(generations.length > 1 ? [{ key: `${model.id}:all`, brand, model, generation: null, engineCc: null }] : []),
      ...generations.flatMap(generation => [
        { key: `${generation.id}:all`, brand, model, generation, engineCc: null as number | null },
        ...(generation.engineCcs || []).map(engineCc => ({ key: `${generation.id}:${engineCc}`, brand, model, generation, engineCc })),
      ]),
    ];
  }));
}

const optionHaystack = (option: VehicleSearchOption) => upper([
  option.brand.name, option.model.name, option.generation?.name || 'semua generasi',
  option.generation?.yearFrom || '', option.generation?.yearTo || '',
  // CC dicari sebagai 1200, 1200 CC, dan 1.2 seperti tertulis di nama barang.
  option.engineCc ? `${option.engineCc} ${option.engineCc}CC ${(option.engineCc / 1000).toFixed(1)}` : '',
].join(' '));

/** Setiap kata yang diketik harus ada di merek, model, generasi, tahun, atau CC. */
export function filterVehicleSearchOptions(options: VehicleSearchOption[], query: string, limit = 30): VehicleSearchOption[] {
  const terms = upper(query).split(/\s+/).filter(Boolean);
  if (!terms.length) return [];
  return options.filter(option => {
    const haystack = optionHaystack(option);
    return terms.every(term => haystack.includes(term));
  }).slice(0, limit);
}

/** Model yang namanya tertulis utuh di nama barang dan belum ada di daftar kecocokan. */
export function suggestModelsFromItemName(itemName: string, catalog: VehicleCatalogBrandOption[], rows: ItemVehicleCompatibility[]) {
  const nameWords = words(itemName);
  if (!nameWords.length) return [];
  const usedModels = new Set(rows.map(row => row.modelId).filter(Boolean));
  const containsSequence = (sequence: string[]) => nameWords.some((_, start) => sequence.every((word, offset) => nameWords[start + offset] === word));
  return catalog.filter(brand => brand.isActive && !isUniversalBrand(brand)).flatMap(brand => brand.models
    .filter(model => {
      if (!model.isActive || usedModels.has(model.id) || isStrayModel(brand, model, catalog)) return false;
      const modelWords = words(model.name);
      // Nama model pendek atau angka saja (misalnya "86") terlalu mudah salah tebak.
      if (!modelWords.length || modelWords.join('').length < 3 || modelWords.every(word => /^\d+$/.test(word))) return false;
      return containsSequence(modelWords);
    })
    .map(model => ({ brand, model })));
}

/** Tambah baris tanpa duplikat. Universal yang masih bisa dihapus dibuang karena bertentangan dengan mobil tertentu. */
export function mergeCompatibilities(
  current: ItemVehicleCompatibility[],
  additions: ItemVehicleCompatibility[],
  isRemovable: (row: ItemVehicleCompatibility) => boolean,
): ItemVehicleCompatibility[] {
  const next = current.filter(row => !(isUniversalCompatibility(row) && isRemovable(row)));
  const keys = new Set(next.map(compatibilityVehicleKey));
  for (const row of additions) {
    const key = compatibilityVehicleKey(row);
    if (keys.has(key)) continue;
    keys.add(key);
    next.push(row);
  }
  return next;
}

/** Baris yang layak disalin dari barang lain: mobil tertentu yang tidak ditolak, dengan status kembali Perlu Verifikasi. */
export const copyableCompatibilities = (rows: ItemVehicleCompatibility[] = []): ItemVehicleCompatibility[] => rows
  .filter(row => !isUniversalCompatibility(row) && row.fitmentStatus !== 'Rejected')
  .map(row => ({ ...row, fitmentStatus: 'Pending', source: null, notes: null }));

export function filterCopySources(sources: CompatibilityCopySource[], query: string, limit = 20) {
  const terms = upper(query).split(/\s+/).filter(Boolean);
  return sources
    .map(source => ({ source, rows: copyableCompatibilities(source.vehicleCompatibilities) }))
    .filter(({ source, rows }) => rows.length && terms.every(term => upper(`${source.code} ${source.name}`).includes(term)))
    .slice(0, limit);
}

/** Ganti satu baris hasil edit. Null bila kendaraan yang sama sudah ada di baris lain. */
export function replaceCompatibility(current: ItemVehicleCompatibility[], index: number, row: ItemVehicleCompatibility) {
  const key = compatibilityVehicleKey(row);
  if (current.some((existing, position) => position !== index && compatibilityVehicleKey(existing) === key)) return null;
  return current.map((existing, position) => position === index ? row : existing);
}

/** CC satu generasi; tanpa generasi, gabungan CC semua generasi aktif model itu. */
export const modelEngineCcs = (model: { generations?: VehicleCatalogGenerationOption[] } | undefined, generationId: string): number[] => [...new Set((model?.generations || [])
  .filter(generation => generationId ? generation.id === generationId : generation.isActive)
  .flatMap(generation => generation.engineCcs || []))].sort((a, b) => a - b);

/** CC yang umum di bengkel, selalu bisa dipilih walau belum tercatat di Master Kendaraan. */
export const STANDARD_ENGINE_CCS = [1000, 1200, 1300, 1500, 1800, 2000, 2400, 2500];

export const engineCcOptions = (model: { generations?: VehicleCatalogGenerationOption[] } | undefined, generationId: string, current?: number | null): number[] =>
  [...new Set([...STANDARD_ENGINE_CCS, ...modelEngineCcs(model, generationId), ...(current ? [current] : [])])].sort((a, b) => a - b);

/** Pilihan CC saat mendaftarkan kendaraan: daftar CC generasi membatasi; tanpa daftar, CC umum dan CC katalog. */
export const vehicleCcOptions = (model: { generations?: VehicleCatalogGenerationOption[] } | undefined, generationId: string, current?: number | null): number[] => {
  const listed = model?.generations?.find(generation => generation.id === generationId)?.engineCcs;
  return listed?.length ? listed : engineCcOptions(model, '', current);
};

/** Mobil kembar Toyota-Daihatsu: kecocokan satu berlaku juga untuk kembarannya. */
const TWIN_MODELS = [['AGYA', 'AYLA'], ['CALYA', 'SIGRA'], ['AVANZA', 'XENIA'], ['RUSH', 'TERIOS']];

/** Baris yang sama untuk kembarannya, atau null. Generasi dilepas karena tiap model punya generasi sendiri. */
export function twinCompatibility(row: ItemVehicleCompatibility, catalog: VehicleCatalogBrandOption[]): ItemVehicleCompatibility | null {
  const name = upper(row.modelName);
  const pair = TWIN_MODELS.find(models => models.includes(name));
  if (!row.modelId || !pair) return null;
  const twinName = pair[0] === name ? pair[1] : pair[0];
  for (const brand of catalog.filter(item => item.isActive)) {
    const model = brand.models.find(item => item.isActive && upper(item.name) === twinName && !isStrayModel(brand, item, catalog));
    if (model) return { ...row, brandId: brand.id, brandName: brand.name, modelId: model.id, modelName: model.name, generationId: undefined, generationName: undefined };
  }
  return null;
}

/** Tambahan beserta kembarannya, kecuali kembaran itu sudah tercatat dengan CC yang sama. */
export function withTwins(additions: ItemVehicleCompatibility[], current: ItemVehicleCompatibility[], catalog: VehicleCatalogBrandOption[]): ItemVehicleCompatibility[] {
  const result = [...additions];
  for (const row of additions) {
    const twin = twinCompatibility(row, catalog);
    if (twin && ![...current, ...result].some(item => item.modelId === twin.modelId && (item.engineCc || 0) === (twin.engineCc || 0))) result.push(twin);
  }
  return result;
}

const twinSignature = (row: ItemVehicleCompatibility) => [
  row.modelId, row.yearFrom || '', row.yearTo || '', row.engineCc || '', row.engineType || '', row.engineCode || '', row.variant || '',
  row.transmission || '', row.hvacType || '', row.fitmentStatus || 'Pending', row.source || '', row.notes || '',
].join('|');

/** Posisi baris kembaran yang isinya sama persis, atau -1. */
export function twinIndex(rows: ItemVehicleCompatibility[], index: number, catalog: VehicleCatalogBrandOption[]): number {
  const twin = rows[index] ? twinCompatibility(rows[index], catalog) : null;
  if (!twin) return -1;
  const signature = twinSignature(twin);
  return rows.findIndex((row, position) => position !== index && twinSignature(row) === signature);
}

/** Kembar yang isinya sama ditampilkan sebagai satu baris daftar. */
export function groupTwinRows(rows: ItemVehicleCompatibility[], catalog: VehicleCatalogBrandOption[]): number[][] {
  const used = new Set<number>();
  return rows.flatMap((_, index) => {
    if (used.has(index)) return [];
    const twin = twinIndex(rows, index, catalog);
    const group = twin > index && !used.has(twin) ? [index, twin] : [index];
    group.forEach(position => used.add(position));
    return [group];
  });
}

/** Batas tahun sama dengan pemeriksaan server. */
export function compatibilityYearError(yearFrom: number | null, yearTo: number | null, currentYear: number): string {
  const latest = currentYear + 2;
  if ([yearFrom, yearTo].some(year => year !== null && (year < 1900 || year > latest))) return `Tahun harus antara 1900 dan ${latest}.`;
  if (yearFrom !== null && yearTo !== null && yearTo < yearFrom) return 'Tahun akhir tidak boleh sebelum tahun mulai.';
  return '';
}
