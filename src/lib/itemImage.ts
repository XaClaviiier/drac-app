// Foto barang: diperkecil di browser agar tiap foto hanya puluhan KB dan disk server tidak cepat penuh.
// Batas server (api/item-images.php) lebih longgar: 300 KB dan 1200 px.

export const ITEM_IMAGE_MAX_SIDE = 800;
export const ITEM_IMAGE_TARGET_BYTES = 150 * 1024;
export const ITEM_IMAGE_SERVER_MAX_BYTES = 300 * 1024;
const QUALITY_STEPS = [0.82, 0.72, 0.62, 0.5, 0.4];

/** Ukuran akhir dengan sisi terpanjang tidak melebihi `maxSide`; foto kecil tidak diperbesar. */
export function fitWithin(width: number, height: number, maxSide = ITEM_IMAGE_MAX_SIDE): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (longest <= maxSide || longest <= 0) return { width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)) };
  const scale = maxSide / longest;
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** Perkiraan byte dari data URL base64 tanpa mendecode isinya. */
export function dataUrlBytes(dataUrl: string): number {
  const comma = dataUrl.indexOf(',');
  const base64 = comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return Math.floor((base64.length * 3) / 4) - padding;
}

function loadBitmap(file: Blob): Promise<{ source: CanvasImageSource; width: number; height: number; close: () => void }> {
  if (typeof createImageBitmap === 'function') {
    return createImageBitmap(file, { imageOrientation: 'from-image' } as ImageBitmapOptions)
      .then(bitmap => ({ source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() }));
  }
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => resolve({ source: image, width: image.naturalWidth, height: image.naturalHeight, close: () => URL.revokeObjectURL(url) });
    image.onerror = () => { URL.revokeObjectURL(url); reject(new Error('File bukan foto yang bisa dibaca')); };
    image.src = url;
  });
}

/** Perkecil foto dari galeri/kamera menjadi data URL WebP (atau JPEG) di bawah batas server. */
export async function compressItemImage(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Pilih file foto (JPEG, PNG, atau WebP)');
  const bitmap = await loadBitmap(file);
  try {
    const size = fitWithin(bitmap.width, bitmap.height);
    const canvas = document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Browser tidak mendukung pengolahan foto');
    // Latar putih supaya PNG transparan tidak menjadi hitam di JPEG.
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, size.width, size.height);
    context.drawImage(bitmap.source, 0, 0, size.width, size.height);

    let best = '';
    for (const mime of ['image/webp', 'image/jpeg']) {
      for (const quality of QUALITY_STEPS) {
        const url = canvas.toDataURL(mime, quality);
        // Browser tanpa encoder WebP diam-diam mengembalikan PNG; lewati.
        if (!url.startsWith(`data:${mime}`)) break;
        if (!best || dataUrlBytes(url) < dataUrlBytes(best)) best = url;
        if (dataUrlBytes(url) <= ITEM_IMAGE_TARGET_BYTES) return url;
      }
    }
    if (!best || dataUrlBytes(best) > ITEM_IMAGE_SERVER_MAX_BYTES) throw new Error('Foto terlalu besar setelah diperkecil. Coba foto lain.');
    return best;
  } finally {
    bitmap.close();
  }
}
