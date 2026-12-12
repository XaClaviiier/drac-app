import { Save } from 'lucide-react';
import Modal from '../../components/ui/Modal';

export type QuickItemForm = {
  name: string;
  type: 'Persediaan' | 'Jasa' | 'Non Persediaan';
  unit: string;
  sellingPrice: number;
  categoryId: string;
};

type QuickAddItemDialogProps = {
  form: QuickItemForm;
  onChange: (form: QuickItemForm) => void;
  categories: Array<{ id: string; name: string }>;
  onClose: () => void;
  onSubmit: () => void;
  uppercaseName?: boolean;
};

const ITEM_TYPES = ['Jasa', 'Persediaan', 'Non Persediaan'] as const;
const UNITS = ['PCS', 'SET', 'CAN', 'BOTOL', 'LITER', 'JASA', 'UNIT'];

/** Tambah cepat barang/jasa ke master dari dalam WO. */
export default function QuickAddItemDialog({ form, onChange, categories, onClose, onSubmit, uppercaseName = true }: QuickAddItemDialogProps) {
  return (
    <Modal
      title="Tambah Barang/Jasa Baru"
      onClose={onClose}
      size="sm"
      footer={(
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50">Batal</button>
          <button type="button" onClick={onSubmit} className="inline-flex items-center gap-2 rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white hover:bg-green-700">
            <Save className="h-4 w-4" /> Simpan & Tambahkan ke WO
          </button>
        </div>
      )}
    >
      <div className="space-y-3 p-5">
        <div className="rounded-lg border border-blue-200 bg-blue-50 p-2 text-xs text-blue-700">
          Item akan otomatis tersimpan ke <strong>Master Barang & Jasa</strong> dan langsung masuk ke WO ini.
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium text-gray-700">Jenis *</label>
          <div className="grid grid-cols-3 gap-2">
            {ITEM_TYPES.map(type => (
              <button
                key={type}
                type="button"
                onClick={() => onChange({ ...form, type, unit: type === 'Jasa' ? 'JASA' : 'PCS' })}
                className={`rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                  form.type === type
                    ? 'border-green-500 bg-green-50 text-green-700'
                    : 'border-gray-300 bg-white text-gray-600 hover:border-gray-400'
                }`}
              >
                {type}
              </button>
            ))}
          </div>
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium text-gray-700">Nama Barang/Jasa *</label>
          <input
            autoFocus
            type="text"
            value={form.name}
            onChange={event => onChange({ ...form, name: event.target.value })}
            placeholder="Mis: ISI FREON R134A"
            className={`w-full rounded-lg border border-gray-300 px-3 py-2 ${uppercaseName ? "uppercase" : ""} outline-none focus:border-green-500 focus:ring-2 focus:ring-green-500`}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">Satuan</label>
            <select
              value={form.unit}
              onChange={event => onChange({ ...form, unit: event.target.value })}
              className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 outline-none focus:border-green-500"
            >
              {UNITS.map(unit => <option key={unit} value={unit}>{unit}</option>)}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">Harga Jual</label>
            <input
              type="number"
              min="0"
              value={form.sellingPrice}
              onChange={event => onChange({ ...form, sellingPrice: parseInt(event.target.value) || 0 })}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 outline-none focus:border-green-500"
            />
          </div>
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium text-gray-700">Kategori</label>
          <select
            value={form.categoryId}
            onChange={event => onChange({ ...form, categoryId: event.target.value })}
            className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 outline-none focus:border-green-500"
          >
            <option value="">Auto (kategori pertama)</option>
            {categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
          </select>
        </div>
      </div>
    </Modal>
  );
}
