import { useState, useMemo } from 'react';
import { Plus, Search, Edit, Trash2, Users, X, Save, Phone, Mail, MapPin, List, Settings2, RotateCcw, Printer, Download, ExternalLink, MessageCircle, History, Clock3, Filter, RefreshCw } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useNavigate } from 'react-router-dom';
import { ConfigurableTableHeaderCell, useConfigurableTable } from '../components/ConfigurableTable';
import CustomerContactsTab from '../components/CustomerContactsTab';
import type { Customer, Vehicle } from '../types';
import { localDateKey } from '../lib/date';
import { api } from '../lib/apiClient';
import { ui } from '../components/ui/interfaceStandards';

type ContactTemplate = 'Hubungi Kembali' | 'Terima Kasih' | 'Minta Ulasan' | 'Pengingat Servis' | 'Pesan Bebas';
type ContactLog = { id:string; templateType:string; messageText:string; vehicleInfo?:string; workOrderNumber?:string; invoiceNumber?:string; status:string; createdByName?:string; createdAt:string };

type CustomerColumn = 'name' | 'phone' | 'plates' | 'email' | 'address' | 'vehicles' | 'workOrders' | 'invoices' | 'receivable' | 'firstBranch' | 'actions';
const customerColumns: Array<{ id: CustomerColumn; label: string; heading?: string; locked?: boolean }> = [
  { id: 'name', label: 'Kode / Nama Pelanggan', heading: 'Nama', locked: true }, { id: 'phone', label: 'No. Telepon' },
  { id: 'plates', label: 'No. Plat Kendaraan' }, { id: 'email', label: 'Email' }, { id: 'address', label: 'Alamat' },
  { id: 'vehicles', label: 'Jumlah Kendaraan', heading: 'Kendaraan' }, { id: 'workOrders', label: 'Jumlah WO', heading: 'WO' },
  { id: 'invoices', label: 'Jumlah Faktur', heading: 'Faktur' }, { id: 'receivable', label: 'Saldo Piutang' }, { id: 'firstBranch', label: 'Cabang Pertama' },
  { id: 'actions', label: 'Aksi', locked: true },
];
const defaultCustomerColumns: CustomerColumn[] = ['name', 'phone', 'plates', 'vehicles', 'workOrders', 'invoices', 'receivable', 'actions'];

const columnOrder = customerColumns.map(column => column.id);
const sortableColumns = columnOrder.filter(column => column !== 'actions');
const columnWidths: Record<CustomerColumn, number> = {
  name: 230, phone: 150, plates: 185, email: 190, address: 240, vehicles: 110,
  workOrders: 76, invoices: 88, receivable: 155, firstBranch: 165, actions: 166,
};
const customerCollator = new Intl.Collator('id-ID', { numeric: true, sensitivity: 'base' });

export default function Customers() {
  const { data, currentUser, currentBranchId, addCustomer, updateCustomer, deleteCustomer, generateCustomerCode, resolveBranchId, hasPermission, refreshData } = useApp();
  const navigate = useNavigate();
  const [showModal, setShowModal] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [showColumnPicker, setShowColumnPicker] = useState(false);
  const [columnSearch, setColumnSearch] = useState('');
  const [contactCustomer, setContactCustomer] = useState<Customer | null>(null);
  const [contactTemplate, setContactTemplate] = useState<ContactTemplate>('Hubungi Kembali');
  const [contactMessage, setContactMessage] = useState('');
  const [historyCustomer, setHistoryCustomer] = useState<Customer | null>(null);
  const [contactHistory, setContactHistory] = useState<ContactLog[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [customerTab, setCustomerTab] = useState<'Umum' | 'Kontak'>('Umum');
  const [visibleColumns, setVisibleColumns] = useState<CustomerColumn[]>(() => {
    try {
      const preferences = JSON.parse(localStorage.getItem('drac-customer-columns') || 'null');
      const saved = Array.isArray(preferences) ? [...preferences, 'receivable'] : preferences?.columns;
      return Array.isArray(saved) && saved.length ? Array.from(new Set<CustomerColumn>(['name', ...saved, 'actions'])) : defaultCustomerColumns;
    } catch { return defaultCustomerColumns; }
  });

  const [formData, setFormData] = useState({
    accountType: 'Pribadi' as 'Pribadi' | 'Perusahaan',
    paymentTermDays: '',
    customerCode: '',
    name: '',
    phone: '',
    address: '',
    email: '',
  });

  const table = useConfigurableTable<CustomerColumn>({
    storageKey: `drac-customer-table:${currentUser?.id || 'guest'}`,
    defaultOrder: columnOrder,
    defaultWidths: columnWidths,
    sortableKeys: sortableColumns,
    moveToTargetIndex: true,
  });
  const orderedColumns = table.order.filter(key => visibleColumns.includes(key));
  const tableWidth = orderedColumns.reduce((total, key) => total + table.widths[key], 0);
  const customerCategories = useMemo(() => Array.from(new Set(data.customers.flatMap(customer => customer.categories || []))).sort((a, b) => a.localeCompare(b)), [data.customers]);
  const canViewReceivable = hasPermission('invoice:view') || hasPermission('payment:view') || hasPermission('report:sales') || hasPermission('report:view');
  const customerRows = useMemo(() => {
    const vehiclesByCustomer = new Map<string, Vehicle[]>();
    const workOrdersByCustomer = new Map<string, number>();
    const invoicesByCustomer = new Map<string, number>();
    const balances = new Map<string, number>();
    const branchNames = new Map(data.branches.map(branch => [branch.id, branch.name]));
    for (const vehicle of data.vehicles) {
      if (!vehicle.customerRefId) continue;
      const vehicles = vehiclesByCustomer.get(vehicle.customerRefId);
      if (vehicles) vehicles.push(vehicle);
      else vehiclesByCustomer.set(vehicle.customerRefId, [vehicle]);
    }
    for (const wo of data.workOrders) {
      if (wo.customerRefId) workOrdersByCustomer.set(wo.customerRefId, (workOrdersByCustomer.get(wo.customerRefId) ?? 0) + 1);
    }
    for (const invoice of data.invoices) {
      const id = invoice.customerRefId;
      if (!id) continue;
      invoicesByCustomer.set(id, (invoicesByCustomer.get(id) ?? 0) + 1);
      if (canViewReceivable && (currentBranchId === 'ALL' || currentBranchId === invoice.branchId)) {
        balances.set(id, (balances.get(id) ?? 0) + Math.max(0, invoice.total - invoice.payment));
      }
    }
    return data.customers.map(customer => {
      const customerVehicles = vehiclesByCustomer.get(customer.id) ?? [];
      return {
        customer, customerVehicles, name: customer.name, phone: customer.phone, email: customer.email, address: customer.address,
        plates: customerVehicles.map(vehicle => vehicle.plateNumber).join(', '),
        vehicles: customerVehicles.length, workOrders: workOrdersByCustomer.get(customer.id) ?? 0,
        invoices: invoicesByCustomer.get(customer.id) ?? 0, receivable: balances.get(customer.id) ?? 0,
        firstBranch: branchNames.get(customer.firstSeenBranchId || '') || '',
      };
    });
  }, [data.customers, data.vehicles, data.workOrders, data.invoices, data.branches, canViewReceivable, currentBranchId]);

  const filteredCustomers = useMemo(() => {
    const term = searchTerm.toLowerCase();
    const matchingContactAccounts = new Set(data.customerPeople.filter(person => person.isActive && [person.name, person.phone].some(value => value?.toLowerCase().includes(term))).map(person => person.customerId));
    const rows = customerRows.filter(({ customer, plates }) => {
      const matches = [customer.customerCode, customer.name, customer.companyName, customer.phone, customer.email, plates, ...(customer.categories || [])]
        .some(value => value?.toLowerCase().includes(term));
      return (matches || matchingContactAccounts.has(customer.id)) && (!categoryFilter || customer.categories?.includes(categoryFilter));
    });
    if (!table.sort || table.sort.key === 'actions' || !visibleColumns.includes(table.sort.key)) return rows;
    const { key, direction } = table.sort;
    const multiplier = direction === 'asc' ? 1 : -1;
    return rows.sort((a, b) => {
      const left = a[key], right = b[key];
      const comparison = typeof left === 'number' && typeof right === 'number'
        ? left - right : customerCollator.compare(String(left ?? ''), String(right ?? ''));
      return comparison * multiplier;
    });
  }, [customerRows, data.customerPeople, searchTerm, categoryFilter, table.sort, visibleColumns]);
  const receivableLabel = (balance: number) => canViewReceivable ? `Rp ${balance.toLocaleString('id-ID')}` : '—';

  const setColumns = (columns: CustomerColumn[]) => {
    const next = Array.from(new Set<CustomerColumn>(['name', ...columns, 'actions']));
    setVisibleColumns(next);
    localStorage.setItem('drac-customer-columns', JSON.stringify({ columns: next }));
  };
  const toggleColumn = (column: CustomerColumn) => setColumns(visibleColumns.includes(column) ? visibleColumns.filter(item => item !== column) : [...visibleColumns, column]);

  const customerFieldValue = (row: typeof customerRows[number], column: CustomerColumn) => {
    const { customer } = row;
    if (column === 'name') return `${customer.customerCode} - ${customer.companyName || customer.name}`;
    if (column === 'receivable') return receivableLabel(row.receivable);
    if (column === 'actions') return '';
    return String(row[column] ?? '');
  };

  const printableColumns = orderedColumns.filter(key => key !== 'actions').map(key => customerColumns.find(column => column.id === key)!);
  const exportCustomers = () => {
    const csv = [printableColumns.map(column => `"${column.label}"`).join(','), ...filteredCustomers.map(customer => printableColumns.map(column => `"${customerFieldValue(customer, column.id).replace(/"/g, '""')}"`).join(','))].join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `daftar_pelanggan_${localDateKey()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };
  const printCustomers = () => {
    const escape = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const popup = window.open('', '_blank', 'width=1100,height=750');
    if (!popup) return window.alert('Popup diblokir browser. Izinkan popup untuk mencetak.');
    const headers = printableColumns.map(column => `<th>${escape(column.label)}</th>`).join('');
    const rows = filteredCustomers.map(customer => `<tr>${printableColumns.map(column => `<td>${escape(customerFieldValue(customer, column.id))}</td>`).join('')}</tr>`).join('');
    popup.document.write(`<!doctype html><html><head><title>Daftar Pelanggan</title><style>body{font-family:Arial,sans-serif;margin:24px;color:#172033}h1{margin:0 0 4px;font-size:22px}.meta{color:#667085;font-size:12px;margin-bottom:18px}table{width:100%;border-collapse:collapse;font-size:11px}th{background:#1e40af;color:white;text-align:left;padding:8px;border:1px solid #1e3a8a}td{padding:7px;border:1px solid #d0d5dd}tr:nth-child(even){background:#f8fafc}@media print{body{margin:8mm}}</style></head><body><h1>DOKTER AC MOBIL — Daftar Pelanggan</h1><div class="meta">Dicetak ${new Date().toLocaleString('id-ID')} · ${filteredCustomers.length} pelanggan</div><table><thead><tr>${headers}</tr></thead><tbody>${rows}</tbody></table><script>window.onload=()=>window.print()<\/script></body></html>`);
    popup.document.close();
  };

  const resetForm = () => {
    setFormData({ customerCode: '', accountType: 'Pribadi', name: '', phone: '', address: '', email: '', paymentTermDays: '' });
    setEditingCustomer(null);
  };

  const handleOpenModal = (customer?: Customer) => {
    setCustomerTab('Umum');
    if (customer) {
      setEditingCustomer(customer);
      setFormData({
        accountType: customer.companyName ? 'Perusahaan' : (customer.accountType || 'Pribadi'),
        customerCode: customer.customerCode,
        paymentTermDays: String(customer.paymentTermDays ?? ''),
        name: customer.companyName || customer.name,
        phone: customer.phone,
        address: customer.address,
        email: customer.email,
      });
    } else {
      resetForm();
    }
    setShowModal(true);
  };

  const openCustomerFromRow = (event: React.MouseEvent, customer: Customer) => {
    if (event.target instanceof Element && event.target.closest('button, a')) return;
    handleOpenModal(customer);
  };

  const formIsDirty = () => {
    if (formData.paymentTermDays !== String(editingCustomer?.paymentTermDays ?? '')) return true;
    if (editingCustomer) return formData.customerCode !== editingCustomer.customerCode || formData.accountType !== (editingCustomer.companyName ? 'Perusahaan' : editingCustomer.accountType || 'Pribadi') || formData.name !== (editingCustomer.companyName || editingCustomer.name) || formData.phone !== editingCustomer.phone || formData.address !== editingCustomer.address || formData.email !== editingCustomer.email;
    return formData.accountType !== 'Pribadi' || [formData.name, formData.phone, formData.email, formData.address].some(value => value.trim() !== '');
  };

  const handleCloseModal = (force = false) => {
    if (!force && formIsDirty() && !window.confirm('Data pelanggan belum disimpan. Tutup form ini?')) return;
    setShowModal(false);
    resetForm();
  };

  const canWriteCustomer = hasPermission(editingCustomer ? 'customer:edit' : 'customer:create');
  const primaryPic = editingCustomer && data.customerPeople.find(person =>
    person.customerId === editingCustomer.id && person.isActive && person.isPrimaryPic
  );
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWriteCustomer) return;
    const now = localDateKey();
    const payload = {
      ...formData,
      name: formData.name.trim(),
      companyName: formData.accountType === 'Perusahaan' ? formData.name.trim() : '',
      phone: formData.phone.trim(),
      paymentTermDays: formData.paymentTermDays === '' ? null : Number(formData.paymentTermDays),
    };

    try {
      if (editingCustomer) {
        await updateCustomer(editingCustomer.id, {
          ...editingCustomer,
          ...payload,
        }, editingCustomer.customerCode);
      } else {
        await addCustomer({
          id: Date.now().toString(),
          ...payload,
          createdAt: now,
          branchId: resolveBranchId(),
        });
      }
    } catch (error) {
      window.alert(error instanceof Error ? error.message : 'Gagal menyimpan pelanggan.');
      return;
    }
    handleCloseModal(true);
  };

  const canSaveCustomer = Boolean(formData.name.trim());

  const handleDelete = (id: string) => {
    if (window.confirm('Apakah Anda yakin ingin menghapus pelanggan ini?')) {
      deleteCustomer(id);
    }
  };

  const customerContext = (customer: Customer) => {
    const vehicles = data.vehicles.filter(v => v.customerRefId === customer.id);
    const workOrders = data.workOrders.filter(wo => wo.customerRefId === customer.id).sort((a,b)=>(b.createdAt||b.date).localeCompare(a.createdAt||a.date));
    const invoices = data.invoices.filter(invoice => invoice.customerRefId === customer.id).sort((a,b)=>(b.createdAt||b.date).localeCompare(a.createdAt||a.date));
    const wo = workOrders[0], invoice = invoices[0];
    const vehicle = vehicles.find(v => v.id === wo?.vehicleRefId) || vehicles[0];
    const branchId = wo?.branchId || invoice?.branchId || customer.firstSeenBranchId || customer.branchId;
    return { vehicle, wo, invoice, branchId, branch:data.branches.find(branch => branch.id === branchId) };
  };
  const templateMessage = (customer: Customer, template: ContactTemplate) => {
    const {vehicle,wo,branch}=customerContext(customer); const plate=vehicle?.plateNumber || wo?.plateNumber || 'kendaraan Anda'; const branchName=branch?.name || 'Dokter AC Mobil';
    if(template==='Terima Kasih') return `Halo Bapak/Ibu ${customer.name}, terima kasih sudah mempercayakan ${plate} kepada ${branchName}. Semoga AC mobilnya kembali dingin dan nyaman. Kami siap membantu apabila ada yang ingin ditanyakan.`;
    if(template==='Minta Ulasan') return `Halo Bapak/Ibu ${customer.name}, terima kasih sudah mempercayakan ${plate} kepada ${branchName}. Kami sangat menghargai apabila Bapak/Ibu bersedia memberikan ulasan melalui tautan berikut:\n\n${branch?.reviewUrl || '[Link Google Review belum diatur pada data cabang]'}`;
    if(template==='Pengingat Servis') return `Halo Bapak/Ibu ${customer.name}, kami dari ${branchName} ingin mengingatkan jadwal pengecekan kembali AC mobil ${plate}. Silakan balas pesan ini untuk menentukan waktu kunjungan.`;
    if(template==='Pesan Bebas') return `Halo Bapak/Ibu ${customer.name}, `;
    return `Halo Bapak/Ibu ${customer.name}, kami dari ${branchName} ingin menindaklanjuti kondisi AC mobil ${plate}${wo ? ` setelah pemeriksaan ${wo.woNumber}` : ''}. Apakah pengerjaannya ingin dilanjutkan atau dijadwalkan kembali?`;
  };
  const openContact = (customer:Customer) => { setContactCustomer(customer); setContactTemplate('Hubungi Kembali'); setContactMessage(templateMessage(customer,'Hubungi Kembali')); };
  const changeTemplate = (template:ContactTemplate) => { setContactTemplate(template); if(contactCustomer)setContactMessage(templateMessage(contactCustomer,template)); };
  const whatsappNumber=(value:string)=>{const digits=value.replace(/\D/g,'');return digits.startsWith('0')?`62${digits.slice(1)}`:digits};
  const sendContact = async () => { if(!contactCustomer||!contactMessage.trim())return;const context=customerContext(contactCustomer);if(contactTemplate==='Minta Ulasan'&&!context.branch?.reviewUrl)return window.alert('Link Google Review cabang belum diatur. Buka Pengguna & Akses → Cabang → Edit Cabang.');const payload={customerId:contactCustomer.id,customerName:contactCustomer.name,phone:contactCustomer.phone,templateType:contactTemplate,messageText:contactMessage,vehicleId:context.vehicle?.id,vehicleInfo:context.vehicle?`${context.vehicle.plateNumber} · ${context.vehicle.brand} ${context.vehicle.model}`:'',workOrderId:context.wo?.id,workOrderNumber:context.wo?.woNumber,invoiceId:context.invoice?.id,invoiceNumber:context.invoice?.invoiceNumber,branchId:context.branchId};const logRequest=api.create('customer-contacts',payload);window.open(`https://wa.me/${whatsappNumber(contactCustomer.phone)}?text=${encodeURIComponent(contactMessage)}`,'_blank','noopener,noreferrer');setContactCustomer(null);const result=await logRequest;if(!result.success)window.alert(result.message||'WhatsApp dibuka, tetapi histori kontak gagal disimpan.'); };
  const openHistory = async(customer:Customer)=>{setHistoryCustomer(customer);setHistoryLoading(true);const result=await api.get(`customer-contacts/${customer.id}`);setContactHistory(result.success?result.data||[]:[]);setHistoryLoading(false);};
  return (
    <div className="app-module-page">
      {/* Subtab modul Pelanggan (desktop) */}
      <div className={`${ui.childBar} hidden lg:flex`}>
        <button type="button" onClick={() => showModal && handleCloseModal()} title="Daftar Pelanggan" className={ui.childListTab}><List className="h-5 w-5" /></button>
        {showModal && (
          <div className={`${ui.childTabActive} ml-0.5 flex h-10 min-w-48 max-w-80 items-center`}>
            <span className="min-w-0 flex-1 truncate px-4 text-sm font-semibold">{editingCustomer ? `${canWriteCustomer ? 'Edit' : 'Detail'} — ${editingCustomer.companyName || editingCustomer.name}` : 'Akun Pelanggan Baru'}</span>
            <button type="button" onClick={() => handleCloseModal()} className="mr-1 rounded p-1.5 hover:bg-blue-700" title="Tutup tab"><X className="h-4 w-4" /></button>
          </div>
        )}
      </div>
      <div className="app-module-panel app-fill-stack">

      <div className={"app-fill-stack " + (`${showModal ? 'lg:hidden' : ''} space-y-6 lg:space-y-0.5`)}>
      {/* Search */}
      <div className="space-y-2">
        <div className={`${ui.toolbar} flex flex-wrap items-center gap-2`}>
          <select aria-label="Filter status pelanggan" className="h-9 rounded-md border border-gray-300 bg-white px-3 text-sm text-gray-700 shadow-sm"><option>Non Aktif: Semua</option></select>
          <select aria-label="Filter kategori pelanggan" value={categoryFilter} onChange={event => setCategoryFilter(event.target.value)} className="h-9 rounded-md border border-gray-300 bg-white px-3 text-sm text-gray-700 shadow-sm"><option value="">Kategori: Semua</option>{customerCategories.map(category => <option key={category} value={category}>{category}</option>)}</select>
          <button type="button" title="Tambah kriteria" aria-label="Tambah kriteria" className="inline-flex h-9 items-center gap-2 rounded border border-blue-600 bg-white px-3 text-sm font-semibold text-blue-700"><Filter className="h-4 w-4" />Filter</button>
        </div>
        <div className={`${ui.toolbar} flex flex-wrap items-center gap-2`}>
          {hasPermission('customer:create') && <button type="button" onClick={() => handleOpenModal()} title="Tambah akun pelanggan" aria-label="Tambah akun pelanggan" className="order-1 inline-flex h-9 w-11 flex-shrink-0 items-center justify-center rounded bg-blue-800 text-white shadow-sm hover:bg-blue-700 lg:w-14"><Plus className="h-5 w-5" /></button>}
          <button type="button" onClick={() => void refreshData()} title="Muat ulang" className="order-2 flex h-9 w-11 items-center justify-center rounded border border-blue-600 bg-white text-blue-700 hover:bg-blue-50"><RefreshCw className="h-4 w-4" /></button>
          <div className="relative order-3 ml-auto w-full max-w-xl lg:flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
            <input
              type="text"
              placeholder="Cari akun, perusahaan, PIC, telepon, atau kendaraan..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className={`${ui.search} h-9 w-full pl-10 pr-4`}
            />
          </div>
          {hasPermission('customer:create') && <button type="button" onClick={() => navigate('/customers/import')} title="Impor Data" aria-label="Impor Data" className="order-4 h-9 w-11 shrink-0 items-center justify-center rounded border border-blue-600 bg-white text-blue-700 hover:bg-blue-50 inline-flex"><Download className="h-4 w-4" /></button>}
          <button type="button" onClick={exportCustomers} disabled={filteredCustomers.length === 0} title="Ekspor Data" aria-label="Ekspor Data" className="order-5 hidden h-9 w-9 items-center justify-center rounded border border-gray-300 bg-white text-gray-600 hover:bg-gray-50 sm:inline-flex"><ExternalLink className="h-4 w-4" /></button>
          <button type="button" onClick={printCustomers} disabled={filteredCustomers.length === 0} title="Print" className="order-6 hidden h-9 w-9 items-center justify-center rounded border border-gray-300 bg-white text-gray-600 hover:bg-gray-50 sm:inline-flex"><Printer className="h-4 w-4" /></button>
          <span className="order-8 hidden h-9 min-w-14 items-center justify-center rounded border border-gray-300 bg-white px-3 text-sm text-gray-700 lg:flex">{filteredCustomers.length.toLocaleString('id-ID')}</span>
          <div className="relative order-7 hidden lg:block">
            <button type="button" onClick={() => setShowColumnPicker(current => !current)} title="Pilih kolom tabel" className={`flex h-9 w-9 items-center justify-center rounded-lg border transition-colors ${showColumnPicker ? 'border-blue-600 bg-blue-50 text-blue-700' : 'border-gray-300 bg-white text-gray-600 hover:bg-gray-50'}`}><Settings2 className="h-4 w-4" /></button>
            {showColumnPicker && (
              <>
                <button type="button" aria-label="Tutup pilihan kolom" onClick={() => setShowColumnPicker(false)} className="fixed inset-0 z-20" />
                <div className="absolute right-0 z-30 mt-2 w-80 rounded-xl border border-gray-200 bg-white p-3 shadow-xl">
                  <div className="relative mb-2"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" /><input autoFocus value={columnSearch} onChange={event => setColumnSearch(event.target.value)} placeholder="Cari field..." className="w-full rounded-lg border border-gray-300 py-2 pl-9 pr-3 text-sm outline-none focus:border-blue-500" /></div>
                  <div className="max-h-72 space-y-1 overflow-y-auto">
                    {customerColumns.filter(column => column.label.toLowerCase().includes(columnSearch.toLowerCase())).map(column => (
                      <label key={column.id} className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm ${column.locked ? 'cursor-not-allowed bg-gray-50 text-gray-400' : 'cursor-pointer text-gray-700 hover:bg-blue-50'}`}>
                        <input type="checkbox" checked={visibleColumns.includes(column.id)} disabled={column.locked} onChange={() => toggleColumn(column.id)} className="h-4 w-4 rounded border-gray-300 text-blue-600" />{column.label}
                      </label>
                    ))}
                  </div>
                  <div className="mt-3 flex items-center justify-between border-t border-gray-100 pt-3"><button type="button" onClick={() => setColumns(customerColumns.map(column => column.id))} className="text-xs font-semibold text-blue-600 hover:text-blue-800">Tampilkan Semua</button><button type="button" onClick={() => { setColumns(defaultCustomerColumns); table.resetLayout(); }} className="flex items-center gap-1 text-xs font-semibold text-gray-600 hover:text-gray-900"><RotateCcw className="h-3.5 w-3.5" /> Reset Default</button></div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Desktop Customer Table */}
      {filteredCustomers.length > 0 && (
        <div className={"app-fill-stack " + (`${ui.tableShell} mx-3 mt-0.5 hidden shadow-sm lg:block`)}>
          <div className="app-table-scroll app-table-scroll--fill max-h-[calc(100vh-245px)] overflow-auto">
            <table className="customer-list-table table-fixed text-left [&_td]:overflow-hidden" style={{ width: tableWidth }}>
              <colgroup>{orderedColumns.map(key => <col key={key} style={{ width: table.widths[key] }} />)}</colgroup>
              <thead className="sticky top-0 z-10 bg-blue-800 text-xs uppercase tracking-wide text-white">
                <tr className="h-10">
                  {orderedColumns.map(key => {
                    const column = customerColumns.find(item => item.id === key)!;
                    return <ConfigurableTableHeaderCell key={key} columnKey={key} label={column.heading ?? column.label}
                      sortable={key !== 'actions' && (key !== 'receivable' || canViewReceivable)} movable sort={table.sort}
                      align={key === 'receivable' || key === 'actions' ? 'right' : ['vehicles', 'workOrders', 'invoices'].includes(key) ? 'center' : 'left'}
                      onMove={table.moveColumn} onSort={table.toggleSort} onResize={table.beginResize} onResetWidth={table.resetWidth}
                    />;
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredCustomers.map(row => {
                  const { customer, customerVehicles } = row;
                  return (
                    <tr key={customer.id} onClick={event => openCustomerFromRow(event, customer)} className="cursor-pointer transition-colors hover:bg-blue-50/50">
                      {orderedColumns.map(key => {
                        switch (key) {
                          case 'name': return <td key={key} className="px-4 py-3">
                              <div className="flex items-center gap-3">
                                <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-blue-500 to-purple-600 text-sm font-bold text-white">
                                  {customer.name.charAt(0)}
                                </div>
                                <div className="min-w-0">
                                  <button type="button" onClick={() => handleOpenModal(customer)} className="block max-w-full truncate text-left text-sm font-semibold text-blue-700 hover:underline">{customer.name}</button>
                                  {!!customer.categories?.length && <p className="text-xs text-gray-500">{customer.categories.join(', ')}</p>}
                                  <p className="truncate font-mono text-xs font-medium text-blue-600">{customer.customerCode}</p>
                                </div>
                              </div>
                            </td>;
                          case 'phone': return <td key={key} className="whitespace-nowrap px-4 py-3 text-sm text-gray-800">{customer.phone || '—'}</td>;
                          case 'plates': return <td key={key} className="px-4 py-3"><div className="flex flex-wrap gap-1">{customerVehicles.slice(0, 2).map(vehicle => <span key={vehicle.id} title={`${vehicle.brand} ${vehicle.model} ${vehicle.year || ''} - ${vehicle.color}`} className="rounded-md bg-sky-100 px-2 py-1 font-mono text-xs font-semibold text-sky-800">{vehicle.plateNumber}</span>)}{customerVehicles.length > 2 && <span title={customerVehicles.slice(2).map(vehicle => `${vehicle.plateNumber} — ${vehicle.brand} ${vehicle.model} ${vehicle.year || ''} - ${vehicle.color}`).join('\n')} className="rounded-md bg-gray-100 px-2 py-1 text-xs font-semibold text-gray-600">+{customerVehicles.length - 2} lainnya</span>}{customerVehicles.length === 0 && <span className="text-sm text-gray-400">—</span>}</div></td>;
                          case 'email': return <td key={key} className="px-4 py-3 text-sm text-gray-700">
                              <span className="block truncate" title={customer.email}>{customer.email || '—'}</span>
                            </td>;
                          case 'address': return <td key={key} className="px-4 py-3 text-sm text-gray-700">
                              <span className="block truncate" title={customer.address}>{customer.address || '—'}</span>
                            </td>;
                          case 'vehicles': return <td key={key} className="px-4 py-3 text-center">
                              <span className="inline-flex min-w-8 justify-center rounded-full bg-blue-100 px-2.5 py-1 text-xs font-semibold text-blue-800">{row.vehicles}</span>
                            </td>;
                          case 'workOrders': return <td key={key} className="px-4 py-3 text-center">
                              <span className="inline-flex min-w-8 justify-center rounded-full bg-orange-100 px-2.5 py-1 text-xs font-semibold text-orange-800">{row.workOrders}</span>
                            </td>;
                          case 'invoices': return <td key={key} className="px-4 py-3 text-center">
                              <span className="inline-flex min-w-8 justify-center rounded-full bg-green-100 px-2.5 py-1 text-xs font-semibold text-green-800">{row.invoices}</span>
                            </td>;
                          case 'receivable': return <td key={key} className="whitespace-nowrap px-4 py-3 text-right text-sm tabular-nums">{receivableLabel(row.receivable)}</td>;
                          case 'firstBranch': return <td key={key} className="px-4 py-3 text-sm text-gray-700">{row.firstBranch || '—'}</td>;
                          case 'actions': return <td key={key} className="px-4 py-3">
                              <div className="flex flex-wrap items-center justify-end gap-1">
                                <button onClick={() => openContact(customer)} disabled={!customer.phone} className="rounded-lg p-1.5 text-emerald-600 hover:bg-emerald-50 disabled:text-gray-300" title="Hubungi via WhatsApp"><MessageCircle className="h-4 w-4" /></button>
                                <button onClick={() => void openHistory(customer)} className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100" title="Riwayat kontak"><History className="h-4 w-4" /></button>
                                {hasPermission('customer:edit') && (
                                  <button onClick={() => handleOpenModal(customer)} className="rounded-lg p-2 text-blue-600 hover:bg-blue-100" title="Edit pelanggan">
                                    <Edit className="h-4 w-4" />
                                  </button>
                                )}
                                {hasPermission('customer:delete') && (
                                  <button onClick={() => handleDelete(customer.id)} className="rounded-lg p-2 text-red-600 hover:bg-red-100" title="Hapus pelanggan">
                                    <Trash2 className="h-4 w-4" />
                                  </button>
                                )}
                              </div>
                            </td>;
                        }
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between border-t border-gray-200 bg-gray-50 px-4 py-3 text-xs text-gray-600">
            <span>Data pelanggan bersifat global dan dapat digunakan oleh seluruh cabang.</span>
            <span className="font-semibold">{filteredCustomers.length} pelanggan</span>
          </div>
        </div>
      )}

      {filteredCustomers.length === 0 && (
        <div className="hidden rounded-xl border border-gray-200 bg-white p-12 text-center shadow-sm lg:block">
          <Users className="mx-auto mb-3 h-12 w-12 text-gray-300" />
          <p className="text-lg font-medium text-gray-900">Tidak ada data pelanggan</p>
          <p className="text-sm text-gray-500">Ubah pencarian atau tambahkan pelanggan baru.</p>
        </div>
      )}

      {/* Mobile Customer Cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:hidden">
        {filteredCustomers.length === 0 ? (
          <div className="col-span-full bg-white rounded-xl shadow-sm border border-gray-200 p-12 text-center">
            <Users className="w-12 h-12 mx-auto mb-3 text-gray-300" />
            <p className="text-lg font-medium text-gray-900">Tidak ada data pelanggan</p>
            <p className="text-sm text-gray-500">Klik "Tambah Pelanggan" untuk menambahkan data baru</p>
          </div>
        ) : (
          filteredCustomers.map(row => {
            const { customer } = row;
            return (
              <div key={customer.id} onClick={event => openCustomerFromRow(event, customer)} className="cursor-pointer bg-white rounded-xl shadow-sm border border-gray-200 p-6 hover:shadow-md transition-shadow">
                <div className="flex items-start justify-between mb-4">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 bg-gradient-to-br from-blue-500 to-purple-600 rounded-full flex items-center justify-center text-white font-bold text-lg">
                      {customer.name.charAt(0)}
                    </div>
                    <div>
                      <h3 className="font-semibold text-blue-700"><button type="button" onClick={() => handleOpenModal(customer)} className="text-left hover:underline">{customer.name}</button></h3>
                      {!!customer.categories?.length && <p className="text-xs text-gray-500">{customer.categories.join(', ')}</p>}
                      <p className="text-xs text-blue-600 font-mono font-medium">{customer.customerCode}</p>
                      <p className="text-xs text-gray-500">Sejak {customer.createdAt}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button onClick={() => openContact(customer)} disabled={!customer.phone} className="rounded-lg bg-emerald-50 p-1.5 text-emerald-600 disabled:text-gray-300" title="Hubungi via WhatsApp"><MessageCircle className="h-4 w-4" /></button>
                    <button onClick={() => void openHistory(customer)} className="rounded-lg bg-slate-50 p-1.5 text-slate-600" title="Riwayat kontak"><History className="h-4 w-4" /></button>
                    {hasPermission('customer:edit') && (
                      <button
                        onClick={() => handleOpenModal(customer)}
                        className="p-1.5 text-blue-600 hover:bg-blue-100 rounded-lg transition-colors"
                        title="Edit"
                      >
                        <Edit className="w-4 h-4" />
                      </button>
                    )}
                    {hasPermission('customer:delete') && (
                      <button
                        onClick={() => handleDelete(customer.id)}
                        className="p-1.5 text-red-600 hover:bg-red-100 rounded-lg transition-colors"
                        title="Hapus"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="space-y-2 text-sm">
                  {visibleColumns.includes('receivable') && <div className="flex items-baseline justify-between gap-2">
                    <span className="text-gray-600">Saldo Piutang</span>
                    <span className="font-semibold tabular-nums">{receivableLabel(row.receivable)}</span>
                  </div>}
                  <div className="flex items-center gap-2 text-gray-600">
                    <Phone className="w-4 h-4 text-gray-400" />
                    <span>{customer.phone}</span>
                  </div>
                  {customer.email && (
                    <div className="flex items-center gap-2 text-gray-600">
                      <Mail className="w-4 h-4 text-gray-400" />
                      <span>{customer.email}</span>
                    </div>
                  )}
                  {customer.address && (
                    <div className="flex items-start gap-2 text-gray-600">
                      <MapPin className="w-4 h-4 text-gray-400 mt-0.5 flex-shrink-0" />
                      <span>{customer.address}</span>
                    </div>
                  )}
                </div>

                <div className="mt-4 pt-4 border-t border-gray-200 flex flex-wrap gap-2">
                  <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-blue-100 text-blue-800">
                    {row.vehicles} kendaraan
                  </span>
                  <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-green-100 text-green-800">
                    {row.invoices} faktur
                  </span>
                  <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-orange-100 text-orange-800">
                    {row.workOrders} WO
                  </span>
                  {/* Cabang input pertama */}
                  {customer.firstSeenBranchId && (
                    <span
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-slate-100 text-slate-600"
                      title="Cabang tempat pelanggan pertama kali diinput"
                    >
                      📍 {data.branches.find(b => b.id === customer.firstSeenBranchId)?.name.replace('CABANG ', '') || customer.firstSeenBranchId}
                    </span>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
      </div>

      {/* Form: subtab penuh di desktop, modal sederhana di mobile */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 lg:static lg:z-auto lg:grid lg:grid-cols-[minmax(0,1fr)_120px] lg:items-start lg:gap-3 lg:bg-transparent lg:p-0">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl bg-white shadow-2xl lg:max-h-none lg:max-w-none lg:rounded-md lg:border lg:border-gray-200 lg:shadow-sm">
            <div className="sticky top-0 flex items-center justify-between rounded-t-xl border-b border-gray-200 bg-white px-6 py-4 lg:hidden">
              <div>
                <h3 className="text-lg font-semibold text-gray-900">
                  {editingCustomer ? (canWriteCustomer ? 'Edit Akun Pelanggan' : 'Detail Pelanggan') : 'Akun Pelanggan Baru'}
                </h3>
                <p className="text-sm text-gray-500">Satu akun dapat memiliki perusahaan, beberapa kontak, dan beberapa kendaraan.</p>
              </div>
              <button
                onClick={() => handleCloseModal()}
                aria-label="Tutup detail pelanggan"
                className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
              >
                <X className="w-5 h-5 text-gray-500" />
              </button>
            </div>

            <div role="tablist" aria-label="Bagian pelanggan" className="flex gap-1 border-b border-gray-300 bg-gray-100 px-3 pt-2">
              {(['Umum', 'Kontak'] as const).map(tab => (
                <button key={tab} type="button" role="tab" id={`customer-tab-${tab}`} aria-selected={customerTab === tab}
                  aria-controls={`customer-panel-${tab}`} tabIndex={customerTab === tab ? 0 : -1}
                  onClick={() => setCustomerTab(tab)}
                  onKeyDown={event => {
                    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
                    event.preventDefault();
                    const next = event.key === 'Home' ? 'Umum' : event.key === 'End' ? 'Kontak' : tab === 'Umum' ? 'Kontak' : 'Umum';
                    setCustomerTab(next);
                    document.getElementById(`customer-tab-${next}`)?.focus();
                  }}
                  className={`-mb-px rounded-t-md border px-5 py-2 text-sm font-semibold ${customerTab === tab ? 'border-gray-300 border-b-white border-t-blue-600 bg-white text-gray-900' : 'border-gray-300 bg-gray-100 text-gray-600 hover:bg-gray-50'}`}>
                  {tab}
                </button>
              ))}
            </div>
            <div id="customer-panel-Umum" role="tabpanel" aria-labelledby="customer-tab-Umum" hidden={customerTab !== 'Umum'}>
            <form id="customer-data-form" onSubmit={handleSubmit} className="space-y-5 p-4 sm:p-6 lg:p-4">
              <fieldset disabled={!canWriteCustomer} className="min-w-0 max-w-3xl">
                <section>
                  <h4 className="mb-4 border-b border-gray-200 pb-2 text-lg font-medium text-blue-600">Info Umum</h4>
                  <div className="flex flex-col gap-4">
                    <div className="order-0 grid items-center gap-2 sm:grid-cols-[150px_1fr]">
                      <label className="text-sm font-medium text-gray-700">ID Pelanggan</label>
                      {editingCustomer ? (
                        <input aria-label="ID Pelanggan" required maxLength={20} value={formData.customerCode}
                          onChange={event => setFormData({ ...formData, customerCode: event.target.value })}
                          className="w-full rounded-lg border border-gray-300 px-4 py-2.5 font-mono font-bold text-blue-700" />
                      ) : <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-2.5 font-mono font-bold text-blue-700">{generateCustomerCode()}</div>}
                    </div>
                    <div className="order-1 grid items-center gap-2 sm:grid-cols-[150px_1fr]">
                      <label className="text-sm font-medium text-gray-700">Nama <span className="text-red-500">*</span></label>
                      <div className="flex min-w-0 flex-wrap items-center gap-3">
                        <input aria-label="Nama" type="text" required value={formData.name} onChange={(e) => setFormData({ ...formData, name: e.target.value.toUpperCase() })} placeholder="Nama perusahaan atau pribadi" className="min-w-40 flex-1 rounded-lg border border-gray-300 px-4 py-2.5 uppercase outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500" />
                        <label className="flex items-center gap-2 text-sm text-gray-700"><input type="checkbox" checked={formData.accountType === 'Perusahaan'} onChange={e => setFormData({ ...formData, accountType: e.target.checked ? 'Perusahaan' : 'Pribadi' })} />Perusahaan</label>
                      </div>
                    </div>
                    <div className="order-2 grid items-center gap-2 sm:grid-cols-[150px_1fr]">
                      <label htmlFor="customer-primary-pic" className="text-sm font-medium text-gray-700">PIC</label>
                      <output id="customer-primary-pic" className="break-words rounded-lg border border-gray-200 bg-gray-50 px-4 py-2.5 text-sm text-gray-700">
                        {primaryPic ? [primaryPic.name, primaryPic.phone?.trim()].filter(Boolean).join(' / ') : 'Belum ada PIC utama'}
                      </output>
                    </div>
                    <div className="order-3 grid items-center gap-2 sm:grid-cols-[150px_1fr]">
                      <label className="text-sm font-medium text-gray-700">No. Telepon</label>
                      <input type="tel" value={formData.phone} onChange={(e) => setFormData({ ...formData, phone: e.target.value })} placeholder="08xxxxxxxxxx" className="w-full rounded-lg border border-gray-300 px-4 py-2.5 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500" />
                    </div>
                    <div className="order-4 grid items-start gap-2 sm:grid-cols-[150px_1fr]">
                      <label className="pt-2.5 text-sm font-medium text-gray-700">Alamat</label>
                      <textarea value={formData.address} onChange={(e) => setFormData({ ...formData, address: e.target.value })} placeholder="Alamat lengkap pelanggan" rows={4} className="w-full resize-y rounded-lg border border-gray-300 px-4 py-2.5 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500" />
                    </div>
                  </div>
                  <label className="mt-4 grid items-center gap-2 text-sm font-medium text-gray-700 sm:grid-cols-[150px_1fr]">
                    Email
                    <input type="email" value={formData.email} onChange={event => setFormData({ ...formData, email: event.target.value })}
                      placeholder="Email pelanggan (opsional)" className="w-full rounded-lg border border-gray-300 px-4 py-2.5 font-normal outline-none focus:ring-2 focus:ring-blue-500" />
                  </label>
                  <label className="mt-4 grid items-center gap-2 text-sm font-medium text-gray-700 sm:grid-cols-[150px_1fr]">
                    Tempo penagihan (hari)
                    <input type="number" min="0" max="65535" step="1" inputMode="numeric" value={formData.paymentTermDays}
                      onChange={event => setFormData({ ...formData, paymentTermDays: event.target.value })}
                      placeholder="Belum diatur" className="w-36 rounded-lg border border-gray-300 px-4 py-2.5 font-normal outline-none focus:ring-2 focus:ring-blue-500" />
                  </label>
                </section>
              </fieldset>

              <div className="flex items-center justify-end gap-3 border-t border-gray-200 pt-4 lg:hidden">
                <button
                  type="button"
                  onClick={() => handleCloseModal()}
                  className="rounded-lg border border-gray-300 px-5 py-2.5 font-medium text-gray-700 transition-colors hover:bg-gray-50"
                >
                  {canWriteCustomer ? 'Batal' : 'Tutup'}
                </button>
                {canWriteCustomer && <button
                  type="submit"
                  disabled={!canSaveCustomer}
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 font-medium text-white shadow-lg shadow-blue-600/20 transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-gray-200 disabled:text-gray-400 disabled:shadow-none"
                >
                  <Save className="h-4 w-4" />
                  <span>{editingCustomer ? 'Simpan Perubahan' : 'Simpan Akun'}</span>
                </button>}
              </div>
            </form>
            </div>
            <div id="customer-panel-Kontak" role="tabpanel" aria-labelledby="customer-tab-Kontak" hidden={customerTab !== 'Kontak'}>
              {customerTab === 'Kontak' && <CustomerContactsTab customer={editingCustomer} />}
            </div>
          </div>
          {customerTab === 'Umum' && canWriteCustomer && <button type="submit" form="customer-data-form" disabled={!canSaveCustomer} title={editingCustomer ? 'Simpan Perubahan' : 'Simpan Akun'} className="sticky top-[60px] mt-[45px] hidden h-28 w-28 items-center justify-center rounded-xl bg-blue-600 text-white shadow-lg shadow-blue-600/25 transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-gray-200 disabled:text-gray-400 disabled:shadow-none lg:inline-flex">
            <Save className="h-12 w-12" />
          </button>}
        </div>
      )}
      {contactCustomer && <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4"><div className="w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl"><header className="flex items-center justify-between bg-emerald-600 px-5 py-4 text-white"><div><h3 className="font-bold">WhatsApp Pelanggan</h3><p className="text-xs text-emerald-100">{contactCustomer.name} · {contactCustomer.phone}</p></div><button onClick={()=>setContactCustomer(null)}><X className="h-5 w-5"/></button></header><div className="space-y-4 p-5"><div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{(['Hubungi Kembali','Terima Kasih','Minta Ulasan','Pengingat Servis','Pesan Bebas'] as ContactTemplate[]).map(template=><button key={template} onClick={()=>changeTemplate(template)} className={`rounded-lg border px-3 py-2 text-xs font-semibold ${contactTemplate===template?'border-emerald-600 bg-emerald-50 text-emerald-700':'border-gray-200 text-gray-600'}`}>{template}</button>)}</div><label className="block text-sm font-medium text-gray-700">Pesan<textarea rows={7} value={contactMessage} onChange={event=>setContactMessage(event.target.value)} className="mt-1 w-full rounded-xl border border-gray-300 p-3 text-sm outline-none focus:border-emerald-500"/></label><p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-800">Saat dilanjutkan, sistem mencatat status “WhatsApp Dibuka”. Pengiriman dan pembacaan pesan tidak dapat dipastikan tanpa WhatsApp Business API.</p></div><footer className="flex justify-end gap-2 border-t p-4"><button onClick={()=>setContactCustomer(null)} className="rounded-lg border px-4 py-2">Batal</button><button onClick={()=>void sendContact()} disabled={!contactMessage.trim()} className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 font-semibold text-white disabled:bg-gray-300"><MessageCircle className="h-4 w-4"/>Buka WhatsApp</button></footer></div></div>}
      {historyCustomer && <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4"><div className="w-full max-w-2xl overflow-hidden rounded-2xl bg-white shadow-2xl"><header className="flex items-center justify-between border-b px-5 py-4"><div><h3 className="font-bold">Riwayat Kontak</h3><p className="text-sm text-gray-500">{historyCustomer.name}</p></div><button onClick={()=>setHistoryCustomer(null)}><X className="h-5 w-5"/></button></header><div className="max-h-[70vh] space-y-3 overflow-y-auto p-5">{historyLoading?<p className="py-10 text-center text-gray-400">Memuat histori...</p>:contactHistory.length?contactHistory.map(log=><article key={log.id} className="rounded-xl border p-4"><div className="flex flex-wrap items-start justify-between gap-2"><div><span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700">{log.templateType}</span><p className="mt-2 text-xs text-gray-500">{[log.vehicleInfo,log.workOrderNumber,log.invoiceNumber].filter(Boolean).join(' · ')||'Kontak pelanggan'}</p></div><div className="text-right text-xs text-gray-500"><p className="flex items-center gap-1"><Clock3 className="h-3.5 w-3.5"/>{new Date(log.createdAt).toLocaleString('id-ID')}</p><p>{log.createdByName||'-'} · {log.status}</p></div></div><p className="mt-3 whitespace-pre-wrap rounded-lg bg-gray-50 p-3 text-sm text-gray-700">{log.messageText}</p></article>):<p className="py-10 text-center text-gray-400">Belum ada riwayat kontak.</p>}</div><footer className="flex justify-end border-t p-4"><button onClick={()=>setHistoryCustomer(null)} className="rounded-lg border px-4 py-2">Tutup</button></footer></div></div>}
    </div>
    </div>
  );
}
