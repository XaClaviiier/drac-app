/**
 * Menggabungkan pemanggilan async yang beruntun. Saat tugas sedang berjalan,
 * semua panggilan baru berbagi SATU putaran susulan yang dimulai setelah
 * putaran aktif selesai. Jaminannya: begitu promise yang dikembalikan selesai,
 * ada satu putaran penuh yang dimulai SETELAH panggilan itu dibuat.
 */
export function coalesceAsync(task: () => Promise<void>): () => Promise<void> {
  let running: Promise<void> | null = null;
  let trailing: Promise<void> | null = null;

  const start = (): Promise<void> => {
    const current = (async () => task())();
    running = current;
    const clear = () => { if (running === current) running = null; };
    current.then(clear, clear);
    return current;
  };

  return () => {
    if (!running) return start();
    if (!trailing) {
      const settled = running.then(() => undefined, () => undefined);
      trailing = settled.then(() => {
        trailing = null;
        return start();
      });
    }
    return trailing;
  };
}
