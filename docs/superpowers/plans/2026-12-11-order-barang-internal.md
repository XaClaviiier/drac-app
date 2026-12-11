# Order Barang Internal Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the supplier-less "Purchase Order" into an internal **Order Barang** document module (list + tabbed editor with the standard side rail) whose orders are fulfilled through Terima Barang, with status driven by what was actually received.

**Architecture:** Keep the `purchase_requests` tables, routes `/requests*` and `request:*` permissions. Add a receipt→order link (`goods_receipts.request_id`, `goods_receipt_items.request_item_id`) and one PHP function that recomputes an order's received quantities and status from its receipts; call it on every receipt create/update/delete. Frontend gets a workspace modelled on `GoodsReceiptWorkspace` (Outlet + `DocumentTabBar`), an editor that reuses the reorder data/lines used by Stok Kurang, and a Terima Barang prefill via router state.

**Tech Stack:** PHP 8 / PDO (MySQL prod, SQLite fixtures), React 18 + TypeScript + Vite, `node --test` (source-contract tests + PHP fixtures via `execFileSync('php', …)`).

**Spec:** `docs/superpowers/specs/2026-12-11-order-barang-internal.md`

## Global Constraints

- Display name **Order Barang**; never "Purchase Order" or "Permintaan Barang" in user-visible text of the files touched.
- New numbers `OB-<BRANCHCODE>-YYYYMM-0001`; existing `PR-`/`PO-` numbers untouched.
- Statuses (DB value → label): `draft` Draf, `submitted` Diajukan, `partial` Diterima Sebagian, `received` Diterima, `cancelled` Dibatalkan; legacy `ordered` stays readable with label "Diajukan" and is treated as open.
- No supplier, no prices on Order Barang; no path that creates status `ordered`.
- Creating/editing an order requires one branch selected (`currentBranchId !== 'ALL'`).
- Schema changes only additive (`ensureTableColumn` / versioned bootstrap); no data deleted.
- UI: project tokens/CSS files, no raw hex in className, no `transition: all`. Copy in Bahasa Indonesia.
- Files are CRLF; patch scripts normalise `\r\n`.

## Review Focus

1. A receipt saved as `Draft` or later set to `Batal`/deleted must not count toward the order — order status must fall back (e.g. Diterima → Diterima Sebagian / Diajukan).
2. Receiving more than ordered (10 ordered, 12 received) → status Diterima, remaining shows 0, never negative.
3. A receipt in branch A must not attach to an order of branch B, and a `requestItemId` from another order must be rejected (server 422, nothing saved).
4. Cancelling an order that already has a counted receipt must be refused (409) — goods already arrived.
5. Opening Terima Barang from an order while a receipt draft exists: the order prefill replaces the draft only after the user confirms, so a half-typed receipt is not silently lost.

---

## File Structure

| File | Responsibility |
|---|---|
| `api/purchase-request.php` | statuses/transitions, `OB-` numbering, `syncPurchaseRequestReceipts`, `openPurchaseRequestQuantities` (remaining), receipt-link validation helper |
| `api/endpoints/purchase-requests.php` | drop `ordered`/`received` manual transitions; GET one returns linked receipts |
| `api/endpoints/goods-receipts.php` | accept `requestId` / `items[].requestItemId`, validate, call sync on POST/PUT/DELETE |
| `src/lib/purchaseRequestText.ts` | status labels/transitions for the UI |
| `src/hooks/useReorderData.ts` (new) | balances + usage + open-quantities fetch shared by Stok Kurang and the order editor |
| `src/lib/reorderReport.ts` | `includeAll` option |
| `src/pages/OrderBarangWorkspace.tsx` (new) | routes outlet, tabs (list / new / opened docs) |
| `src/pages/OrderBarangList.tsx` (new, replaces `PurchaseRequests.tsx`) | list + "+ Baru" |
| `src/pages/OrderBarangEditor.tsx` (new, replaces `PurchaseRequestDetail.tsx`) | new/view/edit form + `AccurateFormActionRail` |
| `src/pages/OrderBarang.css` (new) | editor/list styles |
| `src/pages/GoodsReceiptWorkspace.tsx`, `src/pages/GoodsReceiptEntry.tsx` | prefill from order, send `requestId`/`requestItemId` |
| `src/pages/StockReorderReport.tsx` | use hook, footer button "Buat Order Barang", notice link |
| `src/App.tsx`, `src/components/Layout.tsx`, `src/pages/UsersAndRoles.tsx` | routes, menu/tab titles, permission labels |

---

### Task 1: Order statuses, OB- numbering, receipt sync (PHP)

**Files:**
- Modify: `api/purchase-request.php`
- Test: `tests/fixtures/purchase-request-unit.php`, `tests/purchase-request.test.mjs`

**Interfaces:**
- Produces:
  - `purchaseRequestInitialStatus(mixed $raw): string` — accepts only `''`→draft, `draft`, `submitted`; `ordered` now throws `InvalidArgumentException('Status awal Order Barang tidak valid')`.
  - Transitions constant: `draft → submitted|cancelled`, `submitted → cancelled`, `ordered → cancelled`; `partial`/`received`/`cancelled` have none (set only by sync).
  - `nextPurchaseRequestNumber(...)` returns `OB-<CODE>-YYYYMM-0001` (same signature).
  - `ensurePurchaseRequestReceiptLinks(PDO $pdo): void` — adds `goods_receipts.request_id VARCHAR(36) NULL` and `goods_receipt_items.request_item_id VARCHAR(70) NULL` via `ensureTableColumn` (bootstrap key `purchase_request_receipts_v1`).
  - `assertReceiptMatchesRequest(PDO $pdo, string $requestId, string $branchId, array $requestItemIds): void` — throws `DomainException(..., 422)` if order missing, other branch, status not in `submitted|ordered|partial`, or any id not a line of that order.
  - `syncPurchaseRequestReceipts(PDO $pdo, string $requestId): void` — `received_qty` per line = SUM of `goods_receipt_items.qty` joined to receipts with `request_id=?` and status NOT IN (`Draft`,`Batal`); status: all lines received ≥ requested → `received` (+`closed_at`), any > 0 → `partial` (`closed_at` NULL), none → `submitted` (keeps legacy `ordered` if it was `ordered`). Never touches `draft`/`cancelled` orders.
  - `openPurchaseRequestQuantities(...)` — same signature; value = SUM(max(0, requested_qty − received_qty)) for status IN (`submitted`,`ordered`,`partial`).
  - `assertPurchaseRequestCancellable(PDO $pdo, string $requestId): void` — throws `DomainException('Order Barang sudah ada penerimaan barang; tidak bisa dibatalkan', 409)` when any line `received_qty > 0`.

- [ ] **Step 1: Write failing fixture checks** in `tests/fixtures/purchase-request-unit.php` (add `goods_receipts(id,branch_id,status,request_id)` and `goods_receipt_items(id,receipt_id,item_id,qty,request_item_id)` tables to the SQLite setup). Checks:
  - number starts with `OB-PRT-202612-0001`;
  - `purchaseRequestInitialStatus('ordered')` throws;
  - order lines 10 + 5; receipt `Diterima` with 6 of line 1 → status `partial`, line1 `received_qty` 6, open quantity for line1 = 4;
  - add receipt with 4 of line1 and 5 of line2 → `received`, open quantities 0;
  - receipt with 12 (over-receive) on a fresh order of 10 → `received`, open 0 (not negative);
  - mark one receipt `Batal` then sync → back to `partial`; a `Draft` receipt never counts;
  - `assertReceiptMatchesRequest` throws 422 for other branch, for a foreign `request_item_id`, and for a `draft` order;
  - `assertPurchaseRequestCancellable` throws 409 after a counted receipt, passes before.
  Raise the node test's minimum `checks` count accordingly.
- [ ] **Step 2: Run** `node --test tests/purchase-request.test.mjs` — Expected: FAIL (`OB-` / missing functions).
- [ ] **Step 3: Implement** the Interfaces above in `api/purchase-request.php`; call `ensurePurchaseRequestReceiptLinks` from `ensurePurchaseRequestSchema`'s caller path (new versioned bootstrap key, so prod MySQL gets the columns once).
- [ ] **Step 4: Run** `node --test tests/purchase-request.test.mjs` — Expected: PASS.
- [ ] **Step 5: Commit** `git add api/purchase-request.php tests/fixtures/purchase-request-unit.php tests/purchase-request.test.mjs` — "Link receipts to Order Barang and derive its status from them".

### Task 2: Endpoints — order status API and receipt linking

**Files:**
- Modify: `api/endpoints/purchase-requests.php`, `api/endpoints/goods-receipts.php`
- Test: `tests/purchase-request.test.mjs` (contract section), new `tests/goods-receipt-request-link.test.mjs`

**Interfaces:**
- Consumes: Task 1 functions.
- Produces:
  - `POST purchase-requests/:id/status` accepts only `submitted` and `cancelled`; `cancelled` calls `assertPurchaseRequestCancellable`. `ordered`/`received` → 422 "Status tidak dapat diubah manual".
  - `GET purchase-requests/:id` adds `receipts: [{id, receiptNumber, date, status}]` (receipts with `request_id = id`, newest first) and per item `receivedQuantity` (existing) + `remainingQuantity = max(0, requested − received)`.
  - Goods receipts POST/PUT accept header `requestId?: string` and line `requestItemId?: string`; when `requestId` non-empty → `assertReceiptMatchesRequest` before writing; after commit of POST, PUT and DELETE → `syncPurchaseRequestReceipts` for the receipt's `request_id` (old and new value on PUT).
  - Response messages use "Order Barang".
- [ ] **Step 1: Write failing contract tests** (`includes()` style, like `tests/purchase-request.test.mjs`): purchase-requests endpoint contains `assertPurchaseRequestCancellable(` and `'Status tidak dapat diubah manual'` and `'remainingQuantity'` and `'receipts'`; goods-receipts endpoint contains `$input['requestId']`, `'requestItemId'`, `assertReceiptMatchesRequest(`, and `syncPurchaseRequestReceipts(` at least 3 times (POST, PUT, DELETE).
- [ ] **Step 2: Run** `node --test tests/purchase-request.test.mjs tests/goods-receipt-request-link.test.mjs` — Expected: FAIL.
- [ ] **Step 3: Implement.** In goods-receipts INSERT/UPDATE add `request_id` and per-line `request_item_id` columns (NULL when empty). Sync runs inside the same transaction after the receipt rows are written.
- [ ] **Step 4: Run** the same command — Expected: PASS; then `php -l api/endpoints/goods-receipts.php api/endpoints/purchase-requests.php` — Expected: "No syntax errors".
- [ ] **Step 5: Commit** — "Order Barang status follows receipts; receipts can point at an order".

### Task 3: Rename to Order Barang (labels, statuses, menu)

**Files:**
- Modify: `src/lib/purchaseRequestText.ts`, `src/components/Layout.tsx`, `src/pages/UsersAndRoles.tsx`, `src/pages/StockReorderReport.tsx` (copy only), `api/endpoints/purchase-requests.php`, `api/purchase-request.php` (messages)
- Test: rename `tests/purchase-order-naming.test.mjs` → `tests/order-barang-naming.test.mjs`; update `tests/purchase-request-menu.test.mjs`, `tests/inventory-menu-layout.test.mjs`, `tests/purchase-request-text.test.mjs`, `tests/reorder-order-bar.test.mjs`

**Interfaces:**
- Produces: `purchaseRequestStatusLabels` = `{draft:'Draf', submitted:'Diajukan', ordered:'Diajukan', partial:'Diterima Sebagian', received:'Diterima', cancelled:'Dibatalkan'}`; `PurchaseRequestStatus` type gains `'partial'`; `availableTransitions(status)` (single arg) returns `draft→['submitted','cancelled']`, `submitted|ordered→['cancelled']`, else `[]`. Menu label and tab title "Order Barang"; detail title "Detail Order Barang"; permission labels `Lihat/Buat/Edit dan Ajukan/Hapus Draf Order Barang`; `request:order` removed from the UsersAndRoles group list (type kept).
- [ ] **Step 1: Write failing tests:** naming test asserts no `Purchase Order` in the files listed in Global Constraints scope (Layout, UsersAndRoles, StockReorderReport, both PHP files, purchaseRequestText) and asserts `{ label: "Order Barang", path: "/requests"`, `"/requests": "Order Barang"`, `'request:create': 'Buat Order Barang'`; text test asserts the labels/transitions above; reorder bar test expects footer label `Buat Order Barang` and notice `Order Barang {created.number}`.
- [ ] **Step 2: Run** `node --test tests/order-barang-naming.test.mjs tests/purchase-request-text.test.mjs tests/purchase-request-menu.test.mjs tests/inventory-menu-layout.test.mjs tests/reorder-order-bar.test.mjs` — Expected: FAIL.
- [ ] **Step 3: Implement** the renames; Stok Kurang notice link becomes `/requests/view/${id}`.
- [ ] **Step 4: Run** same command — Expected: PASS.
- [ ] **Step 5: Commit** — "Call internal orders Order Barang".

### Task 4: Shared reorder data hook and "all items" option

**Files:**
- Create: `src/hooks/useReorderData.ts`
- Modify: `src/lib/reorderReport.ts`, `src/pages/StockReorderReport.tsx`
- Test: `tests/reorder-report.test.mjs`, `tests/reorder-order-bar.test.mjs`

**Interfaces:**
- Produces:
  - `useReorderData(branchId: string, days: number, refreshKey: number): { rows: BalanceRow[]; avgPerWeek: Record<string,number>; soldQty: Record<string,number>; receivedQty: Record<string,number>; onOrder: Record<string,number>; loading: boolean; error: string }` — the three fetches now in `StockReorderReport.tsx:62-87`, moved verbatim (same URLs, same "pelengkap" failure handling).
  - `ReorderOptions.includeAll?: boolean` — when true, every row with `hasStockRecord` or a minimum is returned (no shortage filter), `suggestedQty` still computed (0 when not short).
- [ ] **Step 1: Write failing tests:** lib test — with `includeAll: true` a row with quantity 8 and minimum 2 is listed with `suggestedQty` 0, and a row with no stock record and no minimum is still excluded; contract — `StockReorderReport.tsx` matches `useReorderData(currentBranchId, days, refresh)` and no longer contains `inventory-reports/balances`; hook file contains `inventory-reports/balances`, `inventory-reports/usage`, `purchase-requests/open-quantities`.
- [ ] **Step 2: Run** `node --test tests/reorder-report.test.mjs tests/reorder-order-bar.test.mjs` — Expected: FAIL.
- [ ] **Step 3: Implement**; Stok Kurang behaviour unchanged.
- [ ] **Step 4: Run** same — Expected: PASS; `npx tsc --noEmit -p .` clean.
- [ ] **Step 5: Commit** — "Share reorder data between Stok Kurang and Order Barang".

### Task 5: Order Barang workspace and list

**Files:**
- Create: `src/pages/OrderBarangWorkspace.tsx`, `src/pages/OrderBarangList.tsx`, `src/pages/OrderBarang.css`
- Modify: `src/App.tsx`, `src/components/Layout.tsx` (workspacePathFor already maps `/requests/*`)
- Delete: `src/pages/PurchaseRequests.tsx` (replaced)
- Test: new `tests/order-barang-module.test.mjs`

**Interfaces:**
- Consumes: Task 3 labels.
- Produces: routes
  ```tsx
  <Route path="requests" element={protectedPage('request:view', <OrderBarangWorkspace />)}>
    <Route index element={null} />
    <Route path="new" element={protectedPage('request:create', <OrderBarangEditor mode="new" />)} />
    <Route path="view/:id" element={<OrderBarangEditor mode="view" />} />
  </Route>
  <Route path="requests/:id" element={<Navigate to="../requests/view/:id" />} />  // legacy links: implement as a tiny component reading useParams
  ```
  Workspace mirrors `GoodsReceiptWorkspace` tabs: `DocumentTabBar label="Tab Order Barang"` with list tab, "Baru" tab while on `/requests/new`, one tab per opened `view/:id` kept in `sessionStorage` key `order-barang-tabs:${userId}`; list stays mounted (`visible` prop). No localStorage draft (YAGNI).
  List (`OrderBarangList`): `InventoryListToolbar name="Order Barang"` with status filter (Semua / Draf / Diajukan / Diterima Sebagian / Diterima / Dibatalkan), search on number/notes/requester, refresh; columns No., Tanggal, Cabang (only under Semua Cabang), Diminta Oleh, Item, Status, Catatan; "+ Baru" `Plus` button (title "Order Barang Baru") shown with `request:create`, alerts "Pilih satu cabang di bagian atas sebelum membuat Order Barang." under ALL, else `navigate('/requests/new')`; row click → `/requests/view/:id`.
- [ ] **Step 1: Write failing contract tests** for: the route block above, `label="Tab Order Barang"`, `title="Order Barang Baru"`, the ALL-branch alert text, `navigate('/requests/view/'`, and that `PurchaseRequests.tsx` no longer exists.
- [ ] **Step 2: Run** `node --test tests/order-barang-module.test.mjs` — Expected: FAIL.
- [ ] **Step 3: Implement** (editor may be a placeholder export until Task 6; keep `tsc` green).
- [ ] **Step 4: Run** test + `npx tsc --noEmit -p .` — Expected: PASS / clean.
- [ ] **Step 5: Commit** — "Order Barang list in a tabbed workspace".

### Task 6: Order Barang editor — new order

**Files:**
- Create: `src/pages/OrderBarangEditor.tsx`
- Modify: `src/pages/OrderBarang.css`
- Test: `tests/order-barang-module.test.mjs`

**Interfaces:**
- Consumes: `useReorderData` (Task 4), `buildReorderLines`, `orderedKeys`, `buildRequestItems`, `orderSummary` (existing `src/lib/reorderRequestDraft.ts`), `SearchableMultiSelect` (category filter standard), `AccurateFormActionRail`.
- Produces: `OrderBarangEditor({ mode }: { mode: 'new' | 'view' })`.
  New mode layout: header fields Cabang (read-only current branch name), Tanggal (today, read-only), Diminta Oleh (select; same requester rule as Stok Kurang), Catatan; toolbar with category picker, search, toggle button "Tampilkan semua barang" (`aria-pressed`, maps to `includeAll`); table = Stok Kurang columns (Kode, Barang, Stok, Min Stok, Target, Terpakai/minggu, Terjual 90 hr, Sudah Dipesan, Jumlah Pesan, Satuan) with typed quantity inputs; summary line `{n} Item ({total})`. Rail: `save={{ title: 'Simpan', onClick: () => save('submitted'), options: [{ label: RAIL_SAVE_DRAFT_LABEL, onSelect: () => save('draft') }] }}`, `print` disabled, no `remove`. `save` posts `api.create('purchase-requests', { branchId, requestedById, notes, items, status })`, then `navigate('/requests/view/' + id, { replace: true })`. Under ALL branch: notice "Pilih satu cabang di bagian atas untuk membuat Order Barang." and inputs disabled.
- [ ] **Step 1: Write failing contract tests:** editor contains `<AccurateFormActionRail`, `save('submitted')`, `RAIL_SAVE_DRAFT_LABEL`, `useReorderData(`, `includeAll`, `Tampilkan semua barang`, `orderedKeys(`, `navigate('/requests/view/'`, and the ALL-branch notice text; editor does not contain `supplier` or `price`.
- [ ] **Step 2: Run** `node --test tests/order-barang-module.test.mjs` — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** test + `npx tsc --noEmit -p .` — Expected: PASS / clean.
- [ ] **Step 5: Commit** — "Create Order Barang from an editor listing short items".

### Task 7: Order Barang editor — view, edit draft, actions

**Files:**
- Modify: `src/pages/OrderBarangEditor.tsx`, `src/pages/OrderBarang.css`
- Delete: `src/pages/PurchaseRequestDetail.tsx`
- Test: `tests/order-barang-module.test.mjs`

**Interfaces:**
- Consumes: Task 2 GET-one shape (`receipts`, `remainingQuantity`), Task 3 `availableTransitions`.
- Produces: view mode loads `api.get('purchase-requests/' + id)`; shows header (number, status badge, branch, requester, date, notes) and lines table Kode, Barang, Diminta, Diterima, Sisa, Satuan, Catatan; draft + `request:edit` → quantities/notes editable. Rail:
  - `save`: draft → "Simpan" updates (`api.update`), option "Ajukan" (`status: submitted` via status endpoint after update); non-draft → disabled.
  - `print`: `window.print()`.
  - `more` options: "Terima Barang" (status `submitted|ordered|partial`, `receipt:create`, branch matches current) → Task 8 navigation; "Batalkan Order" (from `availableTransitions`) with `askAccurateConfirmation({ title: 'Batalkan Order Barang', confirmLabel: 'Batalkan Order', destructive: true })`; "Salin teks" (existing share text).
  - `remove`: only draft + `request:delete` → confirm then `api.remove`, navigate `/requests`.
  - Section "Penerimaan Barang" listing linked receipts as links to `/receipts/view/:id` with number, date, status; empty → "Belum ada penerimaan."
- [ ] **Step 1: Write failing contract tests** for: `Sisa` column header, `remainingQuantity`, `'Terima Barang'` in rail options, `'Batalkan Order Barang'`, `Belum ada penerimaan.`, `/receipts/view/`, and absence of `Tandai Diterima` / `Tandai Dipesan`; `PurchaseRequestDetail.tsx` gone.
- [ ] **Step 2: Run** `node --test tests/order-barang-module.test.mjs` — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** test + `npx tsc --noEmit -p .` — Expected: PASS / clean.
- [ ] **Step 5: Commit** — "View, edit and cancel Order Barang with the standard rail".

### Task 8: Terima Barang from Order Barang

**Files:**
- Modify: `src/pages/GoodsReceiptWorkspace.tsx`, `src/pages/GoodsReceiptEntry.tsx`, `src/pages/OrderBarangEditor.tsx`
- Test: new `tests/goods-receipt-from-order.test.mjs`, plus a pure helper test

**Interfaces:**
- Consumes: Task 2 receipt payload fields, Task 7 "Terima Barang" action.
- Produces:
  - `src/lib/receiptFromOrder.ts`: `receiptLinesFromOrder(order: { items: Array<{ id: string; itemId: string; remainingQuantity: number }> }, items: Item[]): Array<{ itemId: string; qty: number; requestItemId: string }>` — only lines with `remainingQuantity > 0`, qty = remaining, skips item ids not in `items`.
  - Router state on navigate: `navigate('/receipts/new', { state: { fromOrder: { id, requestNumber, lines } } })`.
  - `ReceiptForm` gains `requestId?: string; requestNumber?: string`; receipt line gains `requestItemId?: string`. Workspace: when `location.state?.fromOrder` arrives on `/receipts/new`, if the current draft has items ask `window.confirm('Ganti draf penerimaan dengan barang dari Order Barang <no>?')`; on yes (or empty draft) seed the form (lines built with item code/name/unit from `data.items`, `unitPrice` 0), then clear the router state (`navigate('.', { replace: true, state: null })`).
  - Entry shows a banner "Dari Order Barang {requestNumber}" and the save payload includes `requestId` and per line `requestItemId`.
- [ ] **Step 1: Write failing tests:** helper test (remaining 4 → qty 4; remaining 0 skipped; unknown item skipped); contract — workspace reads `fromOrder`, contains the confirm text prefix `Ganti draf penerimaan dengan barang dari Order Barang`, entry contains `Dari Order Barang` and sends `requestId: form.requestId` and `requestItemId`.
- [ ] **Step 2: Run** `node --test tests/goods-receipt-from-order.test.mjs` — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** test, `npx tsc --noEmit -p .`, and full `npm test` — Expected: all PASS.
- [ ] **Step 5: Live check** (vite demo + fetch mock): create order (2 lines), Terima Barang from it, receipt form prefilled with remaining qty and banner; POST body carries `requestId`/`requestItemId`.
- [ ] **Step 6: Commit** — "Receive goods straight from an Order Barang".
