import { formatItemName, isItemNameUpper } from '../lib/itemNameFormat';
import { alignRailTable } from '../lib/alignRailTable';
import DocumentTabBar from '../components/DocumentTabBar';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Boxes, ChevronDown, ChevronUp, Download, Edit, FolderTree, Layers, Plus, Save, Search, Trash2, Upload, X, Tags, AlertCircle, CheckCircle2, FileText, RefreshCw, Printer, List, Star, ScanBarcode, Columns3 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { Item, ItemCategory, ItemType, GroupMember, StockMovement, ItemVehicleCompatibility, ItemSubstitute } from '../types';
import { failSystemProcess, finishSystemProcess, startSystemProcess, updateSystemProcess } from '../lib/processQueue';
import { localDateKey } from '../lib/date';
import { api } from '../lib/apiClient';
import { childTabClass, ui } from '../components/ui/interfaceStandards';
import AccurateFormActionRail from '../components/AccurateFormActionRail';
import { matchesPartNumber, matchesStockSearch, parseItemStockSearch } from '../lib/itemSearchRules';
import IndonesianDateInput from '../components/IndonesianDateInput';
import { useAccurateDocumentCanvas } from '../lib/useAccurateDocumentCanvas';
import { InventoryColumnHeader, InventoryListToolbar, useInventoryPage } from '../components/InventoryList';
import SearchableMultiSelect from '../components/SearchableMultiSelect';
import { combineVehicleBrandIds, itemVehicleBrandIds } from '../lib/itemVehicleBrands';
import VehicleBrandPicker from '../components/VehicleBrandPicker';
import { previewItemCode } from '../lib/itemCode';
import { orderLinesFromItems } from '../lib/orderBarangLines';
import { itemVehicleFilterOptions, matchesItemVehicle } from '../lib/itemVehicleFilter';
import ItemFitmentSummary from '../components/ItemFitmentSummary';
import ItemInfoPhone from '../components/ItemInfoPhone';
import PhoneKebabMenu, { type PhoneMenuItem } from '../components/PhoneKebabMenu';
import ItemImagePanel from '../components/ItemImagePanel';
import BarcodeScannerDialog from '../components/BarcodeScannerDialog';
import { scanFeedback } from '../lib/scanFeedback';
import { findItemsByScan } from '../lib/barcodeScan';
import VehicleCompatibilityPicker, { type VehicleCatalogBrandOption } from '../components/VehicleCompatibilityPicker';
import ItemSubstituteTable from '../components/ItemSubstituteTable';
import ItemFitmentModal from '../components/ItemFitmentModal';
import { substituteError } from '../lib/itemSubstitutes';
import { stockMovementSource } from '../lib/stockMovementSource';
import { itemMinimumStock, itemStockForBranch } from '../lib/itemStock';
import { effectiveMinimum, isBelowBranchMinimum } from '../lib/reorderRules';
import { branchMinimumInputs, branchMinimumsPayload, usageForBranch, usageRangeQuery, validateBranchMinimumInputs, type BranchMinimumInput, type UsageRow } from '../lib/itemUsage';
import { defaultItemColumns, defaultItemColumnWidths, itemColumnLabels, restoreItemColumns, type ItemColumn } from '../lib/itemListColumns';
import useAccurateDialogs from '../hooks/useAccurateDialogs';

const allItemTypes: ItemType[] = ['Persediaan', 'Jasa', 'Non Persediaan', 'Group'];
const units = ['PCS', 'SET', 'CAN', 'BOTOL', 'LITER', 'JASA', 'UNIT', 'PAKET'];
const stockMovementLabels:Record<string,string>={
  receipt:'Penerimaan Barang',sale:'Penjualan',reversal:'Pembalik Transaksi',
  transfer:'Pemindahan Barang',transfer_send:'Kirim Barang',transfer_receive:'Terima Barang',
  adjustment:'Penyesuaian Persediaan',
  usage:'Pemakaian Barang',
  cost_adjustment:'Penyesuaian HPP',cost_adjustment_reversal:'Pembatalan HPP',
};

const formatNumericInput = (value: number) => value ? value.toLocaleString('id-ID') : '';
const parseNumericInput = (value: string) => Number(value.replace(/\D/g, '')) || 0;

const emptyItem = {
  code: '',
  name: '',
  categoryId: '',
  productTypeId: '',
  type: 'Persediaan' as ItemType,
  brand: '',
  vehicleBrandId: '',
  vehicleBrandIds: [] as string[],
  vehicleCompatibilities: [] as ItemVehicleCompatibility[],
  substitutes: [] as ItemSubstitute[],
  oemPartNumber: '',
  alternatePartNumbers: '',
  technicalNotes: '',
  itemBrandId: '',
  unit: 'PCS',
  stock: 0,
  minimumStock: 0,
  targetStock: null as number | null,
  purchasePrice: 0,
  sellingPrice: 0,
  isActive: true,
  isQuickService: false,
  description: '',
  receiptDescription: '',
  barcode: '',
  groupMembers: [] as GroupMember[],
};

const emptyCategory = {
  code: '',
  name: '',
  type: 'Semua' as ItemCategory['type'],
  description: '',
  isActive: true,
};

const typeColors: Record<string, string> = {
  Persediaan: 'bg-blue-100 text-blue-800',
  Jasa: 'bg-green-100 text-green-800',
  'Non Persediaan': 'bg-yellow-100 text-yellow-800',
  Group: 'bg-purple-100 text-purple-800',
};

export default function ItemsAndServices() {
  const [searchParams, setSearchParams] = useSearchParams();
  const stockCardMode = searchParams.get('mode') === 'stock-card';
  const {
    data,
    addItem,
    updateItem,
    deleteItem,
    addItemCategory,
    updateItemCategory,
    deleteItemCategory,
    currentBranchId,
    resolveBranchId,
    hasPermission,
    currentUser,
    refreshData,
  } = useApp();
  const { showAccurateNotice, askAccurateConfirmation, accurateDialogs } = useAccurateDialogs();

  const [search, setSearch] = useState('');
  const [filterActive, setFilterActive] = useState('all');
  const [categoryIds, setCategoryIds] = useState<string[]>([]);
  const [warehouseId, setWarehouseId] = useState('');
  const [stockLevel, setStockLevel] = useState<'' | 'critical' | 'empty' | 'above'>('');
  const [filterType, setFilterType] = useState(stockCardMode ? 'Persediaan' : '');
  const [filterBrands, setFilterBrands] = useState<string[]>([]);
  const [filterCarBrandIds, setFilterCarBrandIds] = useState<string[]>([]);
  const [filterCarModels, setFilterCarModels] = useState<string[]>([]);
  const [filterCarCcs, setFilterCarCcs] = useState<string[]>([]);
  const [usagePeriod, setUsagePeriod] = useState('90');
  const [compactMobile, setCompactMobile] = useState(true);
  const [showPrintOptions, setShowPrintOptions] = useState(false);
  const [showPhoneColumns, setShowPhoneColumns] = useState(false);
  const [printOrientation, setPrintOrientation] = useState<'portrait' | 'landscape'>('landscape');
  const [printGroupByCategory, setPrintGroupByCategory] = useState(false);
  const activeFilterCount = [filterActive !== 'all', categoryIds.length > 0, filterType, filterBrands.length > 0, filterCarBrandIds.length > 0, filterCarModels.length > 0, filterCarCcs.length > 0, warehouseId, stockLevel, search.trim()].filter(Boolean).length;
  const resetItemFilters = () => {
    setSearch('');
    setFilterActive('all');
    setFilterType('');
    setCategoryIds([]);
    setWarehouseId('');
    setStockLevel('');
    setFilterBrands([]);
    setFilterCarBrandIds([]);
    setFilterCarModels([]);
    setFilterCarCcs([]);
  };
  const [itemListTab, setItemListTab] = useState<'list' | 'verification'>('list');
  const [mergeTargets, setMergeTargets] = useState<Record<string, string>>({});
  const [verifyingItemId, setVerifyingItemId] = useState('');
  const [verificationFeedback, setVerificationFeedback] = useState<{ type: 'info' | 'success' | 'error'; message: string } | null>(null);
  const [showItemModal, setShowItemModal] = useState(false);
  useAccurateDocumentCanvas(showItemModal);
  const [itemFormTab, setItemFormTab] = useState<'general' | 'account' | 'image' | 'other' | 'movement' | 'warehouse'>('general');
  // HP: barang lama dibuka sebagai rincian; form dibagi bagian lipat.
  const [showItemInfo, setShowItemInfo] = useState(false);
  const [openSections, setOpenSections] = useState({ stock: false, more: false });
  // Merek kendaraan yang dipilih tangan, di luar yang datang dari Kendaraan yang Cocok.
  const [pickedVehicleBrandIds, setPickedVehicleBrandIds] = useState<string[]>([]);
  // Part pengganti dan kendaraan yang cocok diedit lewat modal dari tab Umum, sebagai draf sampai Terapkan.
  const [fitmentEditor, setFitmentEditor] = useState<{ kind: 'substitutes'; draft: ItemSubstitute[] } | { kind: 'vehicles'; draft: ItemVehicleCompatibility[] } | null>(null);
  const [movementDateFrom, setMovementDateFrom] = useState(() => {
    const today = new Date();
    return localDateKey(new Date(today.getFullYear(), today.getMonth(), 1));
  });
  const [movementDateTo, setMovementDateTo] = useState(() => localDateKey());
  const [movementSearch, setMovementSearch] = useState('');
  const [movementWarehouseId, setMovementWarehouseId] = useState('');
  const [itemMovementRows, setItemMovementRows] = useState<StockMovement[]>([]);
  const [movementLoading, setMovementLoading] = useState(false);
  const [warehouseBalanceById, setWarehouseBalanceById] = useState<Record<string, number>>({});
  const [movementError, setMovementError] = useState('');
  const [showCategoryModal, setShowCategoryModal] = useState(false);
  const [showBrandModal, setShowBrandModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [importPreview, setImportPreview] = useState<any[]>([]);
  const [importErrors, setImportErrors] = useState<string[]>([]);
  const [importSuccess, setImportSuccess] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [editingItem, setEditingItem] = useState<Item | null>(null);
  const [showScanner, setShowScanner] = useState(false);
  const [scanMiss, setScanMiss] = useState<{ text: string; round: number } | null>(null);
  const [editingCategory, setEditingCategory] = useState<ItemCategory | null>(null);
  const [itemForm, setItemForm] = useState(emptyItem);
  const [branchMinimumForm, setBranchMinimumForm] = useState<BranchMinimumInput[]>([]);
  const [openBranchMinIds, setOpenBranchMinIds] = useState<string[]>([]);
  const [usageRows, setUsageRows] = useState<UsageRow[]>([]);
  const [vehicleBrands,setVehicleBrands]=useState<Array<{id:string;name:string;itemCode?:string;isActive:boolean}>>([]);
  const [vehicleCatalog,setVehicleCatalog]=useState<VehicleCatalogBrandOption[]>([]);
  useEffect(()=>{api.get<any>('vehicle-catalog').then(res=>{const brands=res.data?.brands||[];setVehicleBrands(brands);setVehicleCatalog(brands);}).catch(()=>{setVehicleBrands([]);setVehicleCatalog([]);});},[]);
  type ItemBrandMaster={id:string;code:string;name:string;description:string;isActive:boolean;sortOrder?:number;usageCount?:number;orderMode?:'auto'|'manual'};
  const [brandSearch,setBrandSearch]=useState('');
  const [showCategoryList,setShowCategoryList]=useState(false);
  const [categorySearch,setCategorySearch]=useState('');
  const [brandEditorOpen,setBrandEditorOpen]=useState(false);
  const [brandOrder,setBrandOrder]=useState('');
  const [itemBrands,setItemBrands]=useState<ItemBrandMaster[]>([]);
  const [brandForm,setBrandForm]=useState({id:'',code:'',name:'',description:'',isActive:true});
  const loadItemBrands=()=>api.get<ItemBrandMaster[]>('item-brands').then(async res=>{const vehicleNames=new Set(vehicleBrands.map(row=>row.name.trim().toLowerCase()));setItemBrands((res.data||[]).filter(row=>!vehicleNames.has(row.name.trim().toLowerCase())));await refreshData();});
  useEffect(()=>{void loadItemBrands();},[]);
  const [categoryForm, setCategoryForm] = useState(emptyCategory);
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());
  const [sortConfig, setSortConfig] = useState<{key: ItemColumn; direction: 'asc' | 'desc'}>({key: 'code', direction: 'asc'});
  const columnStorageKey = `dokterac_item_columns_accurate_v4_${currentUser?.id || currentUser?.username || 'default'}`;
  const columnWidthStorageKey = `dokterac_item_column_widths_${currentUser?.id || currentUser?.username || 'default'}`;
  const [visibleColumns, setVisibleColumns] = useState<ItemColumn[]>(() => {
    try {
      const saved = localStorage.getItem(columnStorageKey);
      if (saved) return restoreItemColumns(JSON.parse(saved));
      // Sejak v4 kolom Aksi tersembunyi secara default; pilihan lama dibawa tanpa kolom itu.
      const userKey = currentUser?.id || currentUser?.username || 'default';
      const previous = localStorage.getItem(`dokterac_item_columns_accurate_v3_${userKey}`);
      if (previous) return restoreItemColumns(JSON.parse(previous)).filter(column => column !== 'actions');
      const legacy = localStorage.getItem(`dokterac_item_columns_accurate_v2_${userKey}`);
      if (legacy) return restoreItemColumns(JSON.parse(legacy), true).filter(column => column !== 'actions');
    } catch { /* gunakan default */ }
    return defaultItemColumns;
  });
  useEffect(() => {
    try { localStorage.setItem(columnStorageKey, JSON.stringify(visibleColumns)); } catch { /* penyimpanan browser tidak tersedia */ }
  }, [columnStorageKey, visibleColumns]);
  const [columnWidths, setColumnWidths] = useState<Record<ItemColumn, number>>(() => {
    try {
      const saved = localStorage.getItem(`dokterac_item_column_widths_${currentUser?.id || currentUser?.username || 'default'}`);
      if (saved) return { ...defaultItemColumnWidths, ...JSON.parse(saved) };
    } catch { /* gunakan default */ }
    return defaultItemColumnWidths;
  });

  // Kolom KTS per gudang tersembunyi sampai dicentang. Cabang atau gudang yang dipilih ikut
  // tercentang sementara; pilihan "Semua" tidak memunculkan apa pun.
  const stockWarehouses = data.warehouses.filter(warehouse => warehouse.isActive && !warehouse.isSystem);
  const shownWarehouseKey = `${columnStorageKey}:shown-warehouses`;
  const [checkedWarehouseColumns, setCheckedWarehouseColumns] = useState<string[]>(() => {
    try { const saved: unknown = JSON.parse(localStorage.getItem(shownWarehouseKey) || '[]'); return Array.isArray(saved) ? saved.map(String) : []; } catch { return []; }
  });
  const [dismissedWarehouseColumns, setDismissedWarehouseColumns] = useState<string[]>([]);
  useEffect(() => { setDismissedWarehouseColumns([]); }, [currentBranchId, warehouseId]);
  const isWarehouseColumnShown = (column: ItemColumn) => {
    if (checkedWarehouseColumns.includes(column)) return true;
    if (dismissedWarehouseColumns.includes(column)) return false;
    return stockWarehouses.some(warehouse => `stock@${warehouse.id}` === column && (warehouse.id === warehouseId || warehouse.branchId === currentBranchId));
  };
  const warehouseColumns = stockWarehouses.map(warehouse => `stock@${warehouse.id}` as ItemColumn);
  const columnLabel = (column: ItemColumn) => {
    if (!column.startsWith('stock@')) return itemColumnLabels[column];
    const warehouse = stockWarehouses.find(entry => `stock@${entry.id}` === column);
    return `KTS/${warehouse?.code || warehouse?.name || ''}`;
  };

  const itemTableColumns = useMemo<ItemColumn[]>(() => {
    const columns = visibleColumns.filter((column, index, all) => all.indexOf(column) === index);
    if (!columns.includes('name')) columns.push('name');
    const perWarehouse = warehouseColumns.filter(isWarehouseColumnShown);
    const anchor = columns.indexOf('stock');
    columns.splice(anchor >= 0 ? anchor + 1 : columns.length, 0, ...perWarehouse);
    return columns;
  }, [visibleColumns, checkedWarehouseColumns, dismissedWarehouseColumns, data.warehouses, currentBranchId, warehouseId]);

  const tableMinWidth = useMemo(
    () => 40 + itemTableColumns.reduce((total, column) => total + (columnWidths[column] ?? 100), 0),
    [itemTableColumns, columnWidths]
  );

  const beginColumnResize = (event: ReactMouseEvent, column: ItemColumn) => {
    event.preventDefault();
    event.stopPropagation();
    const startX = event.clientX;
    const startWidth = columnWidths[column] ?? 100;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    const onMove = (moveEvent: MouseEvent) => {
      const width = Math.max(column === 'name' ? 200 : 80, startWidth + moveEvent.clientX - startX);
      setColumnWidths((current) => ({ ...current, [column]: width }));
    };
    const onUp = () => {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      setColumnWidths((current) => {
        localStorage.setItem(columnWidthStorageKey, JSON.stringify(current));
        return current;
      });
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  };

  const setColumnVisible = (column: ItemColumn, visible: boolean) => {
    if (column === 'name') return;
    if (column.startsWith('stock@')) {
      setDismissedWarehouseColumns(current => visible ? current.filter(item => item !== column) : [...current, column]);
      setCheckedWarehouseColumns(current => {
        const next = visible ? [...new Set([...current, column])] : current.filter(item => item !== column);
        localStorage.setItem(shownWarehouseKey, JSON.stringify(next));
        return next;
      });
      return;
    }
    setVisibleColumns((current) => {
      const next = visible ? [...new Set([...current, column])] : current.filter((item) => item !== column);
      localStorage.setItem(columnStorageKey, JSON.stringify(next));
      return next;
    });
  };

  const resetColumnWidth = (column: ItemColumn) => {
    const next = { ...columnWidths, [column]: defaultItemColumnWidths[column] ?? 100 };
    setColumnWidths(next);
    localStorage.setItem(columnWidthStorageKey, JSON.stringify(next));
  };

  const resetColumns = () => {
    setSortConfig({key: 'code', direction: 'asc'});
    setVisibleColumns(defaultItemColumns);
    setCheckedWarehouseColumns([]);
    setDismissedWarehouseColumns([]);
    localStorage.removeItem(shownWarehouseKey);
    setColumnWidths(defaultItemColumnWidths);
    localStorage.setItem(columnStorageKey, JSON.stringify(defaultItemColumns));
    localStorage.setItem(columnWidthStorageKey, JSON.stringify(defaultItemColumnWidths));
  };

  const moveColumn = (source: ItemColumn, target: ItemColumn) => {
    if (source === target) return;
    setVisibleColumns(current => {
      const ordered = [...current];
      const sourceIndex = ordered.indexOf(source);
      const targetIndex = ordered.indexOf(target);
      if (sourceIndex < 0 || targetIndex < 0) return current;
      ordered.splice(sourceIndex, 1);
      ordered.splice(targetIndex, 0, source);
      localStorage.setItem(columnStorageKey, JSON.stringify(ordered));
      return ordered;
    });
  };

  // Group member picker state
  const [memberSearch, setMemberSearch] = useState('');
  const [isSavingItem, setIsSavingItem] = useState(false);

  const brands = useMemo(
    () => [...new Set(data.items.map((item) => item.brand).filter((b) => b && b !== '-'))],
    [data.items]
  );

  const carOptions = useMemo(() => itemVehicleFilterOptions(data.items, { brandIds: filterCarBrandIds, models: filterCarModels }), [data.items, filterCarBrandIds, filterCarModels]);
  const carBrandName = (id: string) => vehicleBrands.find(brand => brand.id === id)?.name || id;

  // Pilih barang untuk Order Barang; jumlahnya diisi di form order.
  const navigate = useNavigate();
  const [orderItemIds, setOrderItemIds] = useState<string[]>([]);
  const canOrder = !stockCardMode && hasPermission('request:create');
  const orderBranchChosen = Boolean(currentBranchId) && currentBranchId !== 'ALL';
  const orderItems = data.items.filter(item => orderItemIds.includes(item.id));
  const isOrderable = (item: Item) => item.type === 'Persediaan' && item.isActive && item.verificationStatus !== 'Merged';
  const toggleOrderItem = (id: string) => setOrderItemIds(current => current.includes(id) ? current.filter(row => row !== id) : [...current, id]);
  const createOrder = () => {
    if (!orderBranchChosen || !orderItems.length) return;
    const lines = orderLinesFromItems(orderItems.map(item => ({ id: item.id, code: item.code, name: item.name, unit: item.unit, stock: itemStockForBranch(item, currentBranchId), target: effectiveMinimum(item, currentBranchId).target })));
    setOrderItemIds([]);
    navigate('/requests/new', { state: { fromShortage: { lines, source: 'items' } } });
  };
  const orderButton = (item: Item, compact = false) => {
    if (!canOrder || !isOrderable(item)) return null;
    const picked = orderItemIds.includes(item.id);
    return <button type="button" disabled={!orderBranchChosen} aria-pressed={picked} aria-label={`Order ${item.name}`}
      title={!orderBranchChosen ? 'Pilih satu cabang dulu' : picked ? 'Batal pilih' : 'Pilih untuk Order Barang'}
      onClick={event => { event.stopPropagation(); toggleOrderItem(item.id); }}
      className={`whitespace-nowrap rounded border text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-40 ${compact ? 'h-11 w-11' : 'h-7 px-2.5'} ${picked ? 'border-blue-600 bg-blue-600 text-white' : 'border-blue-300 bg-white text-blue-700 hover:bg-blue-50'}`}>
      {compact ? (picked ? '✓' : '+') : picked ? '✓ Dipilih' : '+ Order'}
    </button>;
  };

  // Master barang bersifat global. Hanya saldo stok yang mengikuti cabang aktif.
  const warehouseQuantity = useMemo(() => new Map(data.warehouseStocks.map(row => [`${row.warehouseId}|${row.itemId}`, row.quantity])), [data.warehouseStocks]);
  const quantityAt = (item: Item, id: string) => warehouseQuantity.get(`${id}|${item.id}`) ?? 0;
  // KTS/Stok = semua gudang; kolom stock@<id> = satu gudang.
  const displayStock = (item: Item) => itemStockForBranch(item, currentBranchId);
  const usagePeriodSuffix = Number(usagePeriod) >= 1 ? ` (${Number(usagePeriod)}h)` : ' (total)';
  const usageByItem = useMemo(() => usageForBranch(usageRows, currentBranchId), [usageRows, currentBranchId]);
  const branchMinimum = (item: Item) => effectiveMinimum(item, currentBranchId).minimum;
  const stockColor = (item: Item) => isBelowBranchMinimum(item, currentBranchId, itemStockForBranch(item, currentBranchId)) ? 'text-red-600' : 'text-black';

  const filteredItems = useMemo(() => {
    const sortValue = (item: Item): string | number => {
      if (sortConfig.key.startsWith('stock@')) return item.type === 'Persediaan' ? quantityAt(item, sortConfig.key.slice(6)) : -Infinity;
      switch (sortConfig.key) {
        case 'category': return item.categoryName;
        case 'stock': return item.type === 'Persediaan' ? displayStock(item) : -Infinity;
        case 'minimumStock': return item.type === 'Persediaan' ? branchMinimum(item) : -Infinity;
        case 'used90d': return item.type === 'Persediaan' ? (usageByItem.get(item.id)?.usedQty ?? 0) : -Infinity;
        case 'price': return item.sellingPrice;
        case 'purchasePrice': return item.purchasePrice;
        case 'status': return item.isActive ? 'Aktif' : 'Nonaktif';
        case 'receiptDescription': return item.receiptDescription || item.name;
        case 'actions': return '';
        default: return item[sortConfig.key as keyof Item] as string || '';
      }
    };
    const parsedSearch = parseItemStockSearch(search);
    const selectedStocks = parsedSearch.stocks || (parsedSearch.stock ? [parsedSearch.stock] : []);
    const q = parsedSearch.text;
    return data.items.filter((item) => {
      const activeMatch = filterActive === 'all' || (filterActive === 'active' ? item.isActive : !item.isActive);
      const categoryMatch = categoryIds.length === 0 || categoryIds.includes(item.categoryId);
      const typeMatch = !filterType || item.type === filterType;
      const brandMatch = filterBrands.length === 0 || filterBrands.includes(item.brand);
      const carMatch = matchesItemVehicle(item, { brandIds: filterCarBrandIds, models: filterCarModels, ccs: filterCarCcs });
      // Saat mencari stok (=0, <0, >1) angka gudang terpilih yang diuji, termasuk yang kosong.
      const warehouseMatch = !warehouseId || (item.type === 'Persediaan' && (selectedStocks.length > 0 || quantityAt(item, warehouseId) !== 0));
      const stockMatch = selectedStocks.length === 0 || (
        item.type === 'Persediaan'
        && selectedStocks.some(condition => matchesStockSearch(warehouseId ? quantityAt(item, warehouseId) : displayStock(item), condition.operator, condition.value, branchMinimum(item)))
      );
      const levelStock = warehouseId ? quantityAt(item, warehouseId) : displayStock(item);
      const levelMinimum = branchMinimum(item);
      const levelMatch = !stockLevel || (item.type === 'Persediaan' && (
        stockLevel === 'empty' ? levelStock <= 0
          : stockLevel === 'critical' ? levelMinimum > 0 && levelStock <= levelMinimum
            : levelMinimum > 0 && levelStock > levelMinimum
      ));
      const searchMatch =
        item.code.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q) ||
        item.categoryName.toLowerCase().includes(q) ||
        item.brand.toLowerCase().includes(q) ||
        (item.receiptDescription || '').toLowerCase().includes(q) ||
        (item.barcode || '').toLowerCase().includes(q) ||
        matchesPartNumber(item, q);
      return activeMatch && categoryMatch && typeMatch && brandMatch && carMatch && warehouseMatch && stockMatch && levelMatch && searchMatch;
    }).sort((a, b) => {
      const left = sortValue(a);
      const right = sortValue(b);
      const result = typeof left === 'number' && typeof right === 'number'
        ? (left === right ? 0 : left - right)
        : String(left).localeCompare(String(right), 'id', {numeric: true, sensitivity: 'base'});
      return sortConfig.direction === 'asc' ? result : -result;
    });
  }, [data.items, data.warehouses, warehouseQuantity, search, filterActive, categoryIds, filterType, filterBrands, filterCarBrandIds, filterCarModels, filterCarCcs, warehouseId, stockLevel, sortConfig, currentBranchId]);

  const itemPage = useInventoryPage(filteredItems, JSON.stringify([currentBranchId, search, filterActive, categoryIds, filterType, filterBrands, filterCarBrandIds, filterCarModels, filterCarCcs, warehouseId, stockLevel, sortConfig]));

  // Items available for group picking (exclude Groups and current item)
  const pickableItems = useMemo(() => {
    const editId = editingItem?.id;
    const q = memberSearch.toLowerCase();
    return data.items.filter((item) => {
      if (item.type === 'Group') return false;
      if (item.id === editId) return false;
      if (!item.isActive) return false;
      if (!q) return true;
      return item.code.toLowerCase().includes(q) || item.name.toLowerCase().includes(q) || (item.barcode || '').toLowerCase().includes(q);
    });
  }, [data.items, editingItem, memberSearch]);

  // Jasa dan Group tidak punya merek kendaraan sendiri; server memakai 01 untuk kodenya.
  const hasOwnVehicleBrands = itemForm.type !== 'Jasa' && itemForm.type !== 'Group';
  const fitmentVehicleBrandIds = itemVehicleBrandIds(itemForm.vehicleCompatibilities, vehicleBrands, []);
  const listedVehicleBrandIds = hasOwnVehicleBrands ? combineVehicleBrandIds(pickedVehicleBrandIds, fitmentVehicleBrandIds, !editingItem) : itemForm.vehicleBrandIds;
  // Merek pertama di daftar menentukan kode barang baru.
  const codeVehicleBrand = vehicleBrands.find(brand => brand.id === listedVehicleBrandIds[0]) || vehicleBrands.find(brand => brand.name.toLowerCase() === 'universal');
  const nextItemCode = (categoryId = itemForm.categoryId) =>
    previewItemCode(data.items.map(item => item.code), data.itemCategories.find(item => item.id === categoryId), codeVehicleBrand?.itemCode);

  const nextCategoryCode = () => `KAT-${String(data.itemCategories.reduce((max, category) => Math.max(max, parseInt(category.code.replace(/\D/g, ''), 10) || 0), 0) + 1).padStart(3, '0')}`;

  const memberSubtotal = (members: GroupMember[]) => members.reduce((sum, m) => sum + m.unitPrice * m.qty, 0);

  // Barang lain dengan kecocokan mobil, untuk tombol Salin dari barang lain.
  const compatibilityCopySources = useMemo(() => data.items.filter(item => item.id !== editingItem?.id && item.type !== 'Jasa' && item.type !== 'Group' && item.vehicleCompatibilities?.length), [data.items, editingItem]);

  const itemTypeLocked = editingItem ? (
    Object.values(editingItem.branchStocks || {}).some(stock => Number(stock.stock) !== 0)
    || data.workOrders.some(wo => wo.services.some(service => service.itemId === editingItem.id))
    || data.invoices.some(invoice => invoice.items?.some(line => line.itemId === editingItem.id))
    || data.goodsReceipts.some(receipt => receipt.items.some(line => line.itemId === editingItem.id))
    || data.purchaseInvoices.some(invoice => invoice.items.some(line => line.itemId === editingItem.id))
    || data.items.some(item => item.groupMembers?.some(member => member.itemId === editingItem.id))
  ) : false;

  // Cabang yang boleh diatur (server sudah menyaring `data.branches` menurut akses user).
  const formBranches = useMemo(() => data.branches.filter(branch => branch.isActive), [data.branches]);
  useEffect(() => {
    if (!hasPermission('report:inventory')) { setUsageRows([]); return; }
    let active = true;
    void api.get<{ rows: UsageRow[] }>(`inventory-reports/usage?branchId=ALL&${usageRangeQuery(usagePeriod)}`).then(response => {
      if (active && response.success && response.data) setUsageRows(response.data.rows || []);
    });
    return () => { active = false; };
  }, [currentUser?.id, data.items.length, usagePeriod]);

  const closeScanner = () => { setShowScanner(false); setScanMiss(null); };
  const itemImageChanged = (imageUrl: string | null) => { setEditingItem(current => current ? { ...current, imageUrl } : current); void refreshData(); };

  const handleScanned = (text: string, source: 'camera' | 'manual') => {
    const matches = findItemsByScan(data.items, text);
    if (source === 'camera') scanFeedback.play(matches.length ? 'found' : 'missing');
    if (!matches.length) { setScanMiss(current => ({ text, round: (current?.round ?? 0) + 1 })); return; }
    closeScanner();
    if (matches.length === 1) openItemModal(matches[0]); else setSearch(text);
  };

  const openItemModal = (item?: Item) => {
    setItemFormTab(item && stockCardMode ? 'movement' : 'general');
    setFitmentEditor(null);
    setOpenSections({ stock: false, more: false });
    setShowItemInfo(Boolean(item) && !stockCardMode);
    setPickedVehicleBrandIds(item ? (item.vehicleBrandIds?.length ? item.vehicleBrandIds : item.vehicleBrandId ? [item.vehicleBrandId] : []).filter(id => !item.vehicleCompatibilities?.some(row => row.brandId === id)) : []);
    if (item) {
      setEditingItem(item);
      setItemForm({
        code: item.code,
        name: item.name,
        categoryId: item.categoryId,
        productTypeId: item.productTypeId || '',
        type: item.type,
        brand: item.brand,
        vehicleBrandId: item.vehicleBrandId || '',
        vehicleBrandIds: item.vehicleBrandIds?.length ? [...item.vehicleBrandIds] : (item.vehicleBrandId ? [item.vehicleBrandId] : []),
        vehicleCompatibilities: item.vehicleCompatibilities ? [...item.vehicleCompatibilities] : [],
        substitutes: item.substitutes ? [...item.substitutes] : [],
        oemPartNumber: item.oemPartNumber || '',
        alternatePartNumbers: item.alternatePartNumbers || '',
        technicalNotes: item.technicalNotes || '',
        itemBrandId: item.itemBrandId || '',
        unit: item.unit,
        stock: item.stock,
        minimumStock: itemMinimumStock(item),
        targetStock: item.targetStock ?? null,
        purchasePrice: item.purchasePrice,
        sellingPrice: item.sellingPrice,
        isActive: item.isActive,
        isQuickService: item.isQuickService,
        description: item.description,
        receiptDescription: item.receiptDescription || '',
        barcode: item.barcode || '',
        groupMembers: item.groupMembers ? [...item.groupMembers] : [],
      });
      setBranchMinimumForm(branchMinimumInputs(item, formBranches));
    } else {
      setEditingItem(null);
      setBranchMinimumForm(branchMinimumInputs({}, formBranches));
      const defaultCategory = data.itemCategories.find(category => category.isActive);
      const universalId = vehicleBrands.find(brand=>brand.name.toLowerCase()==='universal')?.id || '';
      setItemForm({ ...emptyItem, categoryId: defaultCategory?.id || '', vehicleBrandId: universalId, vehicleBrandIds: universalId?[universalId]:[], code: '', groupMembers: [] });
    }
    setMemberSearch('');
    setShowItemModal(true);
  };

  useEffect(() => {
    const requestedItemId = searchParams.get('view');
    if (!requestedItemId || !data.items.length) return;

    const requestedItem = data.items.find((item) => item.id === requestedItemId);
    if (requestedItem) openItemModal(requestedItem);

    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete('view');
    setSearchParams(nextParams, { replace: true });
  }, [data.items, searchParams, setSearchParams]);

  useEffect(() => {
    if (searchParams.get('master') !== 'item-categories') return;
    setShowItemModal(false);
    setItemListTab('list');
    setShowCategoryList(true);
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete('master');
    setSearchParams(nextParams, { replace: true });
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    if (searchParams.get('master') !== 'item-brands') return;
    setShowItemModal(false);
    setItemListTab('list');
    setBrandForm({ id: '', code: '', name: '', description: '', isActive: true });
    setShowBrandModal(true);
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete('master');
    setSearchParams(nextParams, { replace: true });
  }, [searchParams, setSearchParams]);

  const openCategoryModal = (category?: ItemCategory) => {
    if (category) {
      setEditingCategory(category);
      setCategoryForm({
        code: category.code,
        name: category.name,
        type: 'Semua',
        description: category.description,
        isActive: category.isActive,
      });
    } else {
      setEditingCategory(null);
      setCategoryForm({ ...emptyCategory, code: nextCategoryCode() });
    }
    setShowCategoryModal(true);
  };

  const handleItemTypeChange = (type: ItemType) => {
    const isGroup = type === 'Group';
    const isJasa = type === 'Jasa';
    setItemForm((prev) => ({
      ...prev,
      type,
      code: editingItem ? prev.code : '',
      unit: isGroup ? 'PAKET' : isJasa ? 'JASA' : prev.unit === 'JASA' || prev.unit === 'PAKET' ? 'PCS' : prev.unit,
      stock: isGroup || isJasa ? 0 : prev.stock,
      minimumStock: type === 'Persediaan' ? prev.minimumStock : 0,
      targetStock: type === 'Persediaan' ? prev.targetStock : null,
      purchasePrice: isGroup || isJasa ? 0 : prev.purchasePrice,
      brand: isGroup || isJasa ? '' : prev.brand,
      barcode: isGroup || isJasa ? '' : prev.barcode,
      isQuickService: isGroup || isJasa ? prev.isQuickService : false,
      groupMembers: isGroup ? prev.groupMembers : [],
    }));
  };

  const addGroupMember = (item: Item) => {
    const exists = itemForm.groupMembers.some((m) => m.itemId === item.id);
    if (exists) return;
    const member: GroupMember = {
      itemId: item.id,
      itemCode: item.code,
      itemName: item.name,
      itemType: item.type,
      qty: 1,
      unitPrice: item.sellingPrice,
    };
    setItemForm((prev) => ({ ...prev, groupMembers: [...prev.groupMembers, member] }));
    setMemberSearch('');
  };

  const updateMember = (itemId: string, field: 'qty', value: number) => {
    setItemForm((prev) => ({
      ...prev,
      groupMembers: prev.groupMembers.map((m) => m.itemId === itemId ? { ...m, [field]: value } : m),
    }));
  };

  const removeMember = (itemId: string) => {
    setItemForm((prev) => ({
      ...prev,
      groupMembers: prev.groupMembers.filter((m) => m.itemId !== itemId),
    }));
  };

  const saveItem = async (e: React.FormEvent) => {
    e.preventDefault();

    const code = editingItem?.code || nextItemCode();
    const name = formatItemName(itemForm.name, data.settings);

    if (!code || !name) {
      window.alert('Kode dan Nama barang/jasa wajib diisi.');
      return;
    }

    // Kode wajib unik
    const dupCode = data.items.find(
      i => i.code.trim().toUpperCase() === code && i.id !== editingItem?.id
    );
    if (dupCode) {
      window.alert(`Kode "${code}" sudah dipakai oleh "${dupCode.name}". Gunakan kode lain.`);
      return;
    }

    // Nama wajib unik
    const dupName = data.items.find(
      i => i.name.trim().toUpperCase() === name.toUpperCase() && i.id !== editingItem?.id
    );
    if (dupName) {
      window.alert(`Nama "${name}" sudah ada (kode ${dupName.code}). Gunakan nama lain.`);
      return;
    }

    const barcode = itemForm.barcode.trim();
    const dupBarcode = barcode && data.items.find(
      i => (i.barcode || '').trim() === barcode && i.id !== editingItem?.id
    );
    if (dupBarcode) {
      window.alert(`Barcode "${barcode}" sudah dipakai oleh "${dupBarcode.name}".`);
      return;
    }

    const category = data.itemCategories.find((cat) => cat.id === itemForm.categoryId);
    const branchMinimumError = itemForm.type === 'Persediaan' ? validateBranchMinimumInputs(branchMinimumForm) : null;
    if (branchMinimumError) {
      window.alert(branchMinimumError);
      setItemFormTab('general');
      return;
    }
    if (itemForm.type === 'Persediaan' && (!Number.isInteger(itemForm.minimumStock) || itemForm.minimumStock < 0 || itemForm.minimumStock > 2147483647)) {
      window.alert('Stok minimum harus bilangan bulat antara 0 dan 2.147.483.647.');
      setItemFormTab('general');
      return;
    }
    const substituteMessage = substituteError(itemForm.substitutes);
    if (substituteMessage) {
      window.alert(substituteMessage);
      setItemFormTab('general');
      setFitmentEditor({ kind: 'substitutes', draft: itemForm.substitutes });
      return;
    }
    const isGroup = itemForm.type === 'Group';
    if (isGroup && itemForm.groupMembers.length === 0) {
      window.alert('Group/Paket wajib memiliki minimal satu barang atau jasa.');
      return;
    }
    const universalVehicleBrandId = vehicleBrands.find(brand => brand.name.trim().toLowerCase() === 'universal')?.id || '';
    const effectiveVehicleBrandIds = listedVehicleBrandIds.length
      ? listedVehicleBrandIds
      : (itemForm.type !== 'Jasa' && !isGroup && universalVehicleBrandId ? [universalVehicleBrandId] : []);
    const payload: Item = {
      id: editingItem?.id || Date.now().toString(),
      code,
      name,
      categoryId: itemForm.categoryId,
      productTypeId: data.itemProductTypes.some(row => row.id === itemForm.productTypeId && (!row.categoryId || row.categoryId===itemForm.categoryId)) ? itemForm.productTypeId : undefined,
      categoryName: category?.name || '-',
      type: itemForm.type,
      brand: itemForm.brand,
      vehicleBrandId: effectiveVehicleBrandIds[0] || undefined,
      vehicleBrandIds: effectiveVehicleBrandIds,
      vehicleCompatibilities: itemForm.vehicleCompatibilities,
      substitutes: itemForm.substitutes,
      oemPartNumber: itemForm.oemPartNumber.trim(),
      alternatePartNumbers: itemForm.alternatePartNumbers.trim(),
      technicalNotes: itemForm.technicalNotes.trim(),
      itemBrandId: itemForm.itemBrandId || undefined,
      unit: itemForm.unit,
      // Saldo stok dan harga beli dikelola oleh transaksi persediaan/pembelian,
      // bukan dari master Barang & Jasa.
      stock: editingItem?.stock ?? 0,
      minimumStock: itemForm.type === 'Persediaan' ? itemForm.minimumStock : 0,
      targetStock: itemForm.type === 'Persediaan' ? itemForm.targetStock : null,
      branchMinimums: itemForm.type === 'Persediaan' ? branchMinimumsPayload(branchMinimumForm) : [],
      sellableStock: editingItem?.sellableStock ?? 0,
      branchStocks: editingItem?.branchStocks,
      purchasePrice: editingItem?.purchasePrice ?? 0,
      sellingPrice: itemForm.sellingPrice,
      isActive: itemForm.isActive,
      isQuickService: itemForm.isQuickService,
      description: itemForm.description,
      // Deskripsi Nota yang masih sama dengan nama lama ikut nama baru.
      receiptDescription: editingItem && itemForm.receiptDescription.trim().toUpperCase() === editingItem.name.trim().toUpperCase()
        ? name
        : itemForm.receiptDescription.trim() || name,
      barcode,
      groupMembers: isGroup ? itemForm.groupMembers : undefined,
      branchId: editingItem?.branchId || resolveBranchId(),
    };

    setIsSavingItem(true);
    try {
      if (editingItem) await updateItem(editingItem.id, payload);
      else await addItem({ ...payload, autoCode: true } as Item & { autoCode: boolean });
      setShowItemModal(false);
    } catch (error: any) {
      window.alert(error?.message || 'Barang/Jasa gagal disimpan.');
    } finally {
      setIsSavingItem(false);
    }
  };

  const saveCategory = async (e: React.FormEvent) => {
    e.preventDefault();

    const code = categoryForm.code.trim().toUpperCase();
    const name = categoryForm.name.trim();

    if (!code || !name) {
      window.alert('Kode dan Nama kategori wajib diisi.');
      return;
    }

    // Validasi UNIQUE kode
    const dupCode = data.itemCategories.find(
      c => c.code.trim().toUpperCase() === code && c.id !== editingCategory?.id
    );
    if (dupCode) {
      window.alert(`Kode kategori "${code}" sudah dipakai oleh "${dupCode.name}". Gunakan kode lain.`);
      return;
    }

    // Validasi UNIQUE nama
    const dupName = data.itemCategories.find(
      c => c.name.trim().toLowerCase() === name.toLowerCase() && c.id !== editingCategory?.id
    );
    if (dupName) {
      window.alert(`Nama kategori "${name}" sudah ada (kode ${dupName.code}). Gunakan nama lain.`);
      return;
    }

    const payload: ItemCategory = {
      id: editingCategory?.id || Date.now().toString(),
      ...categoryForm,
      type: 'Semua',
      code,
      name,
    };
    setShowCategoryModal(false);
    if (editingCategory) await updateItemCategory(editingCategory.id, payload);
    else await addItemCategory(payload);
    await refreshData();
    if (!editingCategory && showItemModal) setItemForm(current => ({ ...current, categoryId: payload.id }));
  };

  const categoryItemCount = (categoryId: string) => data.items.filter(item => item.categoryId === categoryId).length;
  // Urutan dari server: maksimal 5 favorit, sisanya A-Z.
  const favoriteCategoryCount = data.itemCategories.filter(category => category.isFavorite).length;
  const toggleFavoriteCategory = async (category: ItemCategory) => {
    const result = await api.update('item-categories', 'favorite', { categoryId: category.id, favorite: !category.isFavorite });
    if (!result.success) return window.alert(result.message || 'Favorit gagal diubah');
    await refreshData();
  };
  const categoryKeyword = categorySearch.trim().toLowerCase();
  const shownCategories = data.itemCategories.filter(category => `${category.code} ${category.name} ${category.description || ''}`.toLowerCase().includes(categoryKeyword));
  const closeCategoryList = () => { setShowCategoryList(false); setCategorySearch(''); };
  const removeCategory = async (category: ItemCategory) => {
    const used = categoryItemCount(category.id);
    if (used > 0) return window.alert(`Kategori "${category.name}" tidak bisa dihapus. Masih dipakai oleh ${used} barang/jasa. Pindahkan ke kategori lain terlebih dahulu.`);
    if (!await askAccurateConfirmation({ title: 'Konfirmasi Penghapusan', message: `Hapus kategori "${category.name}" (${category.code})?`, confirmLabel: 'Hapus', destructive: true })) return;
    await deleteItemCategory(category.id);
    setShowCategoryModal(false);
  };

  const removeItem = async (item: Item) => {
    // Check if used as group member
    const usedInGroup = data.items.some((i) => i.groupMembers?.some((m) => m.itemId === item.id));
    if (usedInGroup) {
      window.alert('Item ini masih digunakan di dalam Group lain. Hapus dari Group terlebih dahulu.');
      return;
    }
    if (!await askAccurateConfirmation({ title: 'Konfirmasi Penghapusan', message: `Hapus barang/jasa "${item.name}"?`, confirmLabel: 'Hapus', destructive: true })) return;
    try {
      await deleteItem(item.id);
      setShowItemModal(false);
      showAccurateNotice(`Barang/jasa "${item.code} - ${item.name}" berhasil dihapus.`, 'Berhasil');
    } catch (error) {
      // Penolakan server (misalnya barang sudah dipakai) harus terlihat oleh pengguna.
      showAccurateNotice(error instanceof Error ? error.message : 'Barang/jasa gagal dihapus.', 'Gagal Menghapus');
    }
  };

  // ==================== IMPORT / EXPORT CSV ====================
  // ==================== EXPORT / TEMPLATE ====================
  const downloadTemplate = () => {
    const headers = ['kode', 'nama', 'deskripsi_nota', 'barcode', 'jenis', 'kategori', 'merek', 'satuan', 'harga_jual', 'layanan_cepat', 'keterangan'];
    const sampleRows = [
      ['BRG-0001', 'CONTOH SPAREPART AC', 'Sparepart AC', '8991234567890', 'Persediaan', 'Sparepart AC', 'Denso', 'PCS', '250000', 'tidak', 'Contoh keterangan'],
      ['JSA-0001', 'CONTOH JASA SERVICE', 'Jasa Service AC', '', 'Jasa', 'Jasa Service AC', '-', 'JASA', '200000', 'ya', 'Jasa teknisi'],
      ['NP-0001', 'CONTOH TOOLS', 'Tools Bengkel', '', 'Non Persediaan', 'Tools Bengkel', 'Krisbow', 'PCS', '', 'tidak', 'Harga jual boleh kosong'],
    ];
    const csv = [headers.join(','), ...sampleRows.map(r => r.map(v => `"${v}"`).join(','))].join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'template_import_barang_jasa.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const exportCurrentData = () => {
    const processId = startSystemProcess('Export Barang & Jasa', `Menyiapkan ${data.items.length} item`);
    const headers = ['kode', 'nama', 'deskripsi_nota', 'barcode', 'jenis', 'kategori', 'merek', 'satuan', 'stok', 'stok_minimum', 'harga_beli', 'harga_jual', 'layanan_cepat', 'keterangan'];
    const rows = data.items
      .filter(i => i.type !== 'Group')
      .map(item => [
        item.code, item.name, item.receiptDescription || item.name, item.barcode || '', item.type, item.categoryName || '',
        item.brand || '', item.unit || '', item.stock, item.type === 'Persediaan' ? branchMinimum(item) : '', item.purchasePrice,
        item.sellingPrice, item.isQuickService ? 'ya' : 'tidak', item.description || ''
      ].map(v => `"${String(v).replace(/"/g, '""')}"`).join(','));
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `barang_jasa_${localDateKey()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    finishSystemProcess(processId, `${rows.length} item berhasil diekspor`);
  };

  const printCurrentData = () => {
    const popup = window.open('', '_blank', 'width=1200,height=800');
    if (!popup) {
      window.alert('Popup diblokir browser. Izinkan popup untuk mencetak atau menyimpan PDF.');
      return;
    }

    const escapeHtml = (value: unknown) => String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
    const printableColumns = itemTableColumns.filter(column => column !== 'actions' && (!printGroupByCategory || column !== 'category'));
    const columnValue = (item: Item, column: ItemColumn) => {
      if (column === 'code') return item.code;
      if (column === 'name') return item.name;
      if (column === 'receiptDescription') return item.receiptDescription || item.name;
      if (column === 'type') return item.type;
      if (column === 'category') return item.categoryName;
      if (column === 'barcode') return item.barcode || '—';
      if (column === 'price') return formatCurrency(item.sellingPrice);
      if (column === 'stock') return item.type === 'Persediaan' ? displayStock(item) : '—';
      if (column === 'minimumStock') return item.type === 'Persediaan' ? branchMinimum(item) : '—';
      if (column === 'used90d') return item.type === 'Persediaan' ? (usageByItem.get(item.id)?.usedQty ?? 0) : '—';
      if (column === 'unit') return item.unit;
      if (column.startsWith('stock@')) return item.type === 'Persediaan' ? quantityAt(item, column.slice(6)) : '—';
      if (column === 'brand') return item.brand || '—';
      if (column === 'purchasePrice') return formatCurrency(item.purchasePrice);
      if (column === 'status') return item.isActive ? 'Aktif' : 'Nonaktif';
      return '';
    };
    const numericColumns = new Set<ItemColumn>(['stock', 'minimumStock', 'used90d', 'purchasePrice', 'price']);
    const headers = printableColumns.map(column => (
      `<th class="${numericColumns.has(column) || column.startsWith('stock@') ? 'numeric' : ''}">${escapeHtml(column === 'code' ? 'Kode Barang' : column === 'used90d' ? `Terjual/Terpakai${usagePeriodSuffix}` : columnLabel(column))}</th>`
    )).join('');
    const itemRow = (item: Item) => `<tr>${printableColumns.map(column => (
      `<td class="${numericColumns.has(column) || column.startsWith('stock@') ? 'numeric' : ''}${column === 'stock' ? isBelowBranchMinimum(item, currentBranchId, itemStockForBranch(item, currentBranchId)) ? ' stock-low' : ' stock-normal' : ''}">${escapeHtml(columnValue(item, column))}</td>`
    )).join('')}</tr>`;
    let rows = `<tr><td colspan="${printableColumns.length}" class="empty">Tidak ada barang/jasa yang sesuai dengan filter.</td></tr>`;
    if (filteredItems.length > 0 && printGroupByCategory) {
      const groups = filteredItems.reduce<Map<string, Item[]>>((result, item) => {
        const category = item.categoryName?.trim() || 'Tanpa Kategori';
        result.set(category, [...(result.get(category) || []), item]);
        return result;
      }, new Map());
      rows = [...groups.entries()]
        .sort(([left], [right]) => left.localeCompare(right, 'id', { sensitivity: 'base' }))
        .map(([category, items]) => (
          `<tr class="category-group"><td colspan="${printableColumns.length}">${escapeHtml(category)}<span>${items.length} item</span></td></tr>${items.map(itemRow).join('')}`
        )).join('');
    } else if (filteredItems.length > 0) {
      rows = filteredItems.map(itemRow).join('');
    }

    const activeFilters = [
      warehouseId ? `Gudang: ${stockWarehouses.find(warehouse => warehouse.id === warehouseId)?.name || warehouseId}` : '',
      filterActive === 'active' ? 'Status: Aktif' : filterActive === 'inactive' ? 'Status: Nonaktif' : '',
      filterBrands.length ? `Merek: ${filterBrands.join(', ')}` : '',
      filterCarBrandIds.length ? `Merek mobil: ${filterCarBrandIds.map(carBrandName).join(', ')}` : '',
      filterCarModels.length ? `Tipe mobil: ${filterCarModels.join(', ')}` : '',
      filterCarCcs.length ? `CC: ${filterCarCcs.join(', ')}` : '',
      categoryIds.length ? `Kategori: ${data.itemCategories.filter(category => categoryIds.includes(category.id)).map(category => category.name).join(', ')}` : '',
      filterType ? `Jenis: ${filterType}` : '',
      search.trim() ? `Pencarian: ${search.trim()}` : '',
      printGroupByCategory ? 'Tampilan: Group per Kategori' : '',
    ].filter(Boolean);
    const branchName = currentBranchId === 'ALL'
      ? 'Semua Cabang'
      : data.branches.find(branch => branch.id === currentBranchId)?.name || currentBranchId;
    const filterSummary = activeFilters.length > 0 ? activeFilters.join(' · ') : 'Tanpa filter';
    const printedAt = new Date().toLocaleString('id-ID');

    popup.document.write(`<!doctype html>
      <html lang="id"><head><meta charset="utf-8"><title>Daftar Barang dan Jasa</title>
      <style>
        @page{size:${printOrientation};margin:10mm}
        *{box-sizing:border-box}body{font-family:Arial,sans-serif;margin:0;color:#172033}
        h1{margin:0 0 4px;font-size:20px}.meta{color:#667085;font-size:11px;line-height:1.5;margin-bottom:14px}
        table{width:100%;border-collapse:collapse;font-size:10px;table-layout:auto}
        thead{display:table-header-group}tr{break-inside:avoid}
        th{background:#637c93;color:#fff;text-align:left;padding:7px;border:1px solid #526b82;white-space:nowrap}
        td{padding:6px 7px;border:1px solid #d0d5dd;vertical-align:top}tbody tr:nth-child(even){background:#f8fafc}
        .category-group{break-after:avoid}.category-group td{background:#dbe8f3!important;color:#29455f;font-size:11px;font-weight:700;padding:7px 9px;border-color:#9fb5c8}
        .category-group span{float:right;font-size:9px;font-weight:600;color:#526b82}
        .numeric{text-align:right;white-space:nowrap}.empty{text-align:center;padding:24px;color:#667085}
        ${printOrientation === 'portrait' ? 'th,td,.numeric{white-space:normal;overflow-wrap:anywhere;padding:5px 3px}' : ''}
        .stock-low{color:#dc2626;font-weight:700}.stock-normal{color:#000}
        @media print{body{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
      </style></head><body>
      <h1>DOKTER AC MOBIL — Daftar Barang &amp; Jasa</h1>
      <div class="meta">Cabang: ${escapeHtml(branchName)} · Dicetak: ${escapeHtml(printedAt)} · ${filteredItems.length} item<br>Filter: ${escapeHtml(filterSummary)}</div>
      <table><thead><tr>${headers}</tr></thead><tbody>${rows}</tbody></table>
      <script>window.onload=()=>{window.focus();window.print()}<\/script></body></html>`);
    popup.document.close();
  };

  // ==================== CSV PARSER ====================
  const parseCSV = (text: string): string[][] => {
    const lines = text.split(/\r?\n/).filter(l => l.trim());
    return lines.map(line => {
      const result: string[] = [];
      let current = '';
      let inQuotes = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') {
          if (inQuotes && line[i + 1] === '"') { current += '"'; i++; }
          else inQuotes = !inQuotes;
        } else if (ch === ',' && !inQuotes) {
          result.push(current.trim());
          current = '';
        } else {
          current += ch;
        }
      }
      result.push(current.trim());
      return result;
    });
  };

  // ==================== ALIAS MAPPING UNTUK ACCURATE ONLINE ====================
  const fieldAliases: Record<string, string[]> = {
    kode: ['kode', 'kode barang', 'kode_barang', 'item code', 'code', 'kode item', 'sku', 'kode#'],
    nama: ['nama', 'nama barang', 'nama_barang', 'item name', 'name', 'deskripsi barang', 'nama jasa', 'nama barang/jasa'],
    deskripsi_nota: ['deskripsi nota', 'deskripsi_nota', 'nama nota', 'receipt description', 'invoice description'],
    barcode: ['barcode', 'barcode asli', 'ean', 'upc', 'kode barcode'],
    jenis: ['jenis', 'jenis barang', 'jenis_barang', 'tipe', 'type', 'item type', 'tipe barang'],
    kategori: ['kategori', 'kategori barang', 'kategori_barang', 'category', 'kelompok', 'group kategori', 'grup'],
    merek: ['merek', 'merek barang', 'merek_barang', 'brand', 'merk', 'merek barang/jasa'],
    satuan: ['satuan', 'sat', 'unit', 'uom', 'satu', 'satuan barang'],
    stok: ['stok', 'kts', 'kuantitas', 'qty', 'stok dapat dijual', 'stock', 'jumlah', 'kuantitas (gdng', 'kts (gdng', 'kts (gudang', 'stok gudang', 'quantity'],
    harga_beli: ['harga beli', 'harga_beli', 'beli', 'purchase price', 'hpp', 'cost', 'harga beli satuan', 'modal'],
    harga_jual: ['harga jual', 'harga_jual', 'jual', 'selling price', 'harga satuan', 'harga', 'sales price', 'harga jual satuan'],
    layanan_cepat: ['layanan cepat', 'layanan_cepat', 'quick', 'template', 'fast', 'layanan', 'quick service'],
    keterangan: ['keterangan', 'deskripsi', 'description', 'notes', 'catatan', 'ket', 'remark'],
  };

  const normalizeHeader = (h: string) => h.toLowerCase().trim().replace(/[_#]+/g, ' ').replace(/\s+/g, ' ').replace(/\([^)]*\)/g, '').trim();

  const findHeaderIndex = (headersLower: string[], field: string): number => {
    const aliases = fieldAliases[field] || [];
    // Exact match first
    for (let i = 0; i < headersLower.length; i++) {
      const h = normalizeHeader(headersLower[i]);
      for (const alias of aliases) {
        if (h === alias) return i;
      }
    }
    // Contains match
    for (let i = 0; i < headersLower.length; i++) {
      const h = normalizeHeader(headersLower[i]);
      for (const alias of aliases) {
        if (h.includes(alias) || alias.includes(h)) return i;
      }
    }
    return -1;
  };

  const parseNumber = (val: any): number => {
    if (val === null || val === undefined) return 0;
    const s = String(val).trim();
    if (!s || s === '-' || s.toLowerCase() === 'null') return 0;
    // Remove Rp, %, etc, keep digits, dot, comma, minus
    // Handle Indonesian format: 1.550.000 -> 1550000, 1,5 -> 1.5
    let cleaned = s.replace(/[^0-9,.\-]/g, '');
    // If contains both . and , -> assume . thousands and , decimal (1.234,56)
    // Remove . thousands, replace , with .
    if (cleaned.includes('.') && cleaned.includes(',')) {
      cleaned = cleaned.replace(/\./g, '').replace(',', '.');
    } else if (cleaned.includes(',') && !cleaned.includes('.')) {
      // Could be 1,000 -> if 3 digits after comma -> thousands, else decimal
      const parts = cleaned.split(',');
      if (parts[1] && parts[1].length === 3) {
        cleaned = cleaned.replace(/,/g, '');
      } else {
        cleaned = cleaned.replace(',', '.');
      }
    } else if (cleaned.includes('.')) {
      // If multiple dots like 1.550.000
      if ((cleaned.match(/\./g) || []).length > 1) {
        cleaned = cleaned.replace(/\./g, '');
      }
    }
    const n = parseFloat(cleaned);
    return isNaN(n) ? 0 : Math.floor(n); // use floor for qty/stock-like, but okay for price
  };

  const mapJenis = (raw: string): ItemType | null => {
    const v = String(raw).toLowerCase();
    if (v.includes('grup') || v.includes('group')) return 'Group';
    if (v.includes('jasa')) return 'Jasa';
    if (v.includes('non') && v.includes('persed')) return 'Non Persediaan';
    if (v.includes('non persediaan')) return 'Non Persediaan';
    if (v.includes('varian')) return 'Persediaan'; // Varian di Accurate = barang persediaan dengan varian
    if (v.includes('persed')) return 'Persediaan';
    // Fallback check exact
    if (['persediaan', 'jasa', 'non persediaan', 'group', 'grup'].includes(v.trim())) {
      if (v.trim() === 'grup') return 'Group';
      return (v.charAt(0).toUpperCase() + v.slice(1)) as ItemType;
    }
    return null;
  };

  const processRowsToPreview = (headersRaw: string[], dataRows: string[][]) => {
    const headersLower = headersRaw.map(h => h.toLowerCase().trim());
    const idxKode = findHeaderIndex(headersLower, 'kode');
    const idxNama = findHeaderIndex(headersLower, 'nama');
    const idxDeskripsiNota = findHeaderIndex(headersLower, 'deskripsi_nota');
    const idxBarcode = findHeaderIndex(headersLower, 'barcode');
    const idxJenis = findHeaderIndex(headersLower, 'jenis');
    const idxKategori = findHeaderIndex(headersLower, 'kategori');
    const idxMerek = findHeaderIndex(headersLower, 'merek');
    const idxSatuan = findHeaderIndex(headersLower, 'satuan');
    const idxHargaJual = findHeaderIndex(headersLower, 'harga_jual');
    const idxLayanan = findHeaderIndex(headersLower, 'layanan_cepat');
    const idxKet = findHeaderIndex(headersLower, 'keterangan');

    const isAccurateMode = headersLower.some(h => h.includes('kode barang') || h.includes('nama barang') || h.includes('jenis barang'));

    const errors: string[] = [];
    const preview: any[] = [];

    // Kategori baru yang dibuat selama proses import ini.
    // Key = nama kategori huruf kecil, supaya tidak terduplikasi antar baris.
    const newCategoryMap = new Map<string, ItemCategory>();
    let autoCatSeq = data.itemCategories.reduce((max, c) => {
      const n = parseInt(String(c.code).replace(/\D/g, '')) || 0;
      return n > max ? n : max;
    }, 0);

    if (idxKode === -1 || idxNama === -1) {
      setImportErrors([`Header wajib tidak ditemukan (butuh Kode Barang & Nama Barang). Terdeteksi header: ${headersRaw.join(', ')}. Untuk Accurate: pastikan export Barang & Jasa lengkap.`]);
      return;
    }

    dataRows.forEach((row, rowIdx) => {
      if (row.every(c => !String(c).trim())) return; // skip empty

      const getByIdx = (idx: number) => (idx >= 0 && idx < row.length ? String(row[idx] ?? '').trim() : '');

      const codeRaw = getByIdx(idxKode);
      const nameRaw = getByIdx(idxNama);
      const deskripsiNotaRaw = idxDeskripsiNota >= 0 ? getByIdx(idxDeskripsiNota) : '';
      const barcodeRaw = idxBarcode >= 0 ? getByIdx(idxBarcode) : '';
      const jenisRaw = idxJenis >= 0 ? getByIdx(idxJenis) : 'Persediaan';
      const kategoriRaw = idxKategori >= 0 ? getByIdx(idxKategori) : '';
      const merekRaw = idxMerek >= 0 ? getByIdx(idxMerek) : '';
      const satuanRaw = idxSatuan >= 0 ? getByIdx(idxSatuan) : 'PCS';
      const hargaJualRaw = idxHargaJual >= 0 ? getByIdx(idxHargaJual) : '0';
      const layananRaw = idxLayanan >= 0 ? getByIdx(idxLayanan) : '';
      const ketRaw = idxKet >= 0 ? getByIdx(idxKet) : '';

      const code = codeRaw.toUpperCase().trim();
      const name = formatItemName(nameRaw, data.settings);
      const kategori = kategoriRaw.trim();
      const merek = merekRaw.trim();
      const satuan = satuanRaw.toUpperCase() || 'PCS';
      const hargaJual = parseNumber(hargaJualRaw);
      const layananCepat = layananRaw.toLowerCase();

      // Jenis mapping
      let jenis: ItemType | null = mapJenis(jenisRaw);
      if (!jenis) {
        // Default fallback for Accurate: if no jenis column, assume Persediaan unless name contains JASA
        if (isAccurateMode) jenis = name.includes('JASA') || name.includes('BLOWER (INPUT)') ? 'Jasa' as ItemType : 'Persediaan';
        else jenis = 'Persediaan';
      }

      // Skip Group type from import (needs special handling)
      if (jenis === 'Group') {
        // For Group import from Accurate, treat as Group but with empty members - will need manual edit
        // Still allow but warn
      }

      const rowErrs: string[] = [];
      if (!code) rowErrs.push(`Baris ${rowIdx + 2}: kode kosong`);
      if (!name) rowErrs.push(`Baris ${rowIdx + 2}: nama kosong`);
      if (!jenis) rowErrs.push(`Baris ${rowIdx + 2}: jenis "${jenisRaw}" tidak dikenali`);

      // Kode barang wajib unik
      if (code && data.items.some(x => x.code.toUpperCase() === code)) {
        rowErrs.push(`Baris ${rowIdx + 2}: kode "${code}" sudah ada di sistem`);
      }
      if (code && preview.some(x => x.code === code)) {
        rowErrs.push(`Baris ${rowIdx + 2}: kode "${code}" duplikat dalam file`);
      }

      // Nama barang/jasa wajib unik
      if (name && data.items.some(x => x.name.trim().toUpperCase() === name.toUpperCase())) {
        const existing = data.items.find(x => x.name.trim().toUpperCase() === name.toUpperCase());
        rowErrs.push(`Baris ${rowIdx + 2}: nama "${name}" sudah ada di sistem (kode ${existing?.code})`);
      }
      if (name && preview.some(x => x.name === name)) {
        rowErrs.push(`Baris ${rowIdx + 2}: nama "${name}" duplikat dalam file`);
      }
      if (barcodeRaw && data.items.some(x => (x.barcode || '') === barcodeRaw)) {
        rowErrs.push(`Baris ${rowIdx + 2}: barcode "${barcodeRaw}" sudah ada di sistem`);
      }
      if (barcodeRaw && preview.some(x => x.barcode === barcodeRaw)) {
        rowErrs.push(`Baris ${rowIdx + 2}: barcode "${barcodeRaw}" duplikat dalam file`);
      }

      // Untuk Accurate: Varian tetap bisa diimport sebagai Persediaan (hanya info)
      if (jenisRaw.toLowerCase().includes('varian')) {
        jenis = 'Persediaan';
      }

      if (rowErrs.length > 0) {
        errors.push(...rowErrs);
        return;
      }

      // ---- Resolusi kategori (anti-duplikat) ----
      const katKey = kategori.toLowerCase();
      let category: ItemCategory | undefined;
      let isNewCategory = false;

      if (kategori) {
        // 1) Cari di kategori yang sudah tersimpan di sistem
        category = data.itemCategories.find(
          c => c.name.trim().toLowerCase() === katKey || c.code.trim().toLowerCase() === katKey
        );

        // 2) Cari di kategori yang baru dibuat pada file import ini
        if (!category && newCategoryMap.has(katKey)) {
          category = newCategoryMap.get(katKey);
        }

        // 3) Belum ada di mana pun -> buat sekali saja, lalu simpan ke map
        if (!category) {
          autoCatSeq += 1;
          category = {
            id: `${Date.now()}-cat-${autoCatSeq}`,
            code: `KAT-${String(autoCatSeq).padStart(3, '0')}`,
            name: kategori,
            type: 'Semua',
            description: 'Dibuat otomatis saat import',
            isActive: true,
          };
          newCategoryMap.set(katKey, category);
          isNewCategory = true; // hanya baris pertama yang menandai kategori ini baru
        }
      }

      if (!category) {
        category = data.itemCategories[0];
      }

      preview.push({
        _isNewCategory: isNewCategory,
        _category: category,
        _isAccurate: isAccurateMode,
        code, name,
        type: jenis as ItemType,
        categoryId: category?.id || '',
        categoryName: category?.name || '',
        brand: merek === '-' || merek.toLowerCase() === 'null' ? '' : merek,
        unit: satuan || 'PCS',
        stock: 0,
        sellableStock: 0,
        purchasePrice: 0,
        sellingPrice: hargaJual,
        isActive: true,
        isQuickService: ['ya', 'yes', 'y', '1', 'true', 'cepat'].includes(layananCepat) || (jenis === 'Jasa' && isAccurateMode), // auto quick service for Jasa from Accurate
        description: ketRaw,
        receiptDescription: deskripsiNotaRaw || name,
        barcode: barcodeRaw,
      });
    });

    setImportPreview(preview);
    setImportErrors(errors);
    if (preview.length > 0 && errors.length === 0 && isAccurateMode) {
      // Actually setAccurate flag is internal, but we used local variable; we should detect again?
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportErrors([]);
    setImportSuccess('');
    setImportPreview([]);

    const fileName = file.name.toLowerCase();
    const isExcel = fileName.endsWith('.xlsx');

    try {
      if (isExcel) {
        // Gunakan parser XLSX yang tidak membawa advisori keamanan SheetJS.
        const { default: readXlsxFile } = await import('read-excel-file');
        const parsedRows = await readXlsxFile(file);
        const rows: string[][] = parsedRows.map(row => row.map(value => value == null ? '' : String(value)));
        if (rows.length < 2) {
          setImportErrors(['File Excel kosong atau hanya berisi header']);
          return;
        }
        const headers = rows[0];
        const dataRows = rows.slice(1);
        processRowsToPreview(headers, dataRows);
      } else {
        // CSV/TXT
        const reader = new FileReader();
        reader.onload = (ev) => {
          try {
            const text = ev.target?.result as string;
            const rows = parseCSV(text);
            if (rows.length < 2) {
              setImportErrors(['File CSV kosong atau hanya berisi header']);
              return;
            }
            const headers = rows[0];
            const dataRows = rows.slice(1);
            processRowsToPreview(headers, dataRows);
          } catch (err: any) {
            setImportErrors(['Gagal parse file CSV: ' + err.message]);
          }
        };
        reader.readAsText(file, 'UTF-8');
      }
    } catch (err: any) {
      setImportErrors(['Gagal membaca file: ' + err.message]);
    } finally {
      // Reset input so same file can be re-uploaded
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const confirmImport = async () => {
    if (importPreview.length === 0) return;
    const processId = startSystemProcess('Import Barang & Jasa', `0 dari ${importPreview.length} baris`);
    let success = 0, failed = 0;
    const createdCategoryIds = new Set<string>();

    const createdCategoryNames = new Set(
      data.itemCategories.map(c => c.name.trim().toLowerCase())
    );

    for (let rowIndex = 0; rowIndex < importPreview.length; rowIndex++) {
      const row = importPreview[rowIndex];
      try {
        // Kategori hanya dibuat sekali: cek berdasarkan ID dan nama.
        const catName = String(row._category?.name || '').trim().toLowerCase();
        if (
          row._isNewCategory &&
          row._category &&
          !createdCategoryIds.has(row._category.id) &&
          !createdCategoryNames.has(catName)
        ) {
          await addItemCategory({
            id: row._category.id, code: row._category.code, name: row._category.name,
            type: 'Semua', description: row._category.description, isActive: row._category.isActive
          });
          createdCategoryIds.add(row._category.id);
          createdCategoryNames.add(catName);
        }
        await addItem({
          id: Date.now().toString() + Math.random().toString(36).slice(2, 5),
          code: row.code, name: row.name, categoryId: row.categoryId, categoryName: row.categoryName,
          type: row.type, brand: row.brand, unit: row.unit,
          stock: row.stock, sellableStock: row.sellableStock,
          purchasePrice: row.purchasePrice, sellingPrice: row.sellingPrice,
          isActive: row.isActive, isQuickService: row.isQuickService,
          description: row.description,
          receiptDescription: row.receiptDescription,
          barcode: row.barcode,
          branchId: resolveBranchId(),
        });
        success++;
      } catch (err) {
        failed++;
      }
      updateSystemProcess(processId, ((rowIndex + 1) / importPreview.length) * 100, `${rowIndex + 1} dari ${importPreview.length} baris`);
    }
    if (success === 0 && failed > 0) failSystemProcess(processId, `${failed} baris gagal diimport`);
    else finishSystemProcess(processId, `${success} berhasil${failed > 0 ? `, ${failed} gagal` : ''}`);
    setImportSuccess(`✅ ${success} barang berhasil diimport${failed > 0 ? `, ${failed} gagal` : ''}!`);
    setImportPreview([]);
    setTimeout(() => {
      setShowImportModal(false);
      setImportSuccess('');
    }, 3000);
  };

  const toggleGroup = (id: string) => {
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const formatCurrency = (v: number) => `Rp ${v.toLocaleString('id-ID')}`;
  const canVerifyItems = Boolean(currentUser?.isOwner) || String(currentUser?.roleName || '').toLowerCase().includes('admin');
  const pendingItems = data.items.filter(item => item.verificationStatus === 'Pending');
  const itemWarehouseRows = editingItem
    ? data.warehouses
        .filter(warehouse => warehouse.isActive && !warehouse.isSystem && (currentBranchId === 'ALL' || warehouse.branchId === currentBranchId))
        .map(warehouse => {
          const stock = data.warehouseStocks.find(row => row.warehouseId === warehouse.id && row.itemId === editingItem.id);
          const quantity = Number(stock?.quantity || 0);
          const reserved = Number(stock?.reservedQuantity || 0);
          return { warehouse, quantity, reserved, available: quantity - reserved };
        })
        .sort((a, b) => a.warehouse.name.localeCompare(b.warehouse.name, 'id'))
    : [];
  const loadItemMovements = async () => {
    if (!editingItem) return;
    setMovementLoading(true);setMovementError('');
    const query = new URLSearchParams({ itemId: editingItem.id, dateFrom: movementDateFrom, dateTo: movementDateTo });
    if (movementWarehouseId) query.set('warehouseId', movementWarehouseId);
    if (movementSearch.trim()) query.set('search', movementSearch.trim());
    const response = await api.get<StockMovement[]>(`stock-movements?${query.toString()}`);
    if (response.success) setItemMovementRows(response.data || []);
    else { setItemMovementRows([]); setMovementError(response.message || 'Data mutasi gagal dimuat.'); }
    setMovementLoading(false);
  };
  const loadWarehouseBalances = async () => {
    if (!editingItem) return;
    setMovementLoading(true);setMovementError('');setWarehouseBalanceById({});
    try {
      const pairs = await Promise.all(itemWarehouseRows.map(async ({ warehouse }) => {
        const query = new URLSearchParams({ itemId: editingItem.id, warehouseId: warehouse.id, dateTo: movementDateTo });
        const response = await api.get<StockMovement[]>(`stock-movements?${query.toString()}`);
        if (!response.success) throw new Error(response.message || 'Saldo gudang gagal dimuat.');
        return [warehouse.id, Number(response.data?.[0]?.balance || 0)] as const;
      }));
      setWarehouseBalanceById(Object.fromEntries(pairs));
    } catch (error: any) {
      setWarehouseBalanceById({});setMovementError(error?.message || 'Saldo gudang gagal dimuat.');
    } finally { setMovementLoading(false); }
  };
  const movementIncoming = itemMovementRows.reduce((total, movement) => total + Number(movement.incoming || 0), 0);
  const movementOutgoing = itemMovementRows.reduce((total, movement) => total + Number(movement.outgoing || 0), 0);
  const oldestMovement = itemMovementRows[itemMovementRows.length - 1];
  const movementOpening = oldestMovement ? Number(oldestMovement.balance ?? 0)
    - Number(oldestMovement.incoming || 0) + Number(oldestMovement.outgoing || 0) : null;
  const movementClosing = itemMovementRows.length ? Number(itemMovementRows[0].balance ?? 0) : null;

  const brandOrderMode=itemBrands[0]?.orderMode||'auto';
  const brandKeyword=brandSearch.trim().toLowerCase();
  const shownItemBrands=itemBrands.filter(row=>`${row.code} ${row.name}`.toLowerCase().includes(brandKeyword));
  const openBrandEditor=(row?:ItemBrandMaster)=>{setBrandForm(row?{id:row.id,code:row.code,name:row.name,description:row.description||'',isActive:row.isActive}:{id:'',code:'',name:'',description:'',isActive:true});setBrandOrder(row?String(row.sortOrder||''):'');setBrandEditorOpen(true);};
  const closeBrandModal=()=>{setShowBrandModal(false);setBrandEditorOpen(false);setBrandSearch('');};
  const changeBrandOrderMode=async(orderMode:string)=>{const result=await api.update('item-brands','order-mode',{orderMode});if(!result.success)return window.alert(result.message||'Urutan gagal diubah');await loadItemBrands();};
  const saveItemBrand=async(e:React.FormEvent)=>{e.preventDefault();const payload={...brandForm,code:brandForm.code.trim().toUpperCase(),name:brandForm.name.trim().toUpperCase(),sortOrder:Number(brandOrder)||0};if(!payload.name)return window.alert('Nama merek wajib diisi');if(payload.id&&!hasPermission('item:edit'))return window.alert('Anda tidak memiliki izin mengubah merek barang');if(!payload.id&&!hasPermission('item:create'))return window.alert('Anda tidak memiliki izin menambah merek barang');const result=payload.id?await api.update('item-brands',payload.id,payload):await api.create('item-brands',{...payload,id:`IB-${Date.now()}`});if(!result.success)return window.alert(result.message||'Merek gagal disimpan');setBrandEditorOpen(false);await loadItemBrands();if(!payload.id&&showItemModal&&result.data?.id)setItemForm(current=>({...current,itemBrandId:result.data.id,brand:payload.name}));};
  const removeItemBrand=async(brand:ItemBrandMaster)=>{if(!hasPermission('item:delete'))return window.alert('Anda tidak memiliki izin menghapus merek barang');if(!await askAccurateConfirmation({title:'Konfirmasi Penghapusan',message:`Hapus merek ${brand.name}?`,confirmLabel:'Hapus',destructive:true}))return;const result=await api.remove('item-brands',brand.id);if(!result.success)return window.alert(result.message||'Merek gagal dihapus');setBrandEditorOpen(false);await loadItemBrands();};

  useEffect(() => {
    if (showItemModal && itemFormTab === 'movement' && editingItem) void loadItemMovements();
    if (showItemModal && itemFormTab === 'warehouse' && editingItem) void loadWarehouseBalances();
    // Filter diterapkan hanya ketika tab dibuka atau tombol Refresh ditekan.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showItemModal, itemFormTab, editingItem?.id]);
  const verifyPendingItem = async (itemId: string, targetItemId?: string) => {
    const item = pendingItems.find(row => row.id === itemId);
    const target = targetItemId ? data.items.find(row => row.id === targetItemId) : undefined;
    if (targetItemId && !await askAccurateConfirmation({ title: 'Gabungkan Barang', message: `Gabungkan ${item?.code || 'barang ini'} ke ${target?.code || 'master tujuan'}? Stok dan referensi transaksi akan dipindahkan ke master tujuan.`, confirmLabel: 'Gabungkan' })) return;
    setVerifyingItemId(itemId);
    setVerificationFeedback({ type: 'info', message: targetItemId ? 'Sedang menggabungkan barang dan memindahkan stok…' : 'Sedang memverifikasi barang…' });
    try {
      const response = await api.update('items', itemId, targetItemId ? { action: 'merge', targetItemId } : { action: 'verify' });
      if (!response.success) throw new Error(response.message || (targetItemId ? 'Barang gagal digabungkan.' : 'Barang gagal diverifikasi.'));
      await refreshData();
      setMergeTargets(current => { const next = { ...current }; delete next[itemId]; return next; });
      setVerificationFeedback({ type: 'success', message: response.message || (targetItemId ? 'Barang berhasil digabungkan.' : 'Barang berhasil diverifikasi.') });
    } catch (error: any) {
      setVerificationFeedback({ type: 'error', message: error?.message || 'Verifikasi barang gagal.' });
    } finally {
      setVerifyingItemId('');
    }
  };
  const deletePendingItem = async (itemId: string) => {
    const item = pendingItems.find(row => row.id === itemId);
    if (!item || !await askAccurateConfirmation({ title: 'Konfirmasi Penghapusan', message: `Hapus barang Pending ${item.code} — ${item.name}?\n\nTindakan ini hanya berhasil jika barang belum dipakai dalam penerimaan/transaksi dan tidak memiliki stok.`, confirmLabel: 'Hapus', destructive: true })) return;
    setVerifyingItemId(itemId);
    setVerificationFeedback({ type: 'info', message: 'Sedang memeriksa dan menghapus barang Pending…' });
    try {
      const response = await api.remove('items', itemId);
      if (!response.success) throw new Error(response.message || 'Barang Pending gagal dihapus.');
      await refreshData();
      setMergeTargets(current => { const next = { ...current }; delete next[itemId]; return next; });
      setVerificationFeedback({ type: 'success', message: response.message || 'Barang Pending berhasil dihapus.' });
    } catch (error: any) {
      setVerificationFeedback({ type: 'error', message: error?.message || 'Barang Pending gagal dihapus.' });
    } finally {
      setVerifyingItemId('');
    }
  };


  const carBrandFilter = <SearchableMultiSelect label="Merek mobil" allLabel="Semua mobil" values={filterCarBrandIds} options={carOptions.brandIds} optionLabel={carBrandName} onChange={values => { setFilterCarBrandIds(values); setFilterCarModels([]); setFilterCarCcs([]); }}/>;
  const primaryFilterFields = <>
    {carBrandFilter}
    <SearchableMultiSelect label="Kategori" allLabel="Semua kategori" values={categoryIds} options={data.itemCategories.map(category => category.id)}
      optionLabel={id => data.itemCategories.find(category => category.id === id)?.name || id} onChange={setCategoryIds}/>
    <select aria-label="Gudang" value={warehouseId} onChange={event => setWarehouseId(event.target.value)}><option value="">Semua gudang</option>{stockWarehouses.map(warehouse => <option key={warehouse.id} value={warehouse.id}>{warehouse.name}</option>)}</select>
  </>;


  const stockHidden = openSections.stock ? '' : 'max-sm:hidden';
  const moreHidden = openSections.more ? '' : 'max-sm:hidden';
  const sectionToggle = (key: 'stock' | 'more', title: string, order: string) => (
    <button type="button" aria-expanded={openSections[key]} onClick={() => setOpenSections(current => ({ ...current, [key]: !current[key] }))} className={`${order} mt-4 flex h-11 w-full items-center justify-between border-t border-slate-200 text-sm font-semibold text-slate-900 sm:hidden`}>
      {title}<ChevronDown className={`h-4 w-4 text-blue-600 ${openSections[key] ? 'rotate-180' : ''}`} />
    </button>
  );

  const columnMenuContent = <>
    <div className="lg:hidden"><label><input type="checkbox" checked={compactMobile} onChange={event => setCompactMobile(event.target.checked)}/>Tampilan ringkas di ponsel</label></div>
    {[...(Object.keys(itemColumnLabels) as ItemColumn[]), ...warehouseColumns].map(column => <label key={column}>
      <input type="checkbox" checked={itemTableColumns.includes(column)} disabled={column === 'name'} onChange={event => setColumnVisible(column, event.target.checked)}/>{columnLabel(column)}
    </label>)}
    {itemTableColumns.includes('used90d') && <label className="item-column-period">Periode Terjual/Terpakai<input type="text" inputMode="numeric" maxLength={3} aria-label="Periode terjual (hari)" value={usagePeriod} onChange={(e) => setUsagePeriod(e.target.value.replace(/\D/g, ''))}/>hari</label>}
    <button type="button" onClick={resetColumns}>Kembalikan default</button>
  </>;
  const phoneMenuItems: PhoneMenuItem[] = [
    ...(hasPermission('item:create') ? [{ key: 'new', label: 'Barang Baru', icon: <Plus size={18}/>, onSelect: () => openItemModal() }] : []),
    { key: 'refresh', label: 'Muat ulang', icon: <RefreshCw size={18}/>, onSelect: () => void refreshData() },
    { key: 'categories', label: 'Kelola kategori', icon: <FolderTree size={18}/>, onSelect: () => setShowCategoryList(true) },
    { key: 'brands', label: 'Kelola merek', icon: <Tags size={18}/>, onSelect: () => setShowBrandModal(true) },
    ...(canVerifyItems ? [{ key: 'verify', label: 'Menunggu Verifikasi', icon: <CheckCircle2 size={18}/>, badge: pendingItems.length, onSelect: () => setItemListTab('verification') }] : []),
    { key: 'print', label: 'Cetak', icon: <Printer size={18}/>, onSelect: () => setShowPrintOptions(true) },
    { key: 'download', label: 'Unduh', icon: <Download size={18}/>, onSelect: exportCurrentData },
    ...(hasPermission('item:create') ? [{ key: 'upload', label: 'Impor', icon: <Upload size={18}/>, onSelect: () => { setShowImportModal(true); setImportPreview([]); setImportErrors([]); setImportSuccess(''); } }] : []),
    { key: 'columns', label: 'Pilih kolom', icon: <Columns3 size={18}/>, onSelect: () => setShowPhoneColumns(true) },
  ];

  return (
    <div className={!showItemModal && itemListTab === 'list' ? 'app-module-page inventory-list-page' : 'app-module-page'}>
      {accurateDialogs}
      <DocumentTabBar label="Tab Barang & Jasa" activeKey={showItemModal ? editingItem?.id ?? 'entry' : itemListTab}>
        <button type="button" onClick={() => { setShowItemModal(false); setItemListTab('list'); }} aria-current={!showItemModal && itemListTab === 'list' ? 'page' : undefined} title="Daftar Barang & Jasa" className={ui.childListTab}>
          <List className="h-5 w-5" />
        </button>
        {!showItemModal && itemListTab === 'verification' && (
          <div className={`${childTabClass(true)} gap-2 px-4 text-sm`}>
            <span aria-current="page">Menunggu Verifikasi ({pendingItems.length})</span>
            <button type="button" onClick={() => setItemListTab('list')} aria-label="Tutup Menunggu Verifikasi" className="ml-1 text-slate-500 hover:text-red-600"><X className="h-4 w-4" /></button>
          </div>
        )}
        {showItemModal && (
          <div className={`${childTabClass(true)} gap-2 px-4 text-sm`}>
            <span aria-current="page" className="max-w-[340px] truncate" title={editingItem?.name}>{editingItem ? editingItem.name : 'Data Baru'}</span>
            <button type="button" onClick={() => setShowItemModal(false)} className="ml-1 text-slate-500 hover:text-red-600"><X className="h-4 w-4" /></button>
          </div>
        )}
        {!showItemModal && itemListTab === 'list' && <PhoneKebabMenu label="Menu Barang & Jasa" items={phoneMenuItems} />}
      </DocumentTabBar>
      <div className="app-module-panel app-fill-stack">
      {!showItemModal && <div className={itemListTab === 'list' ? 'app-fill-stack' : 'app-fill-stack space-y-3 px-1 lg:space-y-0 lg:px-0'}>
      {itemListTab === 'verification' && <section className="min-h-[560px] border border-slate-300 bg-[#eeeeee] p-4">
        <div className="mb-4"><h3 className="text-lg font-semibold text-slate-900">Verifikasi Barang Baru</h3><p className="text-sm text-slate-600">Sahkan jika data benar, atau gabungkan ke master lama jika barang ternyata duplikat.</p></div>
        {verificationFeedback && <div role="status" aria-live="polite" className={`mb-3 flex items-center gap-2 rounded border px-3 py-2 text-sm font-medium ${verificationFeedback.type === 'success' ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : verificationFeedback.type === 'error' ? 'border-red-300 bg-red-50 text-red-800' : 'border-blue-300 bg-blue-50 text-blue-800'}`}>{verificationFeedback.type === 'success' ? <CheckCircle2 className="h-5 w-5 shrink-0"/> : <AlertCircle className="h-5 w-5 shrink-0"/>}<span>{verificationFeedback.message}</span><button type="button" onClick={() => setVerificationFeedback(null)} className="ml-auto rounded p-1 hover:bg-black/5" aria-label="Tutup pemberitahuan"><X className="h-4 w-4"/></button></div>}
        <div className="overflow-x-auto rounded-t-lg border border-slate-300 bg-white">
          <div className="grid min-w-[1140px] grid-cols-[160px_minmax(240px,1fr)_170px_minmax(280px,1fr)_300px] bg-[#637c93] px-3 py-2.5 text-sm font-semibold text-white"><span>Kode Barang</span><span>Nama Barang</span><span>Kategori / Stok</span><span>Master Tujuan</span><span>Aksi</span></div>
          {pendingItems.map(item => <div key={item.id} className="grid min-w-[1140px] grid-cols-[160px_minmax(240px,1fr)_170px_minmax(280px,1fr)_300px] items-center border-b border-slate-300 px-3 py-2 text-sm odd:bg-white even:bg-slate-50">
            <span className="font-mono text-blue-700">{item.code}</span><span className="font-medium">{item.name}</span><span className="text-xs text-slate-600">{item.categoryName}<br/>{item.stock} {item.unit}</span>
            <select value={mergeTargets[item.id] || ''} onChange={event => setMergeTargets(current => ({ ...current, [item.id]: event.target.value }))} className="mr-3 h-9 rounded border border-slate-300 bg-white px-2"><option value="">Pilih jika barang duplikat...</option>{data.items.filter(target => target.id !== item.id && target.isActive && target.verificationStatus !== 'Pending' && target.verificationStatus !== 'Merged' && target.type === 'Persediaan').map(target => <option key={target.id} value={target.id}>{target.code} — {target.name}</option>)}</select>
            <div className="flex gap-2"><button disabled={Boolean(verifyingItemId)} onClick={() => verifyPendingItem(item.id)} className="rounded bg-emerald-600 px-3 py-2 font-semibold text-white disabled:cursor-wait disabled:opacity-50">{verifyingItemId === item.id ? 'Memproses…' : 'Verifikasi'}</button><button disabled={!mergeTargets[item.id] || Boolean(verifyingItemId)} onClick={() => verifyPendingItem(item.id, mergeTargets[item.id])} className="rounded bg-amber-600 px-3 py-2 font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40">{verifyingItemId === item.id && mergeTargets[item.id] ? 'Memproses…' : 'Gabungkan'}</button><button disabled={Boolean(verifyingItemId)} onClick={() => deletePendingItem(item.id)} className="flex items-center gap-1 rounded border border-red-500 bg-white px-3 py-2 font-semibold text-red-600 hover:bg-red-50 disabled:cursor-wait disabled:opacity-50"><Trash2 className="h-4 w-4"/>Hapus</button></div>
          </div>)}
          {!pendingItems.length && <div className="py-24 text-center text-slate-500"><CheckCircle2 className="mx-auto mb-3 h-12 w-12 text-emerald-400"/>Tidak ada barang yang menunggu verifikasi.</div>}
        </div>
      </section>}
      <div className={`app-fill-stack item-master-list ${itemListTab === 'list' ? '' : 'hidden'}`}>
      <InventoryListToolbar name="Barang & Jasa" search={search} onSearch={setSearch} placeholder="Cari nama, kode, part… atau stok =0, <0, >1, <=min"
        searchHint="Contoh pencarian stok: =0, <0, >1, !=0, <=min, =min, >=min. Pisahkan dengan koma untuk mencari beberapa kondisi."
        count={filteredItems.length} filterCount={activeFilterCount} clearFilters={resetItemFilters} applyLabel={`Tampilkan ${filteredItems.length.toLocaleString('id-ID')} hasil`}
        compact={{ badge: canVerifyItems ? pendingItems.length : 0, hideColumns: true, hideMore: true }}
        primaryFilters={<div className="item-master-primary-filters">{primaryFilterFields}</div>}
        filters={<>
            <div className="item-filter-group" role="group" aria-label="Stok dan barang">
              <div className="item-filter-mobile"><label>Gudang<select aria-label="Gudang" value={warehouseId} onChange={event => setWarehouseId(event.target.value)}><option value="">Semua gudang</option>{stockWarehouses.map(warehouse => <option key={warehouse.id} value={warehouse.id}>{warehouse.name}</option>)}</select></label></div>

              <div className="item-filter-field"><span>Merek barang</span><SearchableMultiSelect label="Merek" allLabel="Semua merek" values={filterBrands} options={brands} onChange={setFilterBrands}/></div>
              <label>Tipe persediaan<select aria-label="Tipe persediaan" value={filterType} onChange={event => setFilterType(event.target.value)}><option value="">Semua tipe</option>{allItemTypes.map(type => <option key={type} value={type}>{type}</option>)}</select></label>
              <label style={{ gridColumn: '1 / -1', display: 'flex', flexDirection: 'row', alignItems: 'center', gap: 8, cursor: 'pointer', fontWeight: 400, color: '#1e293b' }}><input type="checkbox" checked={filterActive !== 'active'} onChange={event => setFilterActive(event.target.checked ? 'all' : 'active')} style={{ width: 16, height: 16 }} /><span>Tampilkan yang nonaktif</span></label>
            </div>
            <div className="item-filter-group" role="group" aria-label="Kecocokan mobil">
              <div className="item-filter-mobile"><div className="item-filter-field"><span>Mobil</span>{carBrandFilter}</div></div>
              <div className="item-filter-field" style={{ gridColumn: '1 / -1' }}><span>Tipe mobil</span><SearchableMultiSelect label="Tipe mobil" allLabel="Semua tipe mobil" values={filterCarModels} options={carOptions.models} onChange={values => { setFilterCarModels(values); setFilterCarCcs([]); }}/></div>

            </div>
        </>}
        actions={<>
          {hasPermission('item:create') && <button type="button" className="stock-movement-tool-button mobile-primary-tool phone-hidden" title="Barang Baru" aria-label="Barang Baru" onClick={() => openItemModal()}><Plus size={20}/></button>}
        </>}
        searchAddon={<button type="button" className="stock-movement-tool-button mobile-primary-tool" title="Scan barcode" aria-label="Scan barcode" onClick={() => { scanFeedback.unlock(); setScanMiss(null); setShowScanner(true); }}><ScanBarcode size={20}/></button>}
        actionsAfterSearch={<>
          <button type="button" className="stock-movement-tool-button phone-hidden" title="Muat ulang daftar" onClick={() => void refreshData()}><RefreshCw size={18}/></button>
          <button type="button" className="stock-movement-tool-button phone-hidden" title="Kelola kategori" aria-label="Kelola kategori" onClick={() => setShowCategoryList(true)}><FolderTree size={18}/></button>
          <button type="button" className="stock-movement-tool-button phone-hidden" title="Kelola merek" aria-label="Kelola merek" data-item-brand-master-trigger onClick={() => setShowBrandModal(true)}><Tags size={18}/></button>
          {canVerifyItems && <button type="button" className="stock-movement-tool-button item-verify-tool phone-hidden" title={`Menunggu Verifikasi (${pendingItems.length})`} aria-label={`Menunggu Verifikasi, ${pendingItems.length} barang`} onClick={() => setItemListTab('verification')}><CheckCircle2 size={18}/>{pendingItems.length > 0 && <span className="item-verify-count">{pendingItems.length}</span>}</button>}
        </>}
        tools={<>
          <button type="button" className="stock-movement-tool-button phone-hidden" title="Cetak / Simpan PDF sesuai filter" onClick={() => setShowPrintOptions(true)}><Printer size={18}/></button>
          <button type="button" className="stock-movement-tool-button phone-hidden" title="Ekspor seluruh master barang dan jasa (CSV, tanpa paket)" onClick={exportCurrentData}><Download size={18}/></button>
          {hasPermission('item:create') && <>
            <button type="button" className="stock-movement-tool-button phone-hidden" title="Impor barang dan jasa" onClick={() => { setShowImportModal(true); setImportPreview([]); setImportErrors([]); setImportSuccess(''); }}><Upload size={18}/></button>
          </>}
        </>}
        columns={columnMenuContent}/>
      <div className="item-phone-filters">
        <SearchableMultiSelect label="Kategori" allLabel="Semua kategori" values={categoryIds} options={data.itemCategories.map(category => category.id)} optionLabel={id => data.itemCategories.find(category => category.id === id)?.name || id} onChange={setCategoryIds}/>
        {carBrandFilter}
      </div>
      {showPhoneColumns && <div className="fixed inset-0 z-[70] flex items-end bg-black/40 sm:hidden" onClick={() => setShowPhoneColumns(false)}><div role="dialog" aria-label="Pilih kolom" className="stock-movement-column-menu max-h-[70dvh] w-full overflow-y-auto rounded-t-xl bg-white p-4" style={{ position: 'static' }} onClick={event => event.stopPropagation()}><div className="mb-2 flex items-center justify-between"><b>Pilih kolom</b><button type="button" onClick={() => setShowPhoneColumns(false)} aria-label="Tutup"><X size={18}/></button></div>{columnMenuContent}</div></div>}
      {compactMobile && (
        <div className="inventory-list-cards lg:hidden">
          <div className="grid grid-cols-[minmax(0,1fr)_64px_44px] items-center gap-2 bg-[#60778e] px-2 py-2 text-[10px] font-semibold uppercase text-white">
            <span>Barang/Jasa</span><span className="text-center">Stok</span><span className="text-center">{canOrder ? 'Order' : ''}</span>
          </div>
          <div className="divide-y divide-slate-200">
            {filteredItems.length === 0 ? <div className="px-4 py-16 text-center text-sm text-slate-500">Tidak ada barang/jasa ditemukan</div> : itemPage.visibleRows.map((item, rowIndex) => (
              <div key={item.id} tabIndex={0} onClick={() => openItemModal(item)} onKeyDown={event => {
                if (event.currentTarget === event.target && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); openItemModal(item); }
              }} className={`grid cursor-pointer grid-cols-[minmax(0,1fr)_64px_44px] items-center gap-2 px-2 py-2.5 text-xs ${!item.isActive ? 'bg-red-50/60 opacity-75' : rowIndex % 2 ? 'bg-slate-50' : 'bg-white'}`}>
                <div className="min-w-0"><p className="line-clamp-2 font-semibold leading-4 text-slate-900">{item.name}</p><p className="mt-0.5 truncate font-mono text-[10px] text-slate-500">{item.code}</p><p className="truncate text-[10px] text-slate-600" title={item.categoryName}>{item.categoryName}</p>{itemTableColumns.includes('barcode') && item.barcode && <p className="truncate font-mono text-[10px] text-slate-600" title={item.barcode}>Barcode: {item.barcode}</p>}</div>
                <div className="text-center font-semibold tabular-nums"><span className={stockColor(item)}>{item.type === 'Persediaan' ? displayStock(item) : '—'}</span><span className="ml-1 text-[10px] font-normal text-slate-500">{item.unit}</span>{itemTableColumns.includes('minimumStock') && <p className="text-[10px] font-normal text-slate-600">Min: {item.type === 'Persediaan' ? branchMinimum(item) : '—'}</p>}</div>
                <div className="flex flex-col items-center gap-1" onClick={(event) => event.stopPropagation()}>{orderButton(item, true)}</div>
              </div>
            ))}
          </div>
        </div>
      )}
      <div className={`app-table-scroll app-table-scroll--fill inventory-report-table stock-movement-paper inventory-document-table${compactMobile ? ' hidden lg:block' : ''}`}>
        <table style={{minWidth: tableMinWidth + (canOrder ? 104 : 0)}}>
          <colgroup><col style={{width: 40}}/>{itemTableColumns.map(column => <col key={column} style={{width: columnWidths[column]}}/>)}{canOrder && <col style={{width: 104}}/>}</colgroup>
          <thead><tr><th scope="col" aria-label="Isi paket"/>
            {itemTableColumns.map(column => <InventoryColumnHeader key={column} column={column} label={column === 'code' ? 'Kode Barang' : column === 'used90d' ? `Terjual/Terpakai${usagePeriodSuffix}` : columnLabel(column)}
              className={['price', 'purchasePrice', 'stock', 'minimumStock', 'used90d'].includes(column) || column.startsWith('stock@') ? 'numeric' : undefined}
              sort={sortConfig} onMove={moveColumn} onResize={beginColumnResize} onResetWidth={resetColumnWidth}
              onSort={column === 'actions' ? undefined : key => setSortConfig(current => ({key, direction: current.key === key && current.direction === 'asc' ? 'desc' : 'asc'}))}/>)}
            {canOrder && <th scope="col" className="sticky right-0 z-10 text-center">Order</th>}
          </tr></thead>
            <tbody className="divide-y divide-gray-200">
              {filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={itemTableColumns.length + (canOrder ? 2 : 1)} className="px-6 py-12 text-center text-gray-500">
                    <Boxes className="mx-auto mb-3 h-12 w-12 text-gray-300" />
                    Tidak ada barang/jasa ditemukan
                  </td>
                </tr>
              ) : itemPage.visibleRows.map((item, rowIndex) => {
                const isGroup = item.type === 'Group' && item.groupMembers && item.groupMembers.length > 0;
                const expanded = expandedGroups.has(item.id);
                return (
                  <Fragment key={item.id}>
                    <tr tabIndex={0} onClick={() => openItemModal(item)} onKeyDown={event => {
                      if (event.currentTarget === event.target && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); openItemModal(item); }
                    }} className={`cursor-pointer ${!item.isActive ? 'bg-red-50/50 opacity-75' : rowIndex % 2 ? 'bg-slate-50' : 'bg-white'}`}>
                      <td>{isGroup && <button type="button" aria-label={`Isi paket ${item.name}`} aria-expanded={expanded} onClick={event => { event.stopPropagation(); toggleGroup(item.id); }}>
                        {expanded ? <ChevronUp size={16}/> : <ChevronDown size={16}/>}
                      </button>}</td>
                        {itemTableColumns.map(column => {
                          const base = 'text-[13px] leading-5 text-slate-800';
                          if (column.startsWith('stock@')) return <td key={column} className={`${base} text-right tabular-nums`}>{item.type === 'Persediaan' ? quantityAt(item, column.slice(6)) : '—'}</td>;
                          if (column === 'code') return <td key={column} className={`${base} truncate font-medium`} title={item.code}>{item.code}</td>;
                          if (column === 'name') return <td key={column} className={`${base} overflow-hidden`}><div className="flex items-center gap-2"><p className="truncate font-medium text-slate-900">{item.name}</p>{!item.isActive && <span className="rounded-full bg-red-100 px-2 text-[10px] font-bold text-red-700">NONAKTIF</span>}{item.verificationStatus === 'Pending' && <span className="rounded-full bg-amber-100 px-2 text-[10px] font-bold text-amber-800">MENUNGGU VERIFIKASI</span>}{isGroup && <span className="rounded bg-purple-100 px-1.5 text-[10px] text-purple-700">{item.groupMembers!.length} item</span>}</div></td>;
                          if (column === 'receiptDescription') return <td key={column} className={`${base} truncate`} title={item.receiptDescription || item.name}>{item.receiptDescription || item.name}</td>;
                          if (column === 'type') return <td key={column} className={base}><span className={`rounded-full px-2 py-0.5 text-xs font-medium ${typeColors[item.type] || 'bg-gray-100 text-gray-700'}`}>{item.type}</span></td>;
                          if (column === 'category') return <td key={column} className={`${base} truncate`}>{item.categoryName}</td>;
                          if (column === 'barcode') return <td key={column} className={`${base} truncate font-mono`} title={item.barcode || 'Belum ada barcode'}>{item.barcode || '—'}</td>;
                          if (column === 'stock') return <td key={column} className={`${base} text-right font-semibold`}><span className={stockColor(item)} title={item.type === 'Persediaan' ? `Stok minimum: ${itemMinimumStock(item)} ${item.unit}` : undefined}>{item.type === 'Persediaan' ? displayStock(item) : '—'}</span></td>;
                          if (column === 'minimumStock') return <td key={column} className={`${base} text-right tabular-nums`}>{item.type === 'Persediaan' ? branchMinimum(item) : '—'}</td>;
                          if (column === 'used90d') return <td key={column} className={`${base} text-right tabular-nums`} title={usageByItem.get(item.id)?.lastUsedAt ? `Terakhir dipakai ${usageByItem.get(item.id)?.lastUsedAt}` : 'Belum ada pemakaian'}>{item.type === 'Persediaan' ? (usageByItem.get(item.id)?.usedQty ?? 0) : '—'}</td>;
                          if (column === 'unit') return <td key={column} className={base}>{item.unit}</td>;
                          if (column === 'brand') return <td key={column} className={`${base} truncate`}>{item.brand || '—'}</td>;
                          if (column === 'purchasePrice') return <td key={column} className={`${base} text-right`}>{formatCurrency(item.purchasePrice)}</td>;
                          if (column === 'status') return <td key={column} className={`${base} text-center font-semibold ${item.isActive ? 'text-green-700' : 'text-red-700'}`}>{item.isActive ? 'Aktif' : 'Nonaktif'}</td>;
                          if (column === 'price') return <td key={column} className={`${base} text-right font-medium`}>{formatCurrency(item.sellingPrice)}</td>;
                          return <td key={column} className={`${base} text-center`} onClick={event => event.stopPropagation()}>{hasPermission('item:edit') && <button onClick={() => openItemModal(item)} className="p-1 text-blue-600 hover:bg-blue-100" title="Edit"><Edit className="h-4 w-4" /></button>}{hasPermission('item:delete') && <button onClick={() => removeItem(item)} className="p-1 text-red-600 hover:bg-red-100" title="Hapus"><Trash2 className="h-4 w-4" /></button>}</td>;
                        })}
                        {canOrder && <td className="sticky right-0 bg-inherit text-center">{orderButton(item)}</td>}
                    </tr>
                      {/* Expanded group members */}
                      {isGroup && expanded && (
                        <tr><td colSpan={itemTableColumns.length + (canOrder ? 2 : 1)} className="border-t border-purple-100 bg-purple-50/40">
                          <div className="app-table-scroll px-14 py-2">
                            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-purple-600">Isi Group / Paket</p>
                            <table className="w-full text-sm">
                              <thead>
                                <tr className="text-xs text-gray-500">
                                  <th className="py-1 text-left font-medium">Kode</th>
                                  <th className="py-1 text-left font-medium">Nama Item</th>
                                  <th className="py-1 text-left font-medium">Jenis</th>
                                  <th className="py-1 text-right font-medium">Qty</th>
                                  <th className="py-1 text-right font-medium">Harga Satuan</th>
                                  <th className="py-1 text-right font-medium">Subtotal</th>
                                </tr>
                              </thead>
                              <tbody>
                                {item.groupMembers!.map((member) => (
                                  <tr key={member.itemId} className="border-t border-purple-100/60">
                                    <td className="py-1.5 font-mono text-xs text-gray-600">{member.itemCode}</td>
                                    <td className="py-1.5 text-gray-900">{member.itemName}</td>
                                    <td className="py-1.5"><span className={`rounded-full px-1.5 py-0.5 text-[10px] font-medium ${typeColors[member.itemType] || 'bg-gray-100 text-gray-700'}`}>{member.itemType}</span></td>
                                    <td className="py-1.5 text-right text-gray-900">{member.qty}</td>
                                    <td className="py-1.5 text-right text-gray-600">{member.unitPrice === 0 ? <span className="text-gray-400">0</span> : formatCurrency(member.unitPrice)}</td>
                                    <td className="py-1.5 text-right font-medium text-gray-900">{formatCurrency(member.unitPrice * member.qty)}</td>
                                  </tr>
                                ))}
                              </tbody>
                              <tfoot>
                                <tr className="border-t border-purple-200">
                                  <td colSpan={5} className="py-2 text-right text-xs font-semibold text-gray-600">Total Harga Item</td>
                                  <td className="py-2 text-right font-medium text-gray-900">{formatCurrency(memberSubtotal(item.groupMembers!))}</td>
                                </tr>
                                <tr>
                                  <td colSpan={5} className="pb-2 text-right text-xs font-bold text-purple-700">Harga Group (1 Paket)</td>
                                  <td className="pb-2 text-right text-lg font-bold text-purple-700">{formatCurrency(item.sellingPrice)}</td>
                                </tr>
                              </tfoot>
                            </table>
                          </div>
                        </td></tr>
                      )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
        {canOrder && orderItems.length > 0 && <div data-item-order-bar className="sticky bottom-0 z-20 flex flex-wrap items-center justify-between gap-2 border-t border-slate-300 bg-white px-3 py-2 shadow-[0_-4px_12px_rgba(15,23,42,.08)] print:hidden">
          <p className="text-sm text-slate-700"><b className="text-blue-700">{orderItems.length}</b> barang dipilih{!orderBranchChosen && <span className="ml-2 text-amber-700">Pilih satu cabang dulu.</span>}</p>
          <div className="flex gap-2">
            <button type="button" onClick={() => setOrderItemIds([])} className="h-9 rounded border border-slate-300 bg-white px-4 text-sm text-slate-700 hover:bg-slate-100">Batal Pilih</button>
            <button type="button" onClick={createOrder} disabled={!orderBranchChosen} className="h-9 rounded bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700 disabled:bg-slate-300">Buat Order</button>
          </div>
        </div>}
        {itemPage.navigation}
      </div>
      </div>}

      {showScanner && <BarcodeScannerDialog key={scanMiss?.round ?? 0} notice={scanMiss?.text} onRetryNotice={() => setScanMiss(null)} onSearchNotice={() => { if (scanMiss) setSearch(scanMiss.text); closeScanner(); }} onClose={closeScanner} onDetected={handleScanned} />}

      {/* ========== Item Modal ========== */}
      {showItemModal && showItemInfo && editingItem && <ItemInfoPhone
        item={editingItem}
        brandName={itemBrands.find(row => row.id === editingItem.itemBrandId)?.name}
        warehouses={itemWarehouseRows}
        vehicles={editingItem.vehicleCompatibilities ?? []}
        catalog={vehicleCatalog}
        onEdit={hasPermission('item:edit') ? () => setShowItemInfo(false) : undefined}
        onHistory={() => { setItemFormTab('movement'); setShowItemInfo(false); }}
        onImageChanged={hasPermission('item:edit') ? itemImageChanged : undefined}
      />}
      {showItemModal && (
        <div className={`${showItemInfo ? 'max-sm:hidden ' : ''}min-h-[calc(100vh-175px)] bg-[#f4f4f4]`}>
          <div className="flex min-h-[calc(100vh-175px)] w-full flex-col overflow-hidden border border-slate-300 bg-[#f4f4f4] shadow-sm">
            <div className={`flex flex-shrink-0 items-end justify-between gap-1 border-b border-slate-400 bg-[#f4f4f4] px-4 pt-1 max-sm:overflow-x-auto max-sm:px-2 max-sm:[&_button]:min-h-11 max-sm:[&_button]:whitespace-nowrap max-sm:[&>div]:shrink-0`}>
              <div className="flex items-end gap-1">{([
                  ['general', 'Umum'],
                  ['account', 'Akun'], ['image', 'Gambar'], ['other', 'Lain-lain'],
                ] as const).map(([key, label]) => (
                  <button key={key} type="button" onClick={() => setItemFormTab(key)} className={`rounded-t border border-b-0 px-3 py-2 text-sm ${itemFormTab === key ? 'border-t-2 border-t-blue-600 bg-white font-semibold text-slate-900' : 'bg-[#d6d6d6] text-slate-600 hover:bg-[#e2e2e2]'}`}>{label}</button>
                ))}</div>
              {editingItem && <div className="flex items-end gap-1">
                <button type="button" onClick={() => setItemFormTab('movement')} className={`rounded-t border border-b-0 px-5 py-2 text-sm ${itemFormTab === 'movement' ? 'border-t-2 border-t-blue-600 bg-white font-semibold text-slate-900' : 'bg-[#d6d6d6] text-slate-600 hover:bg-[#e2e2e2]'}`}>Mutasi</button>
                <button type="button" onClick={() => setItemFormTab('warehouse')} className={`rounded-t border border-b-0 px-5 py-2 text-sm ${itemFormTab === 'warehouse' ? 'border-t-2 border-t-blue-600 bg-white font-semibold text-slate-900' : 'bg-[#d6d6d6] text-slate-600 hover:bg-[#e2e2e2]'}`}>Gudang</button>
              </div>}
            </div>
            <form id="item-entry-form" onSubmit={saveItem} className="relative min-h-0 flex-1 overflow-y-auto bg-[#f4f4f4] p-2 max-sm:pb-20 sm:p-3 lg:pr-[var(--app-form-action-inset)]">
              <AccurateFormActionRail
                ariaLabel="Aksi Barang dan Jasa"
                className={ui.documentRail}
                save={{ type: 'submit', form: 'item-entry-form', disabled: isSavingItem, title: editingItem ? 'Simpan perubahan barang/jasa' : 'Simpan barang/jasa' }}
                print={{ onClick: () => window.print(), title: 'Cetak / simpan sebagai' }}
                attachment={{ disabled: true, title: 'Lampiran belum tersedia untuk Barang & Jasa' }}
                more={{ onClick: () => setItemFormTab('other'), title: 'Buka informasi lain-lain' }}
                remove={editingItem && hasPermission('item:delete') ? { onClick: () => removeItem(editingItem), title: 'Hapus barang/jasa' } : undefined}
              />
              {itemFormTab === 'general' && <div className="min-h-[520px] rounded border border-slate-300 bg-white p-4 shadow-sm max-sm:min-h-0">
                <div className="grid gap-8 max-sm:gap-4 lg:grid-cols-2 lg:gap-10 xl:gap-12">
                  <section>
                    <h4 className="mb-3 border-b border-slate-300 pb-2 text-lg font-medium text-blue-600">Identitas &amp; Klasifikasi</h4>
                    <div className="grid grid-cols-[minmax(0,1fr)] items-center gap-x-4 gap-y-1 text-sm sm:grid-cols-[150px_minmax(0,1fr)] sm:gap-y-3 max-sm:[&>label]:mt-2">
                      <label className="max-sm:order-2">Nama Barang <span className="text-red-600">*</span></label>
                      <input autoFocus required value={itemForm.name} onChange={(e) => setItemForm({ ...itemForm, name: e.target.value })} className={`max-sm:order-2 h-9 rounded border border-slate-300 bg-white px-3 ${isItemNameUpper(data.settings) ? "uppercase" : ""} outline-none focus:border-blue-500 focus:shadow-[0_0_5px_rgba(59,130,246,.45)]`} />
                      <label htmlFor="item-receipt-description" className={`max-sm:order-[13] ${moreHidden}`}>Deskripsi Nota</label>
                      <input id="item-receipt-description" value={itemForm.receiptDescription} onChange={(e) => setItemForm({ ...itemForm, receiptDescription: e.target.value })} placeholder="Nama/keterangan pada WO dan faktur" className={`max-sm:order-[13] ${moreHidden} h-9 rounded border border-slate-300 bg-white px-3`} />
                      <label className="max-sm:order-3">Kategori Barang <span className="text-red-600">*</span></label>
                      <div className="flex gap-2 max-sm:order-3"><select required value={itemForm.categoryId} onChange={(e) => setItemForm({ ...itemForm, categoryId: e.target.value })} className="h-9 min-w-0 flex-1 rounded border border-slate-300 bg-white px-2 outline-none focus:border-blue-500">
                        <option value="">Pilih kategori</option>
                        {data.itemCategories.filter((cat) => cat.isActive).map((cat) => <option key={cat.id} value={cat.id}>{cat.name}</option>)}
                      </select>{hasPermission('item:create') && <button type="button" onClick={() => openCategoryModal()} title="Kategori Baru" aria-label="Tambah kategori barang" className="flex h-9 w-10 items-center justify-center rounded border border-blue-500 text-blue-700 hover:bg-blue-50"><Plus className="h-4 w-4"/></button>}</div>
                      <label className="max-sm:order-1">Tipe Persediaan</label>
                      <select disabled={itemTypeLocked} value={itemForm.type} onChange={(e) => handleItemTypeChange(e.target.value as ItemType)} className={`max-sm:order-1 h-9 rounded border border-slate-300 bg-white px-2 disabled:bg-slate-100`}>
                        {allItemTypes.map((type) => <option key={type} value={type}>{type}</option>)}
                      </select>
                      <label className="max-sm:order-4">Merek Barang</label>
                      <div className="flex gap-2 max-sm:order-4"><select disabled={itemForm.type==='Jasa'||itemForm.type==='Group'} value={itemForm.itemBrandId} onChange={e=>{const selected=itemBrands.find(row=>row.id===e.target.value);setItemForm({...itemForm,itemBrandId:e.target.value,brand:selected?.name||''});}} className="h-9 min-w-0 flex-1 rounded border border-slate-300 bg-white px-2 disabled:bg-slate-100"><option value="">Tanpa merek</option>{itemBrands.filter(row=>row.isActive||row.id===itemForm.itemBrandId).map(row=><option key={row.id} value={row.id}>{row.code} - {row.name} ({row.usageCount||0})</option>)}</select>{hasPermission('item:create') && <button type="button" disabled={itemForm.type==='Jasa'||itemForm.type==='Group'} onClick={()=>openBrandEditor()} title="Merek Baru" aria-label="Tambah merek barang" className="flex h-9 w-10 items-center justify-center rounded border border-blue-500 text-blue-700 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-40"><Plus className="h-4 w-4"/></button>}</div>
                      <h4 className="hidden border-b border-slate-300 pb-1.5 pt-2 text-base font-medium text-blue-600 sm:col-span-2 sm:block">Kode &amp; Satuan</h4>
                      <label className="max-sm:order-5">Kode Barang <span className="text-red-600">*</span></label>
                      <input readOnly value={editingItem ? itemForm.code : nextItemCode()} className="max-sm:order-5 h-9 rounded border border-slate-300 bg-slate-100 px-3 font-mono font-semibold uppercase text-blue-700" />
                      <label className={`max-sm:order-[10] ${stockHidden}`}>UPC/Barcode</label>
                      <input disabled={itemForm.type === 'Jasa' || itemForm.type === 'Group'} value={itemForm.barcode} onChange={(e) => setItemForm({ ...itemForm, barcode: e.target.value.trim() })} placeholder="Scan atau ketik barcode" className={`max-sm:order-[10] ${stockHidden} h-9 rounded border border-slate-300 bg-white px-3 font-mono outline-none disabled:bg-slate-100`} />
                      <label className="max-sm:order-7">Satuan <span className="text-red-600">*</span></label>
                      <select value={itemForm.unit} onChange={(e) => setItemForm({ ...itemForm, unit: e.target.value })} className="max-sm:order-7 h-9 rounded border border-slate-300 bg-white px-2">
                        {units.map((unit) => <option key={unit} value={unit}>{unit}</option>)}
                      </select>
                      <h4 className="hidden border-b border-slate-300 pb-1.5 pt-2 text-base font-medium text-blue-600 sm:col-span-2 sm:block">Harga &amp; Stok</h4>
                      <label htmlFor="item-selling-price" className="max-sm:order-8">Harga Jual (opsional)</label>
                      <div className="relative max-sm:order-8"><span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-slate-500">Rp</span><input id="item-selling-price" type="text" inputMode="numeric" value={formatNumericInput(itemForm.sellingPrice)} onChange={(e) => setItemForm({ ...itemForm, sellingPrice: parseNumericInput(e.target.value) })} placeholder="0" className="h-9 w-full rounded border border-slate-300 bg-white pl-10 pr-3 text-right font-semibold tabular-nums" /></div>
                      {itemForm.type === 'Persediaan' && <>
                        <label htmlFor="item-minimum-stock" className={`max-sm:order-[11] ${stockHidden} flex items-center self-start sm:h-9`}>Stok Minimum (default)</label>
                        <div className={`max-sm:order-[11] ${stockHidden}`}>
                          <div className="flex flex-wrap items-center gap-2">
                            <input id="item-minimum-stock" type="number" min="0" max="2147483647" step="1" value={itemForm.minimumStock > 0 ? itemForm.minimumStock : ""} placeholder="Opsional" onChange={event => setItemForm({ ...itemForm, minimumStock: event.target.value === "" ? 0 : Number(event.target.value) })} className="h-9 w-32 max-sm:w-[5.5rem] rounded border border-slate-300 bg-white px-3 text-right text-sm tabular-nums text-slate-900" />
                            <label htmlFor="item-target-stock" className="ml-2 text-sm">Target</label>
                            <input id="item-target-stock" type="number" min="0" max="2147483647" step="1" value={itemForm.targetStock ?? ""} placeholder="Opsional" onChange={event => setItemForm({ ...itemForm, targetStock: event.target.value === "" ? null : Number(event.target.value) })} className="h-9 w-32 max-sm:w-[5.5rem] rounded border border-slate-300 bg-white px-3 text-right text-sm tabular-nums text-slate-900" />
                            <span className="text-sm text-slate-600">{itemForm.unit}</span>
                          </div>
                          <p className="mt-1 text-xs text-slate-600">Target: stok tujuan saat pesan ulang</p>
                          {formBranches.length > 0 && (() => {
                            const visibleBranches = branchMinimumForm.filter(input => openBranchMinIds.includes(input.branchId) || input.minimum !== '' || input.target !== '');
                            const availableBranches = branchMinimumForm.filter(input => !visibleBranches.some(v => v.branchId === input.branchId));
                            return (
                              <div className="mt-2 rounded border border-dashed border-slate-300 bg-slate-50 px-3 py-2">
                                {visibleBranches.map(input => {
                                  const branch = formBranches.find(entry => entry.id === input.branchId);
                                  const update = (patch: Partial<BranchMinimumInput>) => setBranchMinimumForm(rows => rows.map(row => row.branchId === input.branchId ? { ...row, ...patch } : row));
                                  return (
                                    <div key={input.branchId} className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                                      <span className="min-w-[110px] text-xs font-semibold text-slate-800">{branch?.name || input.branchId}</span>
                                      <div className="flex items-center gap-1.5">
                                        <span className="text-xs text-slate-500">Min</span>
                                        <input aria-label={`Minimum ${branch?.name || input.branchId}`} type="number" min="0" max="2147483647" step="1" inputMode="numeric" value={input.minimum} placeholder="default" onChange={event => update({ minimum: event.target.value })} className="h-7 w-16 rounded border border-slate-300 bg-white px-2 text-right text-xs tabular-nums" />
                                        <span className="text-xs text-slate-500">Target</span>
                                        <input aria-label={`Target ${branch?.name || input.branchId}`} type="number" min="0" max="2147483647" step="1" inputMode="numeric" value={input.target} placeholder="default" onChange={event => update({ target: event.target.value })} className="h-7 w-16 rounded border border-slate-300 bg-white px-2 text-right text-xs tabular-nums" />
                                        <button type="button" title="Hapus aturan cabang" aria-label={`Hapus aturan ${branch?.name || input.branchId}`} onClick={() => { update({ minimum: '', target: '' }); setOpenBranchMinIds(ids => ids.filter(id => id !== input.branchId)); }} className="flex h-6 w-6 items-center justify-center rounded text-slate-400 hover:bg-slate-200 hover:text-slate-700">×</button>
                                      </div>
                                    </div>
                                  );
                                })}
                                {availableBranches.length > 0 && (
                                  <select aria-label="Atur minimum per cabang" value="" onChange={event => { if (event.target.value) setOpenBranchMinIds(ids => [...ids, event.target.value]); }} className="h-7 rounded border border-transparent bg-transparent text-xs font-semibold text-blue-600 hover:underline focus:outline-none">
                                    <option value="">+ Atur per cabang</option>
                                    {availableBranches.map(input => {
                                      const branch = formBranches.find(entry => entry.id === input.branchId);
                                      return <option key={input.branchId} value={input.branchId}>{branch?.name || input.branchId}</option>;
                                    })}
                                  </select>
                                )}
                              </div>
                            );
                          })()}
                        </div>
                      </>}
                      <h5 className="mt-4 border-t border-slate-200 pt-3 text-sm font-semibold text-slate-900 max-sm:order-6 sm:hidden">Satuan &amp; Harga Jual</h5>
                      {itemForm.type !== 'Jasa' && itemForm.type !== 'Group' && sectionToggle('stock', 'Pembelian dan Stok', 'max-sm:order-[9]')}
                      {sectionToggle('more', 'Lainnya', 'max-sm:order-[12]')}
                    </div>
                  </section>
                  <section className={editingItem || !hasOwnVehicleBrands ? moreHidden : ''}>
                    <ItemFitmentSummary brandOnlyOnPhone={!openSections.more} items={data.items} catalog={vehicleCatalog} substitutes={itemForm.type === 'Jasa' || itemForm.type === 'Group' ? null : itemForm.substitutes} vehicles={itemForm.vehicleCompatibilities}
                      brandField={hasOwnVehicleBrands ? <>
                        <label htmlFor="item-vehicle-brand">Merek Kendaraan</label>
                        <div className="mt-1"><VehicleBrandPicker brands={vehicleBrands} orderedIds={listedVehicleBrandIds.length ? listedVehicleBrandIds : codeVehicleBrand ? [codeVehicleBrand.id] : []} pickedIds={pickedVehicleBrandIds} onChange={setPickedVehicleBrandIds} marksCodeBrand={!editingItem} /></div>
                      </> : undefined}
                      onEditSubstitutes={() => setFitmentEditor({ kind: 'substitutes', draft: itemForm.substitutes })}
                      onEditVehicles={() => setFitmentEditor({ kind: 'vehicles', draft: itemForm.vehicleCompatibilities })} />
                    <div className={`${moreHidden} mt-6`}>
                      <h4 className="mb-3 border-b border-slate-300 pb-2 text-lg font-medium text-blue-600"><label htmlFor="item-description">Keterangan</label></h4>
                      <textarea id="item-description" value={itemForm.description} onChange={(e) => setItemForm({ ...itemForm, description: e.target.value })} rows={4} className="w-full resize-y rounded border border-slate-300 bg-white px-3 py-2 outline-none focus:border-blue-500" />
                    </div>
                  </section>
                </div>
              </div>}
              {fitmentEditor?.kind === 'substitutes' && <ItemFitmentModal title="Kelola Part Pengganti" onCancel={() => setFitmentEditor(null)} onApply={() => {
                const message = substituteError(fitmentEditor.draft);
                if (message) { window.alert(message); return; }
                setItemForm({ ...itemForm, substitutes: fitmentEditor.draft });
                setFitmentEditor(null);
              }}>
                <ItemSubstituteTable items={data.items} itemId={editingItem?.id} value={fitmentEditor.draft} onChange={draft => setFitmentEditor({ kind: 'substitutes', draft })} />
              </ItemFitmentModal>}
              {fitmentEditor?.kind === 'vehicles' && <ItemFitmentModal title="Kelola Kendaraan yang Cocok" onCancel={() => setFitmentEditor(null)} onApply={() => {
                setItemForm({ ...itemForm, vehicleCompatibilities: fitmentEditor.draft });
                setFitmentEditor(null);
              }}>
                <VehicleCompatibilityPicker canVerifyFitment={canVerifyItems} catalog={vehicleCatalog} itemName={itemForm.name} copySources={compatibilityCopySources} value={fitmentEditor.draft} onChange={draft => setFitmentEditor({ kind: 'vehicles', draft })} />
              </ItemFitmentModal>}
              {itemFormTab === 'movement' && <div className="min-h-[560px] rounded border border-slate-300 bg-white shadow-sm">
                <div className="flex flex-wrap items-end gap-x-4 gap-y-3 border-b border-slate-200 bg-slate-50 px-3 py-3">
                  <label className="block w-full text-xs font-medium text-slate-600 sm:w-[250px]">Gudang
                    <select value={movementWarehouseId} onChange={event => setMovementWarehouseId(event.target.value)} className="mt-1 h-9 w-full rounded border border-slate-300 bg-white px-2 text-sm">
                    <option value="">Semua Gudang yang Diakses</option>
                    {data.warehouses.filter(warehouse => warehouse.isActive && !warehouse.isSystem).map(warehouse => <option key={warehouse.id} value={warehouse.id}>{warehouse.branchName} · {warehouse.name}</option>)}
                    </select>
                  </label>
                  <div className="block text-xs font-medium text-slate-600"><span className="mb-1 block">Periode mutasi</span><div className="flex items-center gap-2"><IndonesianDateInput ariaLabel="Tanggal awal mutasi" value={movementDateFrom} onChange={setMovementDateFrom} className="h-9 w-[136px] text-sm" /><span className="text-slate-500">s/d</span><IndonesianDateInput ariaLabel="Tanggal akhir mutasi" value={movementDateTo} onChange={setMovementDateTo} className="h-9 w-[136px] text-sm" /></div></div>
                  <button type="button" onClick={loadItemMovements} disabled={movementLoading} className="flex h-9 items-center gap-2 rounded bg-blue-600 px-3 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50" title="Terapkan filter dan refresh mutasi"><RefreshCw className={`h-4 w-4 ${movementLoading ? 'animate-spin' : ''}`} />Tampilkan</button>
                  <div className="relative w-full sm:ml-auto sm:w-72"><input value={movementSearch} onChange={event => setMovementSearch(event.target.value)} placeholder="Cari nomor sumber / keterangan…" className="h-9 w-full rounded border border-slate-300 bg-white px-3 pr-10 text-sm"/><Search className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"/></div>
                </div>
                <div className="app-table-scroll min-h-[340px] overflow-auto app-rail-table" ref={alignRailTable}>
                  <table className="min-w-[900px] w-full border-collapse text-[13px]"><thead className="bg-[#637c93] text-white"><tr><th className="w-[96px] px-3 py-2.5 text-left">Tanggal</th><th className="w-[142px] px-3 py-2.5 text-left">No. Sumber</th><th className="w-[145px] px-3 py-2.5 text-left">Tipe Transaksi</th><th className="px-3 py-2.5 text-left">Keterangan</th><th className="w-[260px] min-w-[260px] px-3 py-2.5 text-left">Gudang</th><th className="px-3 py-2.5 text-right">Masuk</th><th className="px-3 py-2.5 text-right">Keluar</th><th className="px-3 py-2.5 text-right">Saldo</th></tr></thead>
                    <tbody>{itemMovementRows.map((movement, index) => {
                      const source = stockMovementSource(movement, data);
                      const sourceNumber = movement.referenceNumber || movement.id;
                      const canOpenSource = source && hasPermission(source.permission);
                      const isTransferCorrection = movement.movementType === 'reversal'
                        && movement.referenceType === 'warehouse_transfer'
                        && /^Koreksi transfer:/i.test(movement.notes?.trim() || '');
                      const transferAction = movement.incoming && !movement.outgoing ? 'Terima' : 'Kirim';
                      const movementLabel = isTransferCorrection ? `${transferAction} Barang` : stockMovementLabels[movement.movementType] || movement.movementType;
                      const movementNotes = isTransferCorrection ? `${transferAction} ${sourceNumber}` : movement.notes || '—';
                      return <tr key={movement.id} className={`border-b border-slate-200 ${index % 2 ? 'bg-slate-50' : 'bg-white'}`}>
                        <td className="px-3 py-2.5 whitespace-nowrap">{new Date(movement.occurredAt||movement.createdAt).toLocaleDateString('id-ID')}</td>
                        <td className="px-3 py-2.5 font-medium">{canOpenSource
                          ? <Link to={source.path} title={`Buka transaksi ${sourceNumber}`} className="text-blue-700 underline-offset-2 hover:underline focus-visible:rounded focus-visible:outline-2 focus-visible:outline-blue-600">{sourceNumber}</Link>
                          : <span title={source ? 'Anda tidak memiliki akses ke transaksi sumber.' : 'Dokumen sumber tidak tersedia.'}>{sourceNumber}</span>}
                        </td>
                        <td className="px-3 py-2.5">{movementLabel}</td>
                        <td className="px-3 py-2.5">{movement.valuation ? <div className="min-w-56 space-y-1">
                          <p className="text-xs text-slate-600">{movement.valuation.quantity} {editingItem?.unit || 'unit'} · Jumlah stok tetap</p>
                          {!movement.valuation.complete && <p className="text-xs text-amber-700">Rincian pasangan HPP belum lengkap.</p>}
                        </div> : movementNotes}</td>
                        <td className="w-[260px] min-w-[260px] whitespace-nowrap px-3 py-2.5">{movement.sourceName && movement.destinationName ? `${movement.sourceName} → ${movement.destinationName}` : movement.destinationName || movement.sourceName || '—'}</td>
                        <td className="px-3 py-2.5 text-right font-semibold text-emerald-700">{movement.valuation ? 0 : movement.incoming || '—'}</td>
                        <td className="px-3 py-2.5 text-right font-semibold text-red-700">{movement.valuation ? 0 : movement.outgoing || '—'}</td>
                        <td className="px-3 py-2.5 text-right font-semibold">{movement.balance ?? '—'}</td>
                      </tr>;
                    })}</tbody>
                  </table>
                  {movementError && <div className="bg-red-50 py-3 text-center text-sm text-red-700">{movementError}</div>}
                  {!movementLoading && !movementError && !itemMovementRows.length && <div className="bg-white py-16 text-center text-slate-500">Belum ada data mutasi pada periode ini.</div>}
                </div>
                <div className="flex flex-wrap justify-end gap-x-6 gap-y-2 border-t border-slate-300 bg-slate-50 px-3 py-3 text-sm"><span className="text-slate-500">Saldo awal <b className="ml-1 text-slate-800">{movementOpening ?? '—'} {movementOpening !== null ? editingItem?.unit : ''}</b></span><span className="text-slate-500">Total masuk <b className="ml-1 text-emerald-700">{movementIncoming}</b></span><span className="text-slate-500">Total keluar <b className="ml-1 text-red-700">{movementOutgoing}</b></span><span className="text-slate-500">Saldo akhir <b className="ml-1 text-slate-900">{movementClosing ?? '—'} {movementClosing !== null ? editingItem?.unit : ''}</b></span></div>
                <p className="border-t border-slate-200 px-3 py-2 text-xs text-slate-500">Saldo mengikuti gudang dan periode yang diterapkan. Pencarian hanya menyaring baris yang sudah dimuat.</p>
              </div>}
              {itemFormTab === 'warehouse' && <div className="min-h-[560px] rounded border border-slate-300 bg-white p-3 shadow-sm">
                <div className="mb-3 flex items-end gap-3"><label className="block w-[180px] text-xs font-medium text-slate-600"><span className="mb-1 block">Saldo per Tanggal</span><IndonesianDateInput value={movementDateTo} onChange={setMovementDateTo} className="h-10 w-full text-sm"/></label><button type="button" onClick={loadWarehouseBalances} disabled={movementLoading} title="Tampilkan saldo" aria-label="Tampilkan saldo" className="flex h-10 w-12 items-center justify-center rounded border border-blue-600 bg-white text-blue-700 disabled:opacity-50"><RefreshCw className={`h-5 w-5 ${movementLoading?'animate-spin':''}`}/></button></div>
                <div className="app-table-scroll overflow-hidden rounded-t-lg border border-slate-300 app-rail-table" ref={alignRailTable}><table className="w-full border-collapse text-[13px]"><thead className="bg-[#637c93] text-white"><tr><th className="px-4 py-2.5 text-left">Gudang</th><th className="px-4 py-2.5 text-left">Cabang</th><th className="px-4 py-2.5 text-right">Stok</th><th className="px-4 py-2.5 text-right">Dipesan</th><th className="px-4 py-2.5 text-right">Tersedia</th></tr></thead><tbody>{itemWarehouseRows.map(({ warehouse, reserved }, index) => {const quantity=warehouseBalanceById[warehouse.id]??0,available=quantity-reserved;return <tr key={warehouse.id} className={`border-b border-slate-200 ${index % 2 ? 'bg-slate-50' : 'bg-white'}`}><td className="px-4 py-2.5 font-medium">{warehouse.name}</td><td className="px-4 py-2.5">{warehouse.branchName}</td><td className="px-4 py-2.5 text-right">{quantity}</td><td className="px-4 py-2.5 text-right">{reserved}</td><td className={`px-4 py-2.5 text-right font-semibold ${available < 0 ? 'text-red-600' : 'text-emerald-700'}`}>{available}</td></tr>})}</tbody></table>{movementError&&<div className="bg-red-50 py-3 text-center text-sm text-red-700">{movementError}</div>}{!itemWarehouseRows.length && <div className="bg-white py-16 text-center text-slate-500">Belum ada gudang aktif.</div>}</div>
              </div>}
              {itemFormTab === 'account' && <div className="min-h-[520px] rounded border border-slate-300 bg-white p-5 shadow-sm"><h4 className="mb-4 border-b border-slate-300 pb-2 text-lg font-medium text-blue-600">Akun Barang &amp; Jasa</h4><p className="text-sm text-slate-600">Pemetaan akun mengikuti kategori barang dan pengaturan akun perkiraan perusahaan.</p></div>}
              {itemFormTab === 'image' && <ItemImagePanel itemId={editingItem?.id} imageUrl={editingItem?.imageUrl} canEdit={hasPermission('item:edit')} onChanged={itemImageChanged} />}
              {itemFormTab === 'other' && <div className="min-h-[520px] rounded border border-slate-300 bg-white p-5 shadow-sm">
                <h4 className="mb-4 border-b border-slate-300 pb-2 text-lg font-medium text-blue-600">Informasi Lain-lain</h4>
                <div className="max-w-3xl space-y-4"><div className="flex gap-6"><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={itemForm.isActive} onChange={(e) => setItemForm({ ...itemForm, isActive: e.target.checked })} /> Aktif</label><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={itemForm.isQuickService} onChange={(e) => setItemForm({ ...itemForm, isQuickService: e.target.checked })} /> Layanan Cepat (Template)</label></div></div>
                <div className="mt-5 max-w-3xl">
                  <div className="flex items-center gap-4 text-sm">
                    <span>Aktifkan No. Seri/Produksi</span>
                    <button type="button" title="Fitur nomor seri disiapkan untuk pengembangan berikutnya" className="relative h-5 w-9 rounded-full bg-slate-300"><span className="absolute left-1 top-1 h-3 w-3 rounded-full bg-white" /></button>
                  </div>
                        {false && itemForm.type === "Persediaan" && formBranches.length > 0 && <div className="mt-6">
                          <p className="mb-1 text-sm font-medium text-slate-800">Minimum per cabang (opsional)</p>
                          <p className="mb-2 text-xs text-slate-600">Isi untuk minimum stok masing masing cabang</p>
                          <div className="app-table-scroll overflow-x-auto rounded border border-slate-300">
                            <table className="w-full border-collapse text-sm">
                              <thead className="bg-[#637c93] text-left text-white"><tr><th className="px-2 py-2">Cabang</th><th className="px-2 py-2 text-right">Minimum</th><th className="px-2 py-2 text-right">Target</th><th className="px-2 py-2 text-right leading-tight">Terpakai<br />90 hari</th><th className="px-2 py-2 text-right leading-tight">Stok gudang<br />existing</th></tr></thead>
                              <tbody>{branchMinimumForm.map(input => {
                                const branch = formBranches.find(entry => entry.id === input.branchId);
                                const usage = editingItem ? usageRows.find(row => row.itemId === editingItem.id && row.branchId === input.branchId) : undefined;
                                const update = (patch: Partial<BranchMinimumInput>) => setBranchMinimumForm(rows => rows.map(row => row.branchId === input.branchId ? { ...row, ...patch } : row));
                                return <tr key={input.branchId} className="border-b border-slate-200 odd:bg-white even:bg-slate-50">
                                  <td className="px-2 py-2 font-medium text-slate-900">{branch?.name || input.branchId}</td>
                                  <td className="px-2 py-2 text-right"><input aria-label={`Minimum ${branch?.name || input.branchId}`} type="number" min="0" max="2147483647" step="1" inputMode="numeric" value={input.minimum} placeholder="default" onChange={event => update({ minimum: event.target.value })} className="h-8 w-20 rounded border border-slate-300 bg-white px-2 text-right tabular-nums" /></td>
                                  <td className="px-2 py-2 text-right"><input aria-label={`Target ${branch?.name || input.branchId}`} type="number" min="0" max="2147483647" step="1" inputMode="numeric" value={input.target} placeholder="default" onChange={event => update({ target: event.target.value })} className="h-8 w-20 rounded border border-slate-300 bg-white px-2 text-right tabular-nums" /></td>
                                  <td className="px-2 py-2 text-right tabular-nums">{editingItem ? (usage?.usedQty ?? 0) : '—'}</td>
                                  <td className="px-2 py-2 text-right tabular-nums">{editingItem ? itemStockForBranch(editingItem, input.branchId) : '—'}</td>
                                </tr>;
                              })}</tbody>
                            </table>
                          </div>
                        </div>}
                </div>
              </div>}
              {/* Basic info */}
              {false && <div className="grid gap-4 md:grid-cols-2">
                <div>
                  <label className="mb-1 block text-sm font-medium text-gray-700">Kode Barang/Jasa *</label>
                  <input readOnly value={editingItem ? itemForm.code : nextItemCode()} className="w-full rounded-lg border border-gray-300 bg-gray-100 px-4 py-2.5 font-mono font-semibold uppercase text-blue-700" />
                  <p className="mt-1 text-xs text-gray-500">Otomatis: kategori 2 digit + merek 2 digit + urutan 4 digit.</p>
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium text-gray-700">Jenis Barang *</label>
                  <select disabled={itemTypeLocked} value={itemForm.type} onChange={(e) => handleItemTypeChange(e.target.value as ItemType)} className="w-full rounded-lg border border-gray-300 px-4 py-2.5 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500 disabled:bg-gray-100">
                    {allItemTypes.map((type) => <option key={type} value={type}>{type}</option>)}
                  </select>
                  {itemTypeLocked && <p className="mt-1 text-xs text-amber-700">Jenis dikunci karena item sudah memiliki stok atau histori transaksi.</p>}
                </div>
                <div className="md:col-span-2">
                  <label className="mb-1 block text-sm font-medium text-gray-700">Nama Barang/Jasa *</label>
                  <input required value={itemForm.name} onChange={(e) => setItemForm({ ...itemForm, name: e.target.value })} className={`w-full rounded-lg border border-gray-300 px-4 py-2.5 ${isItemNameUpper(data.settings) ? "uppercase" : ""} outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500`} />
                </div>
                <div className="md:col-span-2">
                  <label className="mb-1 block text-sm font-medium text-gray-700">Deskripsi Nota</label>
                  <input value={itemForm.receiptDescription} onChange={(e) => setItemForm({ ...itemForm, receiptDescription: e.target.value })} placeholder="Nama/keterangan yang dicetak pada WO dan faktur" className="w-full rounded-lg border border-gray-300 px-4 py-2.5 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500" />
                  <p className="mt-1 text-xs text-gray-500">Jika kosong, sistem menggunakan Nama Barang/Jasa.</p>
                </div>
                {itemForm.type !== 'Jasa' && itemForm.type !== 'Group' && <div className="md:col-span-2">
                  <label className="mb-1 block text-sm font-medium text-gray-700">Barcode Asli</label>
                  <input value={itemForm.barcode} onChange={(e) => setItemForm({ ...itemForm, barcode: e.target.value.trim() })} placeholder="Scan atau ketik barcode pabrik/supplier" className="w-full rounded-lg border border-gray-300 px-4 py-2.5 font-mono outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500" />
                  <p className="mt-1 text-xs text-gray-500">Harus unik jika diisi; boleh kosong untuk jasa dan paket.</p>
                </div>}
                <div>
                  <label className="mb-1 block text-sm font-medium text-gray-700">Kategori *</label>
                  <select required value={itemForm.categoryId} onChange={(e) => setItemForm({ ...itemForm, categoryId: e.target.value })} className="w-full rounded-lg border border-gray-300 px-4 py-2.5 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500">
                    <option value="">Pilih kategori</option>
                    {data.itemCategories.filter((cat) => cat.isActive).map((cat) => <option key={cat.id} value={cat.id}>{cat.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium text-gray-700">Merek Kendaraan untuk Kode</label>
                  <select value={itemForm.vehicleBrandId} onChange={e=>setItemForm({...itemForm,vehicleBrandId:e.target.value})} className="w-full rounded-lg border border-gray-300 px-4 py-2.5"><option value="">Pilih merek kendaraan</option>{vehicleBrands.filter(b=>b.isActive).map(b=><option key={b.id} value={b.id}>{b.itemCode||'--'} - {b.name}</option>)}</select>
                  <p className="mt-1 text-xs text-gray-500">Pilih Universal untuk barang yang cocok ke semua mobil.</p>
                </div>
                {itemForm.type !== 'Jasa' && itemForm.type !== 'Group' && <div>
                  <label className="mb-1 block text-sm font-medium text-gray-700">Merek Produk (opsional)</label>
                  <input value={itemForm.brand} onChange={(e) => setItemForm({ ...itemForm, brand: e.target.value })} className="w-full rounded-lg border border-gray-300 px-4 py-2.5  outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500" />
                </div>}
                <div>
                  <label className="mb-1 block text-sm font-medium text-gray-700">Satuan *</label>
                  <select value={itemForm.unit} onChange={(e) => setItemForm({ ...itemForm, unit: e.target.value })} className="w-full rounded-lg border border-gray-300 px-4 py-2.5 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500">
                    {units.map((unit) => <option key={unit} value={unit}>{unit}</option>)}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium text-gray-700">
                    {itemForm.type === 'Group' ? 'Harga 1 Group (Opsional)' : 'Harga Jual (Opsional)'}
                  </label>
                  <div className="relative"><span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-gray-500">Rp</span><input type="text" inputMode="numeric" value={formatNumericInput(itemForm.sellingPrice)} onChange={(e) => setItemForm({ ...itemForm, sellingPrice: parseNumericInput(e.target.value) })} placeholder="0" className="w-full rounded-lg border border-gray-300 py-2.5 pl-10 pr-4 text-right font-semibold tabular-nums outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500" /></div>
                  <p className="mt-1 text-xs text-gray-500">Boleh dikosongkan. Harga dapat ditentukan saat membuat WO atau faktur.</p>
                  {itemForm.type === 'Group' && itemForm.groupMembers.length > 0 && (
                    <p className="mt-1 text-xs text-gray-500">
                      Total harga item: {formatCurrency(memberSubtotal(itemForm.groupMembers))} — Harga group bisa lebih murah (diskon paket)
                    </p>
                  )}
                </div>
                <div className={itemForm.type === 'Group' ? '' : 'md:col-span-2'}>
                  <label className="mb-1 block text-sm font-medium text-gray-700">Keterangan</label>
                  <textarea value={itemForm.description} onChange={(e) => setItemForm({ ...itemForm, description: e.target.value })} rows={2} className="w-full resize-none rounded-lg border border-gray-300 px-4 py-2.5 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500" />
                </div>
              </div>}

              {/* ===== GROUP MEMBERS SECTION ===== */}
              {itemFormTab === 'general' && itemForm.type === 'Group' && (
                <div className="rounded-lg border-2 border-purple-200 bg-purple-50/30 p-4 space-y-4">
                  <div className="flex items-center justify-between">
                    <h4 className="flex items-center gap-2 font-semibold text-purple-800">
                      <Layers className="h-5 w-5" /> Isi Group ({itemForm.groupMembers.length} item)
                    </h4>
                  </div>

                  {/* Picker */}
                  <div>
                    <label className="mb-1 block text-xs font-medium text-purple-700">Tambah Barang / Jasa ke Group</label>
                    <div className="relative">
                      <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                      <input
                        type="text"
                        value={memberSearch}
                        onChange={(e) => setMemberSearch(e.target.value)}
                        placeholder="Cari kode atau nama barang/jasa..."
                        className="w-full rounded-lg border border-purple-200 bg-white py-2 pl-9 pr-3 text-sm outline-none focus:border-purple-500 focus:ring-2 focus:ring-purple-500"
                      />
                    </div>
                    {memberSearch.trim() && (
                      <div className="mt-1 max-h-48 overflow-y-auto rounded-lg border border-purple-200 bg-white shadow-lg">
                        {pickableItems.length === 0 ? (
                          <p className="p-3 text-center text-xs text-gray-500">Tidak ada item ditemukan</p>
                        ) : pickableItems.slice(0, 15).map((pi) => {
                          const alreadyAdded = itemForm.groupMembers.some((m) => m.itemId === pi.id);
                          return (
                            <button
                              key={pi.id}
                              type="button"
                              disabled={alreadyAdded}
                              onClick={() => addGroupMember(pi)}
                              className="flex w-full items-center justify-between border-b border-gray-100 px-3 py-2 text-left text-sm transition-colors hover:bg-purple-50 disabled:cursor-not-allowed disabled:opacity-50 last:border-b-0"
                            >
                              <div className="flex items-center gap-2">
                                <span className="font-mono text-xs text-gray-500">{pi.code}</span>
                                <span className="font-medium text-gray-900">{pi.name}</span>
                                <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-medium ${typeColors[pi.type]}`}>{pi.type}</span>
                              </div>
                              <span className="text-xs font-medium text-gray-600">{formatCurrency(pi.sellingPrice)}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Members table */}
                  {itemForm.groupMembers.length === 0 ? (
                    <div className="rounded-lg bg-purple-100/50 p-8 text-center">
                      <Layers className="mx-auto mb-2 h-8 w-8 text-purple-300" />
                      <p className="text-sm text-purple-600">Belum ada item dalam group. Cari & tambahkan item di atas.</p>
                    </div>
                  ) : (
                    <div className="app-table-scroll overflow-x-auto rounded-lg border border-purple-200 bg-white app-rail-table" ref={alignRailTable}>
                      <table className="w-full text-sm">
                        <thead className="bg-purple-100/70">
                          <tr>
                            <th className="px-3 py-2 text-left text-xs font-medium text-purple-700">Kode</th>
                            <th className="px-3 py-2 text-left text-xs font-medium text-purple-700">Nama Item</th>
                            <th className="px-3 py-2 text-left text-xs font-medium text-purple-700">Jenis</th>
                            <th className="px-3 py-2 text-center text-xs font-medium text-purple-700 w-20">Qty</th>
                            <th className="px-3 py-2 text-center text-xs font-medium text-purple-700 w-36">Harga Satuan</th>
                            <th className="px-3 py-2 text-right text-xs font-medium text-purple-700">Subtotal</th>
                            <th className="px-3 py-2 w-10"></th>
                          </tr>
                        </thead>
                        <tbody>
                          {itemForm.groupMembers.map((member) => (
                            <tr key={member.itemId} className="border-t border-purple-100">
                              <td className="px-3 py-2 font-mono text-xs text-gray-600">{member.itemCode}</td>
                              <td className="px-3 py-2 text-gray-900">{member.itemName}</td>
                              <td className="px-3 py-2"><span className={`rounded-full px-1.5 py-0.5 text-[10px] font-medium ${typeColors[member.itemType]}`}>{member.itemType}</span></td>
                              <td className="px-3 py-2">
                                <input type="number" min="1" value={member.qty} onChange={(e) => updateMember(member.itemId, 'qty', parseInt(e.target.value) || 1)} className="w-full rounded border border-gray-300 px-2 py-1 text-center text-sm outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500" />
                              </td>
                              <td className="px-3 py-2">
                                <div className="text-right font-medium text-gray-700">{formatCurrency(member.unitPrice)}</div>
                              </td>
                              <td className="px-3 py-2 text-right font-medium text-gray-900">{formatCurrency(member.unitPrice * member.qty)}</td>
                              <td className="px-3 py-2">
                                <button type="button" onClick={() => removeMember(member.itemId)} className="rounded p-1 text-red-500 hover:bg-red-50"><X className="h-4 w-4" /></button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr className="border-t-2 border-purple-200 bg-purple-50">
                            <td colSpan={5} className="px-3 py-2 text-right text-xs font-semibold text-gray-700">Total Harga Item</td>
                            <td className="px-3 py-2 text-right font-bold text-gray-900">{formatCurrency(memberSubtotal(itemForm.groupMembers))}</td>
                            <td></td>
                          </tr>
                          <tr className="bg-purple-50">
                            <td colSpan={5} className="px-3 pb-2 text-right text-xs font-bold text-purple-700">Harga 1 Group</td>
                            <td className="px-3 pb-2 text-right text-lg font-bold text-purple-700">{formatCurrency(itemForm.sellingPrice)}</td>
                            <td></td>
                          </tr>
                          {itemForm.sellingPrice < memberSubtotal(itemForm.groupMembers) && (
                            <tr className="bg-green-50">
                              <td colSpan={5} className="px-3 pb-2 text-right text-xs font-medium text-green-700">Hemat</td>
                              <td className="px-3 pb-2 text-right font-bold text-green-700">{formatCurrency(memberSubtotal(itemForm.groupMembers) - itemForm.sellingPrice)}</td>
                              <td></td>
                            </tr>
                          )}
                        </tfoot>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {false && <div className="flex gap-6">
                {(itemForm.type === 'Jasa' || itemForm.type === 'Group') && <label className="flex items-center gap-2 text-sm text-gray-700">
                  <input type="checkbox" checked={itemForm.isActive} onChange={(e) => setItemForm({ ...itemForm, isActive: e.target.checked })} className="h-4 w-4 rounded text-blue-600" />
                  Aktif
                </label>}
                <label className="flex items-center gap-2 text-sm text-gray-700">
                  <input type="checkbox" checked={itemForm.isQuickService} onChange={(e) => setItemForm({ ...itemForm, isQuickService: e.target.checked })} className="h-4 w-4 rounded text-blue-600" />
                  Layanan Cepat (Template)
                </label>
              </div>}
              <div className="flex justify-end gap-2 border-t border-slate-300 pt-3 max-sm:fixed max-sm:inset-x-3 max-sm:bottom-[calc(76px+env(safe-area-inset-bottom))] max-sm:z-30 max-sm:mx-auto max-sm:max-w-md max-sm:rounded-lg max-sm:border max-sm:bg-white max-sm:p-2 max-sm:shadow-lg lg:hidden">
                <button type="button" onClick={() => setShowItemModal(false)} title="Tutup" className="flex h-10 items-center justify-center rounded border border-slate-300 bg-white px-4 text-slate-600 hover:bg-slate-100"><X className="mr-2 h-5 w-5" />Tutup</button>
                <button type="submit" disabled={isSavingItem} title="Simpan" className="flex h-10 max-sm:h-11 max-sm:flex-1 items-center justify-center rounded border border-blue-700 bg-blue-600 px-5 font-semibold text-white shadow-md hover:bg-blue-700 disabled:border-slate-300 disabled:bg-slate-200 disabled:text-slate-400"><Save className="mr-2 h-5 w-5" />Simpan</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========== Category Modal ========== */}
      {showCategoryList && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="category-master-title">
          <div className="w-full max-w-2xl overflow-hidden rounded-xl bg-white shadow-2xl">
            <header className="flex items-center justify-between border-b px-5 py-4">
              <div><h3 id="category-master-title" className="text-lg font-bold">Master Kategori Barang</h3><p className="text-sm text-slate-500">Favorit tampil paling atas ({favoriteCategoryCount}/5), sisanya menurut abjad.</p></div>
              <button type="button" onClick={closeCategoryList} aria-label="Tutup Master Kategori Barang"><X /></button>
            </header>
            <div className="flex items-center gap-2 border-b bg-slate-50 p-4">
              <label className="relative min-w-0 flex-1"><Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" /><input value={categorySearch} onChange={e => setCategorySearch(e.target.value)} aria-label="Cari kategori" placeholder="Cari nama atau kode kategori…" className="h-9 w-full rounded border bg-white pl-9 pr-3" /></label>
              {hasPermission('item:create') && <button type="button" onClick={() => openCategoryModal()} title="Kategori Baru" aria-label="Kategori Baru" className="grid h-9 w-9 place-items-center rounded bg-blue-600 text-white hover:bg-blue-700"><Plus className="h-5 w-5" /></button>}
            </div>
            <div className="app-table-scroll max-h-[50vh] overflow-y-auto">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-slate-600 text-white"><tr><th className="w-12 p-3"><span className="sr-only">Favorit</span></th><th className="p-3 text-left">Kode</th><th className="text-left">Nama Kategori</th><th>Barang</th><th>Status</th></tr></thead>
                <tbody>{shownCategories.map(row => <tr key={row.id} onClick={() => openCategoryModal(row)} className="cursor-pointer border-b hover:bg-blue-50"><td className="text-center">{!row.name.toUpperCase().startsWith('LAIN') && <button type="button" disabled={!hasPermission('item:edit') || (!row.isFavorite && favoriteCategoryCount >= 5)} onClick={event => { event.stopPropagation(); void toggleFavoriteCategory(row); }} aria-pressed={Boolean(row.isFavorite)} aria-label={`Favorit ${row.name}`} title={row.isFavorite ? 'Hapus dari favorit' : favoriteCategoryCount >= 5 ? 'Sudah 5 favorit' : 'Jadikan favorit'} className="rounded p-1.5 text-slate-400 hover:text-amber-500 disabled:cursor-not-allowed disabled:opacity-40"><Star className={`h-4 w-4 ${row.isFavorite ? 'fill-amber-400 text-amber-500' : ''}`} /></button>}</td><td className="p-3 font-mono">{row.code}</td><td><button type="button" className="text-left" aria-label={`Ubah kategori ${row.name}`}>{row.name}</button></td><td className="text-center font-semibold">{categoryItemCount(row.id)}</td><td className="text-center">{row.isActive ? 'Aktif' : 'Nonaktif'}</td></tr>)}
                  {!shownCategories.length && <tr><td colSpan={5} className="p-6 text-center text-slate-500">Kategori tidak ditemukan.</td></tr>}</tbody>
              </table>
            </div>
            <footer className="flex justify-end border-t p-4">
              <button type="button" onClick={closeCategoryList} className="rounded border px-5 py-2">Tutup</button>
            </footer>
          </div>
        </div>
      )}

      {showCategoryModal && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label={editingCategory ? 'Ubah Kategori' : 'Kategori Baru'}>
          <form onSubmit={saveCategory} className="w-full max-w-sm space-y-3 rounded-xl bg-white p-5 shadow-2xl">
            <h4 className="text-base font-bold">{editingCategory ? `Ubah Kategori ${editingCategory.code}` : 'Kategori Baru'}</h4>
            <label className="block text-sm">Nama Kategori<input required autoFocus value={categoryForm.name} onChange={e => setCategoryForm({ ...categoryForm, name: e.target.value })} className="mt-1 h-9 w-full rounded border px-3" /></label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={categoryForm.isActive} onChange={e => setCategoryForm({ ...categoryForm, isActive: e.target.checked })} />Aktif</label>
            <div className="flex items-center gap-2 pt-1">
              {editingCategory && hasPermission('item:delete') && <button type="button" onClick={() => void removeCategory(editingCategory)} className="flex items-center gap-1 rounded border border-red-300 px-3 py-2 text-red-600"><Trash2 className="h-4 w-4" />Hapus</button>}
              <button type="button" onClick={() => setShowCategoryModal(false)} className="ml-auto rounded border px-4 py-2">Batal</button>
              {hasPermission(editingCategory ? 'item:edit' : 'item:create') && <button type="submit" className="rounded bg-blue-600 px-4 py-2 font-semibold text-white hover:bg-blue-700">Simpan</button>}
            </div>
          </form>
        </div>
      )}


      {showBrandModal && (
        <div data-item-brand-master-modal className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="item-brand-master-title">
          <div className="w-full max-w-2xl overflow-hidden rounded-xl bg-white shadow-2xl">
            <header className="flex items-center justify-between border-b px-5 py-4">
              <div><h3 id="item-brand-master-title" className="text-lg font-bold">Master Merek Barang</h3><p className="text-sm text-slate-500">{brandOrderMode === 'manual' ? 'Urutan diatur sendiri. Klik merek untuk mengubah nomornya.' : 'Urutan otomatis dari merek yang paling banyak digunakan.'}</p></div>
              <button type="button" onClick={closeBrandModal} aria-label="Tutup Master Merek Barang"><X /></button>
            </header>
            <div className="flex flex-wrap items-center gap-2 border-b bg-slate-50 p-4">
              <label className="relative min-w-0 flex-1"><Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" /><input value={brandSearch} onChange={e => setBrandSearch(e.target.value)} aria-label="Cari merek" placeholder="Cari nama atau kode merek…" className="h-9 w-full rounded border bg-white pl-9 pr-3" /></label>
              {hasPermission('item:create') && <button type="button" onClick={() => openBrandEditor()} title="Merek Baru" aria-label="Merek Baru" className="grid h-9 w-9 place-items-center rounded bg-blue-600 text-white hover:bg-blue-700"><Plus className="h-5 w-5" /></button>}
              <select value={brandOrderMode} disabled={!hasPermission('item:edit')} onChange={e => void changeBrandOrderMode(e.target.value)} aria-label="Cara mengurutkan merek" className="h-9 rounded border bg-white px-2 text-sm"><option value="auto">Urutan otomatis</option><option value="manual">Urutan manual</option></select>
            </div>
            <div className="app-table-scroll max-h-[50vh] overflow-y-auto">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-slate-600 text-white"><tr><th className="p-3 text-left">Kode</th><th className="text-left">Nama Merek</th><th>Barang</th><th>Status</th></tr></thead>
                <tbody>{shownItemBrands.map(row => <tr key={row.id} onClick={() => openBrandEditor(row)} className="cursor-pointer border-b hover:bg-blue-50"><td className="p-3 font-mono">{row.code}</td><td><button type="button" className="text-left" aria-label={`Ubah merek ${row.name}`}>{row.name}</button></td><td className="text-center font-semibold">{row.usageCount || 0}</td><td className="text-center">{row.isActive ? 'Aktif' : 'Nonaktif'}</td></tr>)}
                  {!shownItemBrands.length && <tr><td colSpan={4} className="p-6 text-center text-slate-500">Merek tidak ditemukan.</td></tr>}</tbody>
              </table>
            </div>
            <footer className="flex justify-end border-t p-4">
              <button type="button" onClick={closeBrandModal} className="rounded border px-5 py-2">Tutup</button>
            </footer>
          </div>
        </div>
      )}

      {brandEditorOpen && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label={brandForm.id ? 'Ubah Merek' : 'Merek Baru'}>
          <form data-item-brand-master-form onSubmit={saveItemBrand} className="w-full max-w-sm space-y-3 rounded-xl bg-white p-5 shadow-2xl">
            <h4 className="text-base font-bold">{brandForm.id ? `Ubah Merek ${brandForm.code}` : 'Merek Baru'}</h4>
            <label className="block text-sm">Nama Merek<input required autoFocus value={brandForm.name} onChange={e => setBrandForm({...brandForm,name:e.target.value})} className="mt-1 h-9 w-full rounded border px-3 uppercase" /></label>
            <label className="block text-sm">Urutan<input type="text" inputMode="numeric" maxLength={4} value={brandOrder} disabled={brandOrderMode !== 'manual'} onChange={e => setBrandOrder(e.target.value.replace(/\D/g, ''))} placeholder={brandOrderMode === 'manual' ? 'Paling bawah' : 'Otomatis'} className="mt-1 h-9 w-24 rounded border px-3 disabled:bg-slate-100 disabled:text-slate-500" />
              {brandOrderMode !== 'manual' && <span className="mt-1 block text-xs text-slate-500">Pilih “Urutan manual” untuk mengubah nomor.</span>}</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={brandForm.isActive} onChange={e => setBrandForm({...brandForm,isActive:e.target.checked})} />Aktif</label>
            <div className="flex items-center gap-2 pt-1">
              {brandForm.id && hasPermission('item:delete') && <button type="button" onClick={() => { const row = itemBrands.find(entry => entry.id === brandForm.id); if (row) void removeItemBrand(row); }} className="flex items-center gap-1 rounded border border-red-300 px-3 py-2 text-red-600"><Trash2 className="h-4 w-4" />Hapus</button>}
              <button type="button" onClick={() => setBrandEditorOpen(false)} className="ml-auto rounded border px-4 py-2">Batal</button>
              {(brandForm.id ? hasPermission('item:edit') : hasPermission('item:create')) && <button type="submit" className="rounded bg-blue-600 px-4 py-2 font-semibold text-white hover:bg-blue-700">Simpan</button>}
            </div>
          </form>
        </div>
      )}

      {/* ============================================================ */}
      {/* IMPORT CSV MODAL */}
      {/* ============================================================ */}
      {showPrintOptions && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/45 p-4">
          <div className="max-h-full w-full max-w-lg overflow-y-auto rounded-xl bg-white shadow-2xl">
            <header className="flex items-center justify-between border-b px-5 py-4">
              <div><h3 className="text-lg font-bold text-slate-900">Opsi Cetak Barang &amp; Jasa</h3><p className="text-sm text-slate-500">{filteredItems.length} item sesuai filter aktif</p></div>
              <button type="button" onClick={() => setShowPrintOptions(false)} className="rounded p-2 hover:bg-slate-100" aria-label="Tutup opsi cetak"><X className="h-5 w-5" /></button>
            </header>
            <div className="space-y-3 p-5">
              <fieldset>
                <legend className="mb-2 font-semibold text-slate-900">Orientasi kertas</legend>
                <div className="flex flex-wrap gap-4">
                  <label className="flex cursor-pointer items-center gap-2">
                    <input type="radio" name="print-orientation" checked={printOrientation === 'portrait'} onChange={() => setPrintOrientation('portrait')} />
                    Portrait (tegak)
                  </label>
                  <label className="flex cursor-pointer items-center gap-2">
                    <input type="radio" name="print-orientation" checked={printOrientation === 'landscape'} onChange={() => setPrintOrientation('landscape')} />
                    Landscape (mendatar)
                  </label>
                </div>
              </fieldset>
              <label className={`flex cursor-pointer items-start gap-3 rounded-lg border p-4 ${!printGroupByCategory ? 'border-blue-600 bg-blue-50' : 'border-slate-200'}`}>
                <input type="radio" name="print-layout" checked={!printGroupByCategory} onChange={() => setPrintGroupByCategory(false)} className="mt-1" />
                <span><strong className="block text-slate-900">Daftar biasa</strong><span className="text-sm text-slate-500">Urutan mengikuti tabel yang sedang ditampilkan.</span></span>
              </label>
              <label className={`flex cursor-pointer items-start gap-3 rounded-lg border p-4 ${printGroupByCategory ? 'border-blue-600 bg-blue-50' : 'border-slate-200'}`}>
                <input type="radio" name="print-layout" checked={printGroupByCategory} onChange={() => setPrintGroupByCategory(true)} className="mt-1" />
                <span><strong className="flex items-center gap-2 text-slate-900"><FolderTree className="h-4 w-4 text-blue-700" />Group berdasarkan kategori</strong><span className="text-sm text-slate-500">Kategori diurutkan A-Z dan menampilkan jumlah item per kategori.</span></span>
              </label>
            </div>
            <footer className="flex justify-end gap-3 border-t bg-slate-50 px-5 py-4">
              <button type="button" onClick={() => setShowPrintOptions(false)} className="rounded-lg border border-slate-300 bg-white px-5 py-2.5 font-medium text-slate-700">Batal</button>
              <button type="button" onClick={() => { setShowPrintOptions(false); printCurrentData(); }} className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-5 py-2.5 font-semibold text-white hover:bg-blue-800"><Printer className="h-4 w-4" />Cetak / Simpan PDF</button>
            </footer>
          </div>
        </div>
      )}

      {showImportModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[95vh] w-full max-w-4xl overflow-y-auto rounded-xl bg-white shadow-2xl">
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-gray-200 bg-gradient-to-r from-green-600 to-emerald-600 px-6 py-4 rounded-t-xl text-white">
              <div className="flex items-center gap-3">
                <Upload className="h-6 w-6" />
                <div>
                  <h3 className="text-lg font-bold">Import Barang & Jasa dari CSV / Excel</h3>
                  <p className="text-sm text-green-100">Mendukung file Accurate Online (.xlsx) dan CSV</p>
                </div>
              </div>
              <button onClick={() => setShowImportModal(false)} className="rounded-lg p-2 hover:bg-white/20">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              {/* Success Message */}
              {importSuccess && (
                <div className="rounded-lg bg-green-50 border border-green-200 p-4 flex items-center gap-3">
                  <CheckCircle2 className="h-6 w-6 text-green-600" />
                  <p className="text-green-800 font-medium">{importSuccess}</p>
                </div>
              )}

              {/* Instructions */}
              <div className="rounded-lg bg-blue-50 border border-blue-200 p-4">
                <h4 className="font-semibold text-blue-800 mb-2 flex items-center gap-2">
                  <FileText className="h-5 w-5" /> Panduan Import - Support Accurate Online
                </h4>
                <div className="grid md:grid-cols-2 gap-4">
                  <div>
                    <p className="text-xs font-bold text-blue-800 mb-1">📥 Dari Accurate Online:</p>
                    <ol className="text-sm text-blue-700 space-y-1 list-decimal list-inside">
                      <li>Buka Accurate Online → <strong>Barang & Jasa</strong></li>
                      <li>Klik tombol <strong>Export / Download</strong> (Excel .xlsx atau CSV)</li>
                      <li>Pilih format .xlsx atau CSV saat mengunduh dari Accurate</li>
                      <li>Upload file tersebut di bawah → sistem otomatis mapping kolom</li>
                    </ol>
                    <div className="mt-2 bg-white rounded p-2 border border-blue-200">
                      <p className="text-xs font-semibold text-gray-700">Kolom Accurate yang terbaca otomatis:</p>
                      <p className="text-xs text-gray-600">Kode Barang → kode, Nama Barang → nama, Jenis Barang → jenis, Kategori → kategori, Merek → merek, Satuan → satuan, Harga Jual → harga jual opsional.</p>
                      <p className="mt-1 text-xs text-amber-700">Kolom stok dan harga beli dari file tidak diimpor ke master; keduanya masuk melalui transaksi persediaan/pembelian.</p>
                    </div>
                  </div>
                  <div>
                    <p className="text-xs font-bold text-blue-800 mb-1">📄 Dari Template CSV:</p>
                    <ol className="text-sm text-blue-700 space-y-1 list-decimal list-inside">
                      <li><strong>Download template</strong> CSV</li>
                      <li>Buka dengan <strong>Excel / Google Sheets</strong></li>
                      <li>Isi data barang/jasa Anda</li>
                      <li>Save sebagai <strong>CSV</strong> & upload</li>
                    </ol>
                  </div>
                </div>
                <div className="mt-3">
                  <p className="text-xs text-blue-700 font-medium mb-2">📋 Format Kolom (wajib untuk CSV manual):</p>
                  <div className="grid grid-cols-2 md:grid-cols-3 gap-1 text-xs">
                    <div><strong>kode</strong> — Kode barang (unique)</div>
                    <div><strong>nama</strong> — Nama barang</div>
                    <div><strong>jenis</strong> — Persediaan / Jasa / Non Persediaan / Group</div>
                    <div><strong>kategori</strong> — Nama kategori</div>
                    <div><strong>merek</strong> — Merek (opsional)</div>
                    <div><strong>satuan</strong> — PCS / SET / JASA dll</div>
                    <div><strong>harga_jual</strong> — Angka (opsional)</div>
                    <div><strong>layanan_cepat</strong> — ya / tidak</div>
                    <div><strong>keterangan</strong> — Opsional</div>
                  </div>
                </div>
              </div>

              {/* Download Template Button */}
              <div className="flex flex-col sm:flex-row gap-3">
                <button
                  onClick={downloadTemplate}
                  className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg border-2 border-blue-500 bg-blue-50 px-5 py-3 font-semibold text-blue-700 hover:bg-blue-100 transition-colors"
                >
                  <Download className="h-5 w-5" /> 1. Download Template CSV
                </button>

                {/* Upload File */}
                <label className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg border-2 border-green-500 bg-green-50 px-5 py-3 font-semibold text-green-700 hover:bg-green-100 transition-colors cursor-pointer">
                  <Upload className="h-5 w-5" /> 2. Upload File (CSV / Excel / Accurate)
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".csv,.txt,.xlsx"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                </label>
              </div>

              {/* Errors */}
              {importErrors.length > 0 && (
                <div className="rounded-lg bg-red-50 border border-red-200 p-4">
                  <h4 className="font-semibold text-red-800 mb-2 flex items-center gap-2">
                    <AlertCircle className="h-5 w-5" /> {importErrors.length} Error Ditemukan
                  </h4>
                  <ul className="text-sm text-red-700 space-y-1 max-h-40 overflow-y-auto">
                    {importErrors.slice(0, 20).map((err, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <span className="text-red-500">•</span>
                        <span>{err}</span>
                      </li>
                    ))}
                    {importErrors.length > 20 && (
                      <li className="text-red-500 italic">... dan {importErrors.length - 20} error lainnya</li>
                    )}
                  </ul>
                </div>
              )}

              {/* Preview */}
              {importPreview.length > 0 && (
                <div>
                  <h4 className="font-semibold text-gray-900 mb-3 flex items-center gap-2">
                    <CheckCircle2 className="h-5 w-5 text-green-600" />
                    Preview: {importPreview.length} baris siap diimport
                  </h4>
                  <div className="app-table-scroll overflow-x-auto rounded-lg border border-gray-200 max-h-96">
                    <table className="w-full text-sm">
                      <thead className="bg-gray-100 text-xs text-gray-600 sticky top-0">
                        <tr>
                          <th className="px-3 py-2 text-left font-medium">#</th>
                          <th className="px-3 py-2 text-left font-medium">Kode</th>
                          <th className="px-3 py-2 text-left font-medium">Nama</th>
                          <th className="px-3 py-2 text-left font-medium">Jenis</th>
                          <th className="px-3 py-2 text-left font-medium">Kategori</th>
                          <th className="px-3 py-2 text-right font-medium">Harga Jual</th>
                        </tr>
                      </thead>
                      <tbody>
                        {importPreview.map((row, i) => (
                          <tr key={i} className="border-t border-gray-100 hover:bg-gray-50">
                            <td className="px-3 py-2 text-gray-500">{i + 1}</td>
                            <td className="px-3 py-2 font-mono text-xs">{row.code}</td>
                            <td className="px-3 py-2 font-medium">{row.name}</td>
                            <td className="px-3 py-2">
                              <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${typeColors[row.type]}`}>
                                {row.type}
                              </span>
                            </td>
                            <td className="px-3 py-2 text-xs">
                              {row.categoryName}
                              {row._isNewCategory && <span className="ml-1 text-[10px] text-green-600">(baru)</span>}
                            </td>
                            <td className="px-3 py-2 text-right font-semibold">Rp {row.sellingPrice.toLocaleString('id-ID')}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Actions */}
              <div className="flex justify-end gap-3 border-t border-gray-200 pt-4">
                <button
                  type="button"
                  onClick={() => setShowImportModal(false)}
                  className="rounded-lg border border-gray-300 px-5 py-2.5 font-medium text-gray-700 hover:bg-gray-50"
                >
                  Batal
                </button>
                {importPreview.length > 0 && (
                  <button
                    type="button"
                    onClick={confirmImport}
                    className="inline-flex items-center gap-2 rounded-lg bg-green-600 px-6 py-2.5 font-semibold text-white shadow-lg shadow-green-600/30 hover:bg-green-700"
                  >
                    <CheckCircle2 className="h-5 w-5" /> Import {importPreview.length} Barang Sekarang
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
    </div>
  );
}
