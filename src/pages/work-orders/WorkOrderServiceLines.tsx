import type { WorkOrderService } from '../../types';
import type { WorkOrderEditorForm } from './workOrderEditorTypes';

export interface WorkOrderServiceLinesProps {
  formData: Pick<WorkOrderEditorForm, 'services'>;
  isPackageHeaderService: (service: WorkOrderService) => boolean;
  isPackageMemberService: (service: WorkOrderService) => boolean;
  openServiceEditor: (service: WorkOrderService) => void;
  selectedServiceId: string;
  serviceReceiptName: (service: WorkOrderService) => string;
  serviceItemCode: (service: WorkOrderService) => string;
  serviceBarcodeOrCode: (service: WorkOrderService) => string;
}

/** Daftar baris Barang/Jasa tab Rincian editor WO: kartu mobile dan tabel desktop, termasuk anggota paket. */
export default function WorkOrderServiceLines({
  formData, isPackageHeaderService, isPackageMemberService, openServiceEditor, selectedServiceId, serviceReceiptName, serviceItemCode, serviceBarcodeOrCode,
}: WorkOrderServiceLinesProps) {
  return (
    <>
      <div data-wo-mobile-service-list className="space-y-2 sm:hidden">
        {formData.services.length === 0 && (
          <div className="rounded-xl border border-dashed border-gray-300 bg-gray-50 px-4 py-8 text-center text-sm text-gray-500">
            Belum ada layanan atau barang.
          </div>
        )}
        {formData.services.map((service, index) => {
          const isGroupHeader = isPackageHeaderService(service);
          const isGroupMember = isPackageMemberService(service);
          if (isGroupMember) return null;
          const packageMembers = isGroupHeader
            ? formData.services.slice(index + 1).filter((candidate, memberIndex, following) => (
                isPackageMemberService(candidate)
                && following.slice(0, memberIndex).every(isPackageMemberService)
              ))
            : [];
          const visibleIndex = formData.services.slice(0, index).filter(candidate => !isPackageMemberService(candidate)).length + 1;
          return (
            <div
              key={service.id}
              role="button"
              tabIndex={0}
              onClick={() => openServiceEditor(service)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  openServiceEditor(service);
                }
              }}
              title="Klik untuk membuka rincian barang atau jasa"
              className={`cursor-pointer rounded-lg border p-2.5 transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500 ${isGroupHeader ? 'border-purple-200 bg-purple-50' : 'border-gray-200 bg-white hover:bg-blue-50/40'}`}
            >
              <div className="flex items-start gap-2">
                <span className="mt-0.5 text-xs text-gray-400">{visibleIndex}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className={`break-words text-sm font-semibold ${isGroupHeader ? 'text-purple-700' : 'text-gray-900'}`}>{serviceReceiptName(service)}</p>
                    {isGroupHeader && <span className="rounded bg-purple-100 px-1.5 py-0.5 text-[9px] font-medium text-purple-700">Harga Paket</span>}
                  </div>
                  {service.code && <p className="font-mono text-[10px] text-gray-400">{service.code}</p>}
                </div>
                <div className="ml-auto flex-shrink-0 text-right">
                  <p className="text-[9px] font-semibold uppercase text-gray-400">Subtotal</p>
                  <p className={`whitespace-nowrap text-xs font-bold ${isGroupHeader ? 'text-purple-700' : 'text-gray-900'}`}>Rp {(service.price * service.qty).toLocaleString('id-ID')}</p>
                </div>
              </div>
              {packageMembers.length > 0 && (
                <div className="mt-1.5 space-y-0.5 border-l-2 border-purple-200 pl-2 text-[10px] leading-4 text-slate-600">
                  {packageMembers.map(member => <p key={member.id}><span className="font-mono text-purple-500">{serviceItemCode(member)}</span> · {serviceReceiptName(member)} ×{member.qty}</p>)}
                </div>
              )}
              <div className="mt-2 grid grid-cols-2 gap-2 border-t border-gray-200 pt-2 text-xs">
                <span className="text-gray-500">Qty <strong className="ml-1 text-gray-800">{service.qty}</strong></span>
                <span className="text-right text-gray-500">Harga <strong className={isGroupHeader ? 'ml-1 text-purple-700' : 'ml-1 text-gray-800'}>Rp {service.price.toLocaleString('id-ID')}</strong></span>
              </div>
            </div>
          );
        })}
      </div>
      <div data-wo-items-table className="app-table-scroll hidden overflow-x-auto rounded border border-gray-400 bg-white shadow-[0_2px_7px_rgba(15,23,42,0.18)] sm:block lg:min-h-[calc(100dvh-520px)] [@media(min-width:1024px)_and_(min-height:820px)]:min-h-[calc(100dvh-400px)]">
        <table className="min-w-[920px] w-full text-sm">
          <thead className="bg-[var(--app-table-head)] text-xs uppercase text-white">
            <tr>
              <th className="w-10 px-3 py-2.5 text-center font-medium">No</th>
              <th className="px-3 py-2.5 text-left font-medium">Nama Barang/Jasa</th>
              <th className="w-40 px-3 py-2.5 text-left font-medium">Barcode / Kode</th>
              <th className="w-24 px-3 py-2.5 text-center font-medium">Qty</th>
              <th className="w-40 px-3 py-2.5 text-right font-medium">Harga Satuan</th>
              <th className="w-36 px-3 py-2.5 text-right font-medium">Subtotal</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {formData.services.map((service, index) => {
              const isGroupHeader = isPackageHeaderService(service);
              const isGroupMember = isPackageMemberService(service);
              if (isGroupMember) return null;
              const packageMembers = isGroupHeader
                ? formData.services.slice(index + 1).filter((candidate, memberIndex, following) => (
                    isPackageMemberService(candidate)
                    && following.slice(0, memberIndex).every(isPackageMemberService)
                  ))
                : [];
              const visibleIndex = formData.services.slice(0, index).filter(candidate => !isPackageMemberService(candidate)).length + 1;
              return (
                <tr
                  key={service.id}
                  onClick={() => openServiceEditor(service)}
                  title="Klik untuk membuka rincian barang atau jasa"
                  className={`cursor-pointer ${selectedServiceId === service.id ? 'bg-blue-100 outline outline-1 outline-blue-400' : isGroupHeader ? 'bg-purple-50' : 'hover:bg-blue-50/40'}`}
                >
                  <td className="px-3 py-2 text-center text-xs text-gray-400">{visibleIndex}</td>
                  <td className="px-3 py-2">
                    <div className="flex items-start gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className={`font-semibold ${isGroupHeader ? 'text-purple-700' : 'text-gray-900'}`}>{serviceReceiptName(service)}</p>
                          {isGroupHeader && <span className="rounded bg-purple-100 px-1.5 py-0.5 text-[10px] font-medium text-purple-700">Harga Paket</span>}
                        </div>
                        <p className="font-mono text-[10px] text-gray-400">{serviceItemCode(service)}</p>
                        {packageMembers.length > 0 && (
                          <div className="mt-1.5 border-l-2 border-purple-200 pl-2 text-[11px] text-slate-600">
                            <span className="mr-2 font-semibold text-purple-600">Isi paket:</span>
                            <span className="inline-flex flex-wrap gap-x-3 gap-y-0.5">
                              {packageMembers.map(member => <span key={member.id} className="inline-flex min-w-0 items-center gap-1"><span className="font-mono text-[9px] text-purple-500">{serviceItemCode(member)}</span><span>· {serviceReceiptName(member)} ×{member.qty}</span></span>)}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-2 font-mono text-xs text-gray-600">{serviceBarcodeOrCode(service)}</td>
                  <td className="px-3 py-2 text-center font-medium tabular-nums">{service.qty}</td>
                  <td className={`px-3 py-2 text-right tabular-nums ${isGroupHeader ? 'font-bold text-purple-700' : service.price === 0 ? 'text-amber-700' : 'text-gray-800'}`}>
                    Rp {service.price.toLocaleString('id-ID')}
                  </td>
                  <td className={`px-3 py-2 text-right font-bold whitespace-nowrap ${isGroupHeader ? 'text-purple-700' : 'text-gray-900'}`}>
                    Rp {(service.price * service.qty).toLocaleString('id-ID')}
                  </td>
                </tr>
              );
            })}
            {formData.services.filter(service => !isPackageMemberService(service)).length === 0 && (
              <tr>
                <td colSpan={6} className="h-48 px-4 text-center text-sm text-gray-400">
                  Belum ada layanan atau barang.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
