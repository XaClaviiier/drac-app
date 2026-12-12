// Input terkontrol yang mengubah teks (mis. toUpperCase) membuat React menimpa
// value, sehingga kursor loncat ke ujung. Simpan kursor saat event input
// (sebelum React render) lalu pulihkan bila panjang teks tidak berubah.
export function installKeepCaretOnTransform(doc: Document = document) {
  doc.addEventListener("input", (event) => {
    const el = event.target;
    if (!(el instanceof HTMLInputElement) && !(el instanceof HTMLTextAreaElement)) return;
    let start: number | null;
    let end: number | null;
    try { start = el.selectionStart; end = el.selectionEnd; } catch { return; }
    if (start === null || end === null || start === el.value.length) return;
    const length = el.value.length;
    requestAnimationFrame(() => {
      if (doc.activeElement !== el || el.value.length !== length) return;
      if (el.selectionStart === start && el.selectionEnd === end) return;
      el.setSelectionRange(start, end);
    });
  }, true);
}
