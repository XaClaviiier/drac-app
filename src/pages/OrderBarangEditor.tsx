import { useOrderBarangSession } from './OrderBarangWorkspace';

/** Editor Order Barang: mode baru dan lihat. Diisi pada langkah berikutnya. */
export default function OrderBarangEditor({ mode }: { mode: 'new' | 'view' }) {
  const { renderTabs } = useOrderBarangSession();
  return <div className="app-module-page">{renderTabs()}<div className="app-module-panel" data-order-barang-mode={mode}/></div>;
}
