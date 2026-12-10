/** Operasi murni untuk draf template keluhan di editor WO. */

export const addComplaintTemplate = (draft: string[], value: string): { draft: string[]; error?: string } => {
  const trimmed = value.trim();
  if (!trimmed) return { draft };
  if (draft.some(template => template.trim().toLowerCase() === trimmed.toLowerCase())) {
    return { draft, error: `Template "${trimmed}" sudah ada.` };
  }
  return { draft: [...draft, trimmed] };
};

export const updateComplaintTemplate = (draft: string[], index: number, value: string): string[] =>
  draft.map((template, currentIndex) => (currentIndex === index ? value : template));

export const deleteComplaintTemplate = (draft: string[], index: number): string[] =>
  draft.filter((_, currentIndex) => currentIndex !== index);

/** Bersihkan spasi dan buang yang kosong; bila habis, kembali ke daftar bawaan. */
export const finalizeComplaintTemplates = (draft: string[], defaults: readonly string[]): string[] => {
  const cleaned = draft.map(template => template.trim()).filter(Boolean);
  return cleaned.length > 0 ? cleaned : [...defaults];
};

export const COMPLAINT_TEMPLATE_KEY = 'dokterac_complaint_templates';
export const COMPLAINT_TEMPLATE_VERSION_KEY = 'dokterac_complaint_templates_version';
/** Naikkan bila daftar bawaan berubah: daftar tersimpan dengan versi lain diganti bawaan baru. */
export const COMPLAINT_TEMPLATE_VERSION = '2';

type TemplateStorage = Pick<Storage, 'getItem' | 'setItem'>;

/**
 * Baca template keluhan dari storage. Versi lama, isi rusak, atau storage diblokir kembali ke bawaan.
 * Storage diambil lewat getter karena mengakses `localStorage` saja bisa melempar error di browser yang memblokirnya.
 */
export const readStoredComplaintTemplates = (getStorage: () => TemplateStorage, defaults: string[]): string[] => {
  try {
    const storage = getStorage();
    if (storage.getItem(COMPLAINT_TEMPLATE_VERSION_KEY) !== COMPLAINT_TEMPLATE_VERSION) {
      storage.setItem(COMPLAINT_TEMPLATE_KEY, JSON.stringify(defaults));
      storage.setItem(COMPLAINT_TEMPLATE_VERSION_KEY, COMPLAINT_TEMPLATE_VERSION);
      return defaults;
    }
    const saved = storage.getItem(COMPLAINT_TEMPLATE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // fallback ke default
  }
  return defaults;
};

/** Rapikan spasi, buang yang kosong, dan hapus duplikat persis. */
export const cleanComplaintTemplates = (next: string[]): string[] => [...new Set(next.map(template => template.trim()).filter(Boolean))];

export const writeStoredComplaintTemplates = (getStorage: () => TemplateStorage, templates: string[]) => {
  const storage = getStorage();
  storage.setItem(COMPLAINT_TEMPLATE_KEY, JSON.stringify(templates));
  storage.setItem(COMPLAINT_TEMPLATE_VERSION_KEY, COMPLAINT_TEMPLATE_VERSION);
};
