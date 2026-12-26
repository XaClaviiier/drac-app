import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AppProvider, useApp } from './context/AppContext';
import Layout from './components/Layout';
import Login from './pages/Login';
import type { Permission } from './types';

// Halaman dimuat per chunk saat pertama dibuka; Login ikut bundle awal.
const Dashboard = lazy(() => import('./pages/Dashboard'));
const VehicleRegister = lazy(() => import('./pages/VehicleRegister'));
const SalesInvoice = lazy(() => import('./pages/SalesInvoice'));
const Customers = lazy(() => import('./pages/Customers'));
const CustomerImportPage = lazy(() => import('./pages/CustomerImportPage'));
const WorkOrders = lazy(() => import('./pages/WorkOrders'));
const WorkOrderTimeline = lazy(() => import('./pages/WorkOrderTimeline'));
const ItemsAndServices = lazy(() => import('./pages/ItemsAndServices'));
const Branches = lazy(() => import('./pages/Branches'));
const UsersAndRoles = lazy(() => import('./pages/UsersAndRoles'));
const GoodsReceiptPage = lazy(() => import('./pages/GoodsReceipt'));
const GoodsReceiptEntry = lazy(() => import('./pages/GoodsReceiptEntry'));
const GoodsReceiptWorkspace = lazy(() => import('./pages/GoodsReceiptWorkspace'));
const Suppliers = lazy(() => import('./pages/Suppliers'));
const PurchaseInvoicesPage = lazy(() => import('./pages/PurchaseInvoices'));
const AIAssistant = lazy(() => import('./pages/AIAssistant'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));
const Warehouses = lazy(() => import('./pages/Warehouses'));
const WarehouseTransfers = lazy(() => import('./pages/WarehouseTransfersWorkspace'));
const WorkOrderReport = lazy(() => import('./pages/WorkOrderReport'));
const ReportsIndex = lazy(() => import('./pages/ReportsIndex'));
const CustomerPayments = lazy(() => import('./pages/CustomerPayments'));
const BranchDeposits = lazy(() => import('./pages/BranchDeposits'));
const CashAccounts = lazy(() => import('./pages/CashAccounts'));
const ChartOfAccounts = lazy(() => import('./pages/ChartOfAccounts'));
const GeneralLedger = lazy(() => import('./pages/GeneralLedger'));
const GeneralJournal = lazy(() => import('./pages/GeneralJournal'));
const OpeningBalances = lazy(() => import('./pages/OpeningBalances'));
const PerformanceBonus = lazy(() => import('./pages/PerformanceBonus'));
const SalesReport = lazy(() => import('./pages/SalesReport'));
const PurchaseReport = lazy(() => import('./pages/PurchaseReport'));
const InventoryReport = lazy(() => import('./pages/InventoryReport'));
const StockCardReport = lazy(() => import('./pages/StockCardReport'));
const StockMovementReport = lazy(() => import('./pages/StockMovementReport'));
const CashBankReport = lazy(() => import('./pages/CashBankReport'));
const ProfitLossReport = lazy(() => import('./pages/ProfitLossReport'));
const HistoricalQuickEntry = lazy(() => import('./pages/HistoricalQuickEntry'));
const OpeningStockImport = lazy(() => import('./pages/OpeningStockImport'));
const StockReorderReport = lazy(() => import('./pages/StockReorderReport'));
const OrderBarangWorkspace = lazy(() => import('./pages/OrderBarangWorkspace'));
const OrderBarangEditor = lazy(() => import('./pages/OrderBarangEditor'));
const LegacyOrderBarangRedirect = lazy(() => import('./pages/OrderBarangWorkspace').then(module => ({ default: module.LegacyOrderBarangRedirect })));
const ItemUsages = lazy(() => import('./pages/ItemUsages'));
const StockCountSheetReport = lazy(() => import('./pages/StockCountSheetReport'));
const StockCountSheetPrintReport = lazy(() => import('./pages/StockCountSheetPrintReport'));
const OnlineHelp = lazy(() => import('./pages/OnlineHelp'));

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { currentUser } = useApp();
  const location = useLocation();
  if (!currentUser) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }
  return <>{children}</>;
}

function RequirePermission({ permission, children }: { permission: Permission; children: React.ReactNode }) {
  const { hasPermission, hasLoadedData } = useApp();
  // Hanya loading pertama yang boleh menahan halaman. Refresh CRUD berjalan di
  // latar belakang supaya editor aktif (mis. New WO) tidak di-unmount dan reset.
  if (!hasLoadedData) return <div className="min-h-[40vh]" />;
  if (!hasPermission(permission)) return <Navigate to="/" replace />;
  return <>{children}</>;
}

function RequireAnyPermission({ permissions, children }: { permissions: Permission[]; children: React.ReactNode }) {
  const { hasPermission, hasLoadedData } = useApp();
  if (!hasLoadedData) return <div className="min-h-[40vh]" />;
  if (!permissions.some((permission) => hasPermission(permission))) return <Navigate to="/" replace />;
  return <>{children}</>;
}

const protectedPage = (permission: Permission, page: React.ReactNode) => (
  <RequirePermission permission={permission}>{page}</RequirePermission>
);

const protectedAnyPage = (permissions: Permission[], page: React.ReactNode) => (
  <RequireAnyPermission permissions={permissions}>{page}</RequireAnyPermission>
);

function AppRoutes() {
  const { currentUser } = useApp();

  return (
    <Suspense fallback={null}>
    <Routes>
      <Route path="/login" element={currentUser ? <Navigate to="/workorders/timeline" replace /> : <Login />} />
      <Route
        path="/"
        element={
          <RequireAuth>
            <Layout />
          </RequireAuth>
        }
      >
        <Route index element={<Dashboard />} />
        <Route path="vehicles" element={protectedPage('vehicle:view', <VehicleRegister />)} />
        <Route path="invoices" element={protectedPage('invoice:view', <SalesInvoice />)} />
        <Route path="customer-payments" element={protectedPage('payment:view', <CustomerPayments />)} />
        <Route path="branch-deposits" element={protectedAnyPage(['report:view', 'report:financial', 'cash:deposit'], <BranchDeposits />)} />
        <Route path="cash-accounts" element={protectedAnyPage(['report:view', 'report:financial'], <CashAccounts mode="cash" />)} />
        <Route path="bank-accounts" element={protectedAnyPage(['report:view', 'report:financial'], <CashAccounts mode="bank" />)} />
        <Route path="chart-of-accounts" element={protectedPage('settings:view', <ChartOfAccounts />)} />
        <Route path="general-ledger" element={protectedAnyPage(['report:view', 'report:financial'], <GeneralLedger />)} />
        <Route path="general-journal" element={protectedAnyPage(['report:view', 'report:financial'], <GeneralJournal />)} />
        <Route path="opening-balances" element={protectedPage('settings:edit', <OpeningBalances />)} />
        <Route path="customers" element={protectedPage('customer:view', <Customers />)} />
        <Route path="customers/import" element={protectedPage('customer:create', <CustomerImportPage />)} />
        <Route path="workorders" element={protectedPage('wo:view', <WorkOrders />)} />
        <Route path="workorders/timeline" element={protectedPage('wo:view', <WorkOrderTimeline />)} />
        <Route path="historical-entry" element={protectedPage('invoice:create', <HistoricalQuickEntry />)} />
        <Route path="reports/workorders" element={protectedAnyPage(['report:view', 'report:workorders'], <WorkOrderReport />)} />
        <Route path="reports/sales" element={protectedAnyPage(['report:view', 'report:sales'], <SalesReport />)} />
        <Route path="reports/purchases" element={protectedAnyPage(['report:view', 'report:purchases'], <PurchaseReport />)} />
        <Route path="reports/inventory" element={protectedAnyPage(['report:view', 'report:inventory'], <InventoryReport />)} />
        <Route path="reports/stock-reorder" element={protectedAnyPage(['report:view', 'report:inventory', 'request:create'], <StockReorderReport />)} />
        <Route path="reports/stock-card" element={protectedAnyPage(['report:view', 'report:stock_card'], <StockCardReport />)} />
        <Route path="reports/stock-movements" element={protectedAnyPage(['report:view', 'report:stock_movements'], <StockMovementReport />)} />
        <Route path="reports/stock-count-sheet" element={protectedPage('stock_opname:view', <StockCountSheetReport />)} />
        <Route path="reports/stock-count-sheet-print" element={protectedAnyPage(['report:view', 'report:stock_opname'], <StockCountSheetPrintReport />)} />
        <Route path="reports/cash-bank" element={protectedAnyPage(['report:view', 'report:financial'], <CashBankReport />)} />
        <Route path="reports/profit-loss" element={protectedAnyPage(['report:view', 'report:financial'], <ProfitLossReport />)} />
        <Route path="reports" element={protectedAnyPage(['report:view', 'report:workorders', 'report:sales', 'report:purchases', 'report:inventory', 'report:stock_card', 'report:stock_movements', 'report:stock_opname', 'report:financial', 'report:performance', 'report:audit'], <ReportsIndex />)} />
        <Route path="performance-bonus" element={protectedAnyPage(['report:view', 'report:performance'], <PerformanceBonus />)} />
        <Route path="items" element={protectedPage('item:view', <ItemsAndServices />)} />
        <Route path="suppliers" element={protectedPage('supplier:view', <Suppliers />)} />
        <Route path="receipts" element={protectedAnyPage(['receipt:view', 'receipt:create'], <GoodsReceiptWorkspace />)}>
          <Route index element={protectedPage('receipt:view', null)} />
          <Route path="new" element={protectedPage('receipt:create', <GoodsReceiptEntry />)} />
          <Route path="view/:id" element={protectedPage('receipt:view', null)} />
        </Route>
        <Route path="receipt-supplier-mapping" element={protectedPage('receipt:supplier', <GoodsReceiptPage key="supplier-mapping" mode="supplier-mapping" />)} />
        <Route path="purchase-invoices" element={protectedPage('purchase:view', <PurchaseInvoicesPage />)} />
        <Route path="categories" element={<Navigate to="/items?master=item-categories" replace />} />
        <Route path="ai" element={protectedPage('ai:view', <AIAssistant />)} />
        <Route path="users" element={protectedPage('user:view', <UsersAndRoles />)} />
        <Route path="branches" element={protectedPage('branch:view', <Branches />)} />
        <Route path="settings" element={protectedPage('settings:view', <SettingsPage />)} />
        <Route path="warehouses" element={protectedPage('item:view', <Warehouses />)} />
        <Route path="warehouse-transfers" element={protectedPage('item:view', <WarehouseTransfers />)} />
        <Route path="requests" element={protectedPage('request:view', <OrderBarangWorkspace />)}>
          <Route index element={null} />
          <Route path="new" element={protectedPage('request:create', <OrderBarangEditor mode="new" />)} />
          <Route path="view/:id" element={<OrderBarangEditor mode="view" />} />
        </Route>
        <Route path="requests/:id" element={protectedPage('request:view', <LegacyOrderBarangRedirect />)} />
        <Route path="opening-stock" element={protectedAnyPage(['item:edit', 'stock_adjustment:hpp'], <OpeningStockImport />)} />
        <Route path="item-usages" element={protectedPage('item_usage:view', <ItemUsages />)} />
        <Route path="help" element={<OnlineHelp />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
    </Suspense>
  );
}

export default function App() {
  return (
    <AppProvider>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </AppProvider>
  );
}
