import type { AppSettings } from "../types";

// Nama barang: "upper" (default) memaksa huruf besar saat simpan; "free" menyimpan apa adanya.
// Deskripsi dan keterangan tidak pernah dipaksa huruf besar.
export const isItemNameUpper = (settings?: Pick<AppSettings, "itemNameCase"> | null) => settings?.itemNameCase !== "free";

export const formatItemName = (name: string, settings?: Pick<AppSettings, "itemNameCase"> | null) => {
  const trimmed = name.trim();
  return isItemNameUpper(settings) ? trimmed.toUpperCase() : trimmed;
};
