import Modal from '../../components/ui/Modal';

type Props = {
  technicians: { id: string; name: string }[];
  onPick: (technicianId: string) => void;
  onClose: () => void;
};

/** Pilih teknisi langsung saat menekan Dikerjakan tanpa teknisi, supaya tidak perlu pindah ke tab Info lainnya. */
export default function TechnicianPickDialog({ technicians, onPick, onClose }: Props) {
  return (
    <Modal title="Pilih Teknisi" subtitle="Teknisi wajib dipilih sebelum pekerjaan dimulai." size="sm" onClose={onClose}>
      {technicians.length ? (
        <ul className="divide-y divide-gray-100">
          {technicians.map(technician => (
            <li key={technician.id}>
              <button type="button" onClick={() => onPick(technician.id)} className="flex min-h-12 w-full items-center px-2 text-left text-sm font-medium text-gray-800 hover:bg-blue-50">{technician.name}</button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-gray-600">Belum ada teknisi aktif di cabang ini. Tambahkan pengguna dengan peran Teknisi lebih dulu.</p>
      )}
    </Modal>
  );
}
