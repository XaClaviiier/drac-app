import { useCallback, useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from 'react';
import { Navigate, Outlet, useMatch, useNavigate, useOutletContext, useParams } from 'react-router-dom';
import { List, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import DocumentTabBar from '../components/DocumentTabBar';
import { ui } from '../components/ui/interfaceStandards';
import OrderBarangList from './OrderBarangList';

type DocumentTab = { id: string; label: string };

export type OrderBarangSession = {
  renderTabs: (tools?: ReactNode, busy?: boolean) => ReactNode;
  /** Editor memberi tahu nomor order setelah dimuat, supaya tab memakai nomor itu. */
  rememberDocument: (id: string, label: string) => void;
  closeDocument: (id: string) => void;
  refreshList: () => void;
};

export const useOrderBarangSession = () => useOutletContext<OrderBarangSession>();

/** Tautan lama /requests/:id (notifikasi, riwayat) dibuka di tab dokumen. */
export function LegacyOrderBarangRedirect() {
  const { id = '' } = useParams();
  return <Navigate to={`/requests/view/${encodeURIComponent(id)}`} replace />;
}

function readTabs(key: string): DocumentTab[] {
  try {
    const saved: unknown = JSON.parse(sessionStorage.getItem(key) || '[]');
    if (!Array.isArray(saved)) return [];
    const seen = new Set<string>();
    return saved.filter((tab): tab is DocumentTab => {
      if (!tab || typeof tab.id !== 'string' || typeof tab.label !== 'string' || seen.has(tab.id)) return false;
      seen.add(tab.id);
      return true;
    });
  } catch { return []; }
}

export default function OrderBarangWorkspace() {
  const { currentUser } = useApp();
  const navigate = useNavigate();
  const isList = Boolean(useMatch('/requests'));
  const isNew = Boolean(useMatch('/requests/new'));
  const detailRoute = useMatch('/requests/view/:id');
  const activeId = detailRoute?.params.id ?? '';
  const tabKey = `order-barang-tabs:${currentUser?.id || currentUser?.username || 'user'}`;
  const [tabs, setTabs] = useState<DocumentTab[]>(() => readTabs(tabKey));
  const [listRefresh, setListRefresh] = useState(0);

  useLayoutEffect(() => {
    if (!activeId) return;
    setTabs(current => current.some(tab => tab.id === activeId) ? current : [...current, { id: activeId, label: 'Memuat…' }]);
  }, [activeId]);
  useEffect(() => {
    try { sessionStorage.setItem(tabKey, JSON.stringify(tabs)); } catch { /* Tab tetap jalan di halaman ini. */ }
  }, [tabs, tabKey]);

  const rememberDocument = useCallback((id: string, label: string) => {
    setTabs(current => current.some(tab => tab.id === id)
      ? current.map(tab => tab.id === id ? { ...tab, label } : tab)
      : [...current, { id, label }]);
  }, []);
  const closeDocument = useCallback((id: string) => {
    setTabs(current => {
      const remaining = current.filter(tab => tab.id !== id);
      if (activeId === id) {
        const adjacent = remaining[Math.min(current.findIndex(tab => tab.id === id), remaining.length - 1)];
        navigate(adjacent ? `/requests/view/${encodeURIComponent(adjacent.id)}` : '/requests', { replace: true });
      }
      return remaining;
    });
  }, [activeId, navigate]);
  const refreshList = useCallback(() => setListRefresh(value => value + 1), []);

  const renderTabs = useCallback<OrderBarangSession['renderTabs']>((tools, busy = false) => <DocumentTabBar label="Tab Order Barang" activeKey={isNew ? 'new' : activeId || 'list'}>
    <button type="button" className={`${ui.childListTab} !sticky left-0 !z-10`} title="Daftar Order Barang" aria-label="Kembali ke daftar Order Barang"
      aria-current={isList ? 'page' : undefined} disabled={busy} onClick={() => navigate('/requests')}><List size={20}/></button>
    {isNew && <div className={ui.childTabActive}>
      <button type="button" aria-current="page" disabled={busy}>Order Baru</button>
      <button type="button" disabled={busy} aria-label="Tutup Order Barang baru" onClick={() => navigate('/requests')}><X size={16}/></button>
    </div>}
    {tabs.map(tab => <div key={tab.id} className={tab.id === activeId ? ui.childTabActive : ui.childTab}>
      <button type="button" title={tab.label} disabled={busy} aria-current={tab.id === activeId ? 'page' : undefined}
        onClick={() => navigate(`/requests/view/${encodeURIComponent(tab.id)}`)}>{tab.label}</button>
      <button type="button" disabled={busy} aria-label={`Tutup ${tab.label}`} onClick={() => closeDocument(tab.id)}><X size={16}/></button>
    </div>)}
    {tools}
  </DocumentTabBar>, [isNew, isList, activeId, tabs, navigate, closeDocument]);

  const session = useMemo<OrderBarangSession>(() => ({ renderTabs, rememberDocument, closeDocument, refreshList }), [renderTabs, rememberDocument, closeDocument, refreshList]);
  return <>
    <OrderBarangList visible={isList} tabs={isList ? renderTabs() : null} refreshKey={listRefresh}/>
    <Outlet context={session}/>
  </>;
}
