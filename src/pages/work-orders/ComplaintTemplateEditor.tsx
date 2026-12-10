import { useState } from 'react';
import { Plus, Save, Trash2 } from 'lucide-react';
import Modal from '../../components/ui/Modal';
import {
  addComplaintTemplate,
  deleteComplaintTemplate,
  finalizeComplaintTemplates,
  updateComplaintTemplate,
} from '../../lib/complaintTemplates';
import { DEFAULT_COMPLAINT_TEMPLATES } from '../../lib/workOrderRules';

type ConfirmOptions = {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
};

type ComplaintTemplateEditorProps = {
  templates: string[];
  onSave: (next: string[]) => void;
  onClose: () => void;
  notify: (message: string) => void;
  confirm: (options: ConfirmOptions) => Promise<boolean>;
};

/** Editor daftar keluhan cepat. Draf hidup di sini; induk hanya menerima hasil akhir. */
export default function ComplaintTemplateEditor({ templates, onSave, onClose, notify, confirm }: ComplaintTemplateEditorProps) {
  const [draft, setDraft] = useState<string[]>(() => [...templates]);
  const [newTemplate, setNewTemplate] = useState('');

  const add = () => {
    if (!newTemplate.trim()) return;
    const result = addComplaintTemplate(draft, newTemplate);
    if (result.error) {
      notify(result.error);
      return;
    }
    setDraft(result.draft);
    setNewTemplate('');
  };

  const finish = () => {
    onSave(finalizeComplaintTemplates(draft, DEFAULT_COMPLAINT_TEMPLATES));
    onClose();
  };

  const reset = async () => {
    const confirmed = await confirm({
      title: 'Kembalikan Template Keluhan',
      message: 'Kembalikan daftar keluhan ke template bawaan? Perubahan template yang belum disimpan akan diganti.',
      confirmLabel: 'Kembalikan',
      cancelLabel: 'Batal',
    });
    if (confirmed) setDraft([...DEFAULT_COMPLAINT_TEMPLATES]);
  };

  return (
    <Modal
      title="Edit List Keluhan"
      subtitle="Template ini muncul sebagai chip di field Keterangan WO."
      onClose={onClose}
      footer={(
        <div className="flex justify-between gap-3">
          <button
            type="button"
            onClick={reset}
            className="rounded-lg border border-amber-300 px-4 py-2 text-sm font-medium text-amber-700 hover:bg-amber-50"
          >
            Reset Default
          </button>
          <button
            type="button"
            onClick={finish}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-700"
          >
            <Save className="h-4 w-4" /> Selesai
          </button>
        </div>
      )}
    >
      <div className="space-y-4 p-5">
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
          Perubahan list keluhan disimpan di browser pengguna ini. Untuk mode database penuh, nanti bisa kita pindahkan ke tabel template agar sama di semua komputer.
        </div>

        <div className="flex gap-2">
          <input
            type="text"
            value={newTemplate}
            onChange={(event) => setNewTemplate(event.target.value)}
            onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); add(); } }}
            placeholder="Tambah template baru, mis: AC hidup mati sendiri"
            className="flex-1 rounded-lg border border-gray-300 px-3 text-sm"
          />
          <button
            type="button"
            onClick={add}
            className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" /> Tambah
          </button>
        </div>

        <div className="max-h-80 space-y-2 overflow-y-auto rounded-lg border border-gray-200 p-2">
          {draft.map((template, index) => (
            <div key={index} className="flex items-center gap-2 rounded-lg bg-gray-50 p-2">
              <input
                type="text"
                value={template}
                onChange={(event) => setDraft(current => updateComplaintTemplate(current, index, event.target.value))}
                onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); finish(); } }}
                className="flex-1 rounded border border-gray-300 bg-white px-3 text-sm"
              />
              <button
                type="button"
                onClick={() => setDraft(current => deleteComplaintTemplate(current, index))}
                className="rounded-lg p-2 text-red-600 hover:bg-red-100"
                title="Hapus template"
                aria-label="Hapus template"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      </div>
    </Modal>
  );
}
