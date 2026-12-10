import { Building2 } from 'lucide-react';

/** Peringatan WO baru tidak bisa disimpan selama mode Semua Cabang. */
export default function WorkOrderBranchRequiredNotice() {
  return (
    <div className="rounded-xl border-2 border-amber-400 bg-amber-50 p-4 flex items-start gap-3">
      <Building2 className="h-5 w-5 text-amber-600 flex-shrink-0 mt-0.5" />
      <div>
        <p className="text-sm font-bold text-amber-800">Pilih cabang aktif dulu</p>
        <p className="text-xs text-amber-700 mt-0.5">
          Anda sedang dalam mode <strong>Semua Cabang</strong>. WO tidak bisa disimpan tanpa cabang tertentu.
          Tutup form ini, pilih cabang di header (Perintis / Cakalang / Mamuju), lalu buat WO baru.
        </p>
      </div>
    </div>
  );
}
