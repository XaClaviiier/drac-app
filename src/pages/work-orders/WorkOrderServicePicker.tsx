import type { Dispatch, RefObject, SetStateAction } from 'react';
import { CheckCircle2, Plus, RefreshCw, Search, Star } from 'lucide-react';
import ItemSearchOption from '../../components/ItemSearchOption';
import type { Item, Permission, WorkOrder, WorkOrderService } from '../../types';
import type { WorkOrderEditorForm } from './workOrderEditorTypes';

export interface WorkOrderServicePickerProps {
  quickServicesRef: RefObject<HTMLDivElement | null>;
  editingWO: WorkOrder | null;
  formData: Pick<WorkOrderEditorForm, 'services'>;
  isPackageMemberService: (service: WorkOrderService) => boolean;
  customerVehicleReady: boolean;
  isAutoRegistering: boolean;
  availableServiceItems: Item[];
  isItemAdded: (itemId: string) => boolean;
  compatibilityBadge: (item: Item) => { label: string; className: string } | null;
  hasPermission: (perm: Permission) => boolean;
  isServiceSearching: boolean;
  serviceSearch: string;
  serviceSearchFocused: boolean;
  setServiceSearch: Dispatch<SetStateAction<string>>;
  setServiceSearchFocused: Dispatch<SetStateAction<boolean>>;
  setShowQuickAddItem: Dispatch<SetStateAction<boolean>>;
  showQuickServices: boolean;
  toggleQuickServices: () => void;
  selectQuickService: (itemId: string) => void;
  handleUseItem: (itemId: string) => Promise<void>;
}

/** Pemilih Barang/Jasa di tab Rincian editor WO: pencarian, hasil, tombol Baru, dan Quick Select favorit. */
export default function WorkOrderServicePicker({
  quickServicesRef, editingWO, formData, isPackageMemberService, customerVehicleReady, isAutoRegistering, availableServiceItems, isItemAdded, compatibilityBadge, hasPermission, isServiceSearching, serviceSearch, serviceSearchFocused, setServiceSearch, setServiceSearchFocused, setShowQuickAddItem, showQuickServices, toggleQuickServices, selectQuickService, handleUseItem,
}: WorkOrderServicePickerProps) {
  return (
    <div ref={quickServicesRef} className="relative z-20 mb-3 sm:mb-4">
      <div className="mb-2 flex items-center justify-between gap-3 sm:hidden">
        <h4 className="text-sm font-bold text-gray-900">Detail Paket &amp; Jasa</h4>
        <span className="text-[11px] font-medium text-gray-500">{formData.services.filter(service => !isPackageMemberService(service)).length} item</span>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={toggleQuickServices}
          disabled={!editingWO || !customerVehicleReady || isAutoRegistering}
          className={`inline-flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg border transition-colors ${showQuickServices ? 'border-amber-400 bg-amber-100 text-amber-600' : 'border-gray-300 bg-white text-gray-500 hover:border-amber-300 hover:text-amber-500'}`}
          title={showQuickServices ? 'Sembunyikan Quick Select' : 'Tampilkan Quick Select'}
        >
          <Star className={`h-5 w-5 ${showQuickServices ? 'fill-amber-400' : ''}`} />
        </button>
        <div
          className="relative flex-1"
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) setServiceSearchFocused(false);
          }}
        >
        <input
          type="text"
          value={serviceSearch}
          onChange={(event) => {
            setServiceSearch(event.target.value);
            setServiceSearchFocused(true);
          }}
          onFocus={() => setServiceSearchFocused(true)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || !serviceSearch.trim()) return;
            event.preventDefault();
            const query = serviceSearch.trim().toLowerCase();
            const matchingItems = availableServiceItems.filter(item =>
              item.code.toLowerCase().includes(query)
              || (item.barcode || '').toLowerCase().includes(query)
              || item.name.toLowerCase().includes(query)
              || (item.receiptDescription || '').toLowerCase().includes(query)
              || item.categoryName.toLowerCase().includes(query)
            );
            const selectedItem = matchingItems.find(item =>
              item.code.toLowerCase() === query
              || (item.barcode || '').toLowerCase() === query
              || item.name.toLowerCase() === query
            ) || matchingItems[0];
            if (selectedItem) {
              handleUseItem(selectedItem.id);
              setServiceSearch('');
              setServiceSearchFocused(false);
            }
          }}
          autoFocus
          disabled={!editingWO || !customerVehicleReady || isAutoRegistering}
          placeholder={!editingWO ? 'Register WO terlebih dahulu untuk menambah barang/jasa' : customerVehicleReady ? (isAutoRegistering ? 'Meregistrasikan WO...' : 'Cari/Pilih Barang dan Jasa') : 'Pilih pelanggan dan kendaraan terlebih dahulu'}
          className="w-full rounded-lg border border-blue-400 py-2.5 pl-3 pr-10 text-sm outline-none focus:ring-2 focus:ring-blue-500/20 disabled:cursor-not-allowed disabled:border-gray-300 disabled:bg-gray-100 disabled:text-gray-500"
        />
        {isServiceSearching ? (
          <RefreshCw className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-blue-600" />
        ) : (
          <Search className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
        )}
        {serviceSearchFocused && serviceSearch.trim() && (
          <div className="absolute -left-12 top-full z-50 mt-1 max-h-[min(18rem,42dvh)] w-[calc(100vw-2rem)] max-w-[calc(100vw-2rem)] overflow-y-auto overscroll-contain rounded-lg border border-gray-200 bg-white shadow-2xl sm:left-0 sm:right-0 sm:w-auto sm:max-w-none">
            {availableServiceItems.filter(item => {
              const query = serviceSearch.toLowerCase().trim();
              return item.code.toLowerCase().includes(query) || (item.barcode || '').toLowerCase().includes(query) || item.name.toLowerCase().includes(query) || (item.receiptDescription || '').toLowerCase().includes(query) || item.categoryName.toLowerCase().includes(query);
            }).slice(0, 12).map(item => {
              const added = isItemAdded(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={added}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => {
                    if (added) return;
                    handleUseItem(item.id);
                    setServiceSearch('');
                    setServiceSearchFocused(false);
                  }}
                  className={`grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 border-b border-gray-100 px-3 py-2.5 text-left last:border-0 ${added ? 'cursor-not-allowed bg-green-50 opacity-60' : 'active:bg-blue-100 hover:bg-blue-50'}`}
                >
                  <div className="min-w-0">
                    <ItemSearchOption name={item.name} code={item.code} selected={added}/>
                    {(() => {
                      const badge = compatibilityBadge(item);
                      return badge ? <span className={`mt-1 inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${badge.className}`}>{badge.label}</span> : null;
                    })()}
                  </div>
                  {added && <CheckCircle2 className="h-4 w-4 text-green-600" />}
                </button>
              );
            })}
          </div>
        )}
        </div>
        {hasPermission('item:create') && (
          <button type="button" disabled={!editingWO || !customerVehicleReady || isAutoRegistering} onClick={() => setShowQuickAddItem(true)} className="inline-flex h-10 w-10 flex-shrink-0 items-center justify-center gap-1 rounded-lg border border-green-300 text-sm font-medium text-green-700 hover:bg-green-50 disabled:cursor-not-allowed disabled:border-gray-200 disabled:text-gray-400 sm:w-auto sm:px-3">
            <Plus className="h-4 w-4" /> <span className="hidden sm:inline">Baru</span>
          </button>
        )}
        {!editingWO && <strong className="hidden shrink-0 text-sm text-gray-700 lg:block">{formData.services.filter(service => !isPackageMemberService(service)).length} Barang/Jasa</strong>}
      </div>
      {showQuickServices && (
        <div className="mt-2 flex flex-wrap gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2">
          {availableServiceItems.filter(item => item.isQuickService).map(item => {
            const added = isItemAdded(item.id);
            return (
              <button
                key={item.id}
                type="button"
                disabled={added}
                onClick={() => selectQuickService(item.id)}
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-semibold ${added ? 'cursor-not-allowed border-green-200 bg-green-100 text-green-700 opacity-60' : 'border-amber-300 bg-white text-gray-700 hover:bg-amber-100'}`}
              >
                {added ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />}
                {item.name}
              </button>
            );
          })}
          {availableServiceItems.filter(item => item.isQuickService).length === 0 && (
            <span className="px-2 py-1 text-xs italic text-gray-500">Belum ada Barang/Jasa favorit.</span>
          )}
        </div>
      )}
    </div>
  );
}
