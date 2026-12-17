import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { transformSync } from 'esbuild';

const root = new URL('../', import.meta.url);
const source = path => readFileSync(new URL(path, root), 'utf8');

const helperSource = source('src/lib/workOrderTimeline.ts');
const transformedHelper = transformSync(helperSource, { loader: 'ts', format: 'esm', target: 'es2022' }).code;
const helper = await import(`data:text/javascript;base64,${Buffer.from(transformedHelper).toString('base64')}`);

function workOrder(overrides = {}) {
  return {
    id: 'WO-1',
    date: '2026-08-27',
    status: 'Register',
    statusLog: [],
    ...overrides,
  };
}

test('tahap timeline mengikuti peristiwa operasional terbaru tanpa mengubah status inti', () => {
  const wo = workOrder({
    status: 'Proses',
    statusLog: [
      { from: 'Register', to: 'Register', at: '2026-08-27T08:00:00+08:00', reason: '[WO_TIMELINE_STAGE:approval]' },
      { from: 'Register', to: 'Proses', at: '2026-08-27T09:00:00+08:00' },
      { from: 'Proses', to: 'Proses', at: '2026-08-27T10:00:00+08:00', reason: '[WO_TIMELINE_STAGE:parts] Menunggu evaporator' },
    ],
  });
  assert.equal(helper.timelineStageFromWorkOrder(wo), 'parts');
  assert.equal(wo.status, 'Proses');

  const resumed = { ...wo, statusLog: [...wo.statusLog, { from: 'Proses', to: 'Proses', at: '2026-08-27T11:00:00+08:00', reason: '[WO_TIMELINE_STAGE:working]' }] };
  assert.equal(helper.timelineStageFromWorkOrder(resumed), 'working');
});

test('transisi inti Proses yang lebih baru mengalahkan tahap tunggu sebelumnya', () => {
  const wo = workOrder({
    status: 'Proses',
    statusLog: [
      { from: 'Register', to: 'Register', at: '2026-08-27T08:00:00+08:00', reason: '[WO_TIMELINE_STAGE:approval]' },
      { from: 'Register', to: 'Proses', at: '2026-08-27T09:00:00+08:00' },
    ],
  });
  assert.equal(helper.timelineStageFromWorkOrder(wo), 'working');
});

test('tahap tunggu dan heartbeat progress hanya dapat dipilih dari Dikerjakan', () => {
  const stages = ['diagnosis', 'working', 'approval', 'parts', 'lost'];
  const nextStages = ['diagnosis', 'approval', 'parts', 'working'];
  const allowed = new Set([
    'diagnosis:working',
    'working:working',
    'working:approval',
    'working:parts',
    'approval:working',
    'parts:working',
  ]);

  for (const current of stages) {
    for (const next of nextStages) {
      assert.equal(
        helper.isTimelineStageTransitionAllowed(current, next),
        allowed.has(`${current}:${next}`),
        `${current} -> ${next}`,
      );
    }
  }
});

test('action bar dan API menegakkan urutan Diagnosa, Dikerjakan, lalu status tunggu', () => {
  const page = source('src/pages/WorkOrderTimeline.tsx');
  const context = source('src/context/AppContext.tsx');
  const endpoint = source('api/endpoints/work-orders.php');
  const actionBlock = stage => {
    const start = page.indexOf(`selectedStage === '${stage}'`);
    assert.notEqual(start, -1, `blok aksi ${stage} tersedia`);
    return page.slice(start, page.indexOf('</>}', start));
  };

  const diagnosis = actionBlock('diagnosis');
  const approval = actionBlock('approval');
  const parts = actionBlock('parts');
  const working = actionBlock('working');
  assert.doesNotMatch(diagnosis, /Tunggu Persetujuan|Tunggu Parts/);
  assert.doesNotMatch(approval, /Tunggu Parts/);
  assert.doesNotMatch(parts, /Tunggu Persetujuan|Selesai/);
  assert.match(working, /Tunggu Persetujuan/);
  assert.match(working, /Tunggu Parts/);
  assert.match(page, /selectedDayEnded = date < witaDate\(clock\) \|\| \(date === witaDate\(clock\) && witaMinute\(clock\) >= 17 \* 60 \+ 30\)/);
  assert.match(page, /selectedDayEnded \? 'Tutup Hari \/ Lost Sales' : 'Lost Sales'/);
  assert.match(context, /const currentTimelineStage = timelineStageFromWorkOrder\(wo\)/);
  assert.match(context, /isTimelineStageTransitionAllowed\(currentTimelineStage, stage\)/);
  assert.ok(context.indexOf('isTimelineStageTransitionAllowed(currentTimelineStage, stage)') < context.indexOf('if (isDemoMode)', context.indexOf('const changeWorkOrderTimelineStage')));
  assert.match(endpoint, /\$isTimelineStageTransitionAllowed\(\$currentTimelineStage, \$stage\)/);
  assert.match(endpoint, /Status tunggu hanya dapat dipilih dari Dikerjakan/);
});

test('kontrak Control Board menyimpan audit tahap dan mempertahankan alur faktur pembayaran', () => {
  const page = source('src/pages/WorkOrderTimeline.tsx');
  const context = source('src/context/AppContext.tsx');
  const endpoint = source('api/endpoints/work-orders.php');

  assert.match(page, /DEFAULT_AXIS_END_MINUTE = 17 \* 60 \+ 30/);
  assert.match(page, /Sekarang \{formatClock\(clock\)\}/);
  assert.match(page, /changeWorkOrderTimelineStage/);
  assert.match(page, /\/invoices\?woId=/);
  assert.match(page, /\/customer-payments\?invoiceId=/);
  assert.match(page, /timelineFinancialSummary/);
  assert.match(page, /financial\.invoiceNumber/);
  assert.match(page, /financial\.isPaid/);
  assert.match(context, /appendTimelineStageLog/);
  assert.match(endpoint, /\$action === 'timeline-stage'/);
  assert.match(endpoint, /\[WO_TIMELINE_STAGE:/);
  assert.match(endpoint, /UPDATE work_orders SET status_log=\?,pending_at=\?,pending_reason=\?/);
  assert.doesNotMatch(endpoint, /UPDATE work_orders SET status='(?:Pengecekan|Pending)'/);
});

test('WO Timeline HP menjaga identitas, indikator, fokus sekarang, dan mode hari penuh', () => {
  const page = source('src/pages/WorkOrderTimeline.tsx');

  assert.match(page, /mobileTimelineRef/);
  assert.match(page, /scrollMobileToNow/);
  assert.match(page, /mobileView.*'focus'.*'full'/);
  // Kartu HP: identitas dan total menempel kiri selebar layar; jalur waktu memakai satu scroller.
  assert.match(page, /const renderMobileFocusBoard =/);
  assert.match(page, /sticky left-0 z-20 flex items-start gap-2[\s\S]*?calc\(100vw - 24px\)/);
  assert.doesNotMatch(page, /sticky right-0/);
  assert.match(page, />Sekarang<\/button>/);
  assert.match(page, />Hari Penuh<\/button>/);
  assert.match(page, /md:hidden.*mobileView === 'full'/);
  assert.match(page, /hidden md:block.*renderFocusBoard\(\)/);
  assert.match(page, /md:hidden.*renderMobileFocusBoard\(\)/);
  assert.match(page, /renderFinancialSummary\(row, true\)/);
  assert.doesNotMatch(page, /Boolean\(row\.invoice\).*stage === 'done'|stage === 'done'.*Boolean\(row\.invoice\)/);
});

test('ringkasan finansial timeline hanya memberi stamp LUNAS dari pembayaran terverifikasi', () => {
  const unpaid = helper.timelineFinancialSummary({ total: 1_250_000 }, {
    invoiceNumber: 'INV-1', total: 1_250_000, payment: 750_000, status: 'Belum Lunas',
  });
  assert.deepEqual(unpaid, {
    amount: 1_250_000,
    amountLabel: 'Total',
    invoiceNumber: 'INV-1',
    isPaid: false,
    outstanding: 500_000,
    hasLinkedInvoice: true,
    detailsRestricted: false,
  });

  const paid = helper.timelineFinancialSummary({ total: 1_250_000 }, {
    invoiceNumber: 'INV-2', total: 1_250_000, payment: 1_250_000, status: 'Lunas',
  });
  assert.equal(paid.isPaid, true);
  assert.equal(paid.outstanding, 0);

  const inconsistent = helper.timelineFinancialSummary({ total: 1_250_000 }, {
    invoiceNumber: 'INV-3', total: 1_250_000, payment: 500_000, status: 'Lunas',
  });
  assert.equal(inconsistent.isPaid, false);
  assert.equal(inconsistent.outstanding, 750_000);

  const estimate = helper.timelineFinancialSummary({ total: 850_000 });
  assert.deepEqual(estimate, {
    amount: 850_000,
    amountLabel: 'Estimasi',
    invoiceNumber: null,
    isPaid: false,
    outstanding: null,
    hasLinkedInvoice: false,
    detailsRestricted: false,
  });

  assert.equal(helper.timelineFinancialSummary({ total: 100_000 }, {
    invoiceNumber: 'INV-4', total: 100_000, payment: 100_000, status: 'Belum Lunas',
  }).isPaid, false);
  assert.equal(helper.timelineFinancialSummary({ total: 0 }, {
    invoiceNumber: 'INV-5', total: 0, payment: 0, status: 'Lunas',
  }).isPaid, false);
  assert.deepEqual(helper.timelineFinancialSummary({ total: 100_000 }, {
    invoiceNumber: 'INV-6', total: 100_000, payment: 125_000, status: 'Lunas',
  }), {
    amount: 100_000,
    amountLabel: 'Total',
    invoiceNumber: 'INV-6',
    isPaid: true,
    outstanding: 0,
    hasLinkedInvoice: true,
    detailsRestricted: false,
  });
});

test('Control Board menempatkan badge status di identitas dan ringkasan finansial di kanan', () => {
  const page = source('src/pages/WorkOrderTimeline.tsx');

  assert.match(page, /timelineFinancialSummary/);
  assert.match(page, /const renderFinancialSummary =/);
  assert.match(page, /financial\.amountLabel/);
  assert.match(page, /formatRupiah\(financial\.amount\)/);
  assert.match(page, /financial\.invoiceNumber/);
  assert.match(page, /financial\.outstanding/);
  assert.match(page, /financial\.isPaid[\s\S]*?LUNAS/);
  assert.match(page, /wo\.plateNumber[\s\S]*?currentConfig\?\.short/);
  assert.match(page, /Total · Invoice/);
  assert.doesNotMatch(page, /const renderIndicators =/);
});

test('Lost Sales tampil merah dengan angka ringkasan dan durasi berwarna abu-abu', () => {
  const page = source('src/pages/WorkOrderTimeline.tsx');

  assert.match(page, /counts\.lost \|\| 0\}<\/b> <span className="text-red-600">Lost Sales<\/span>/);
  assert.match(page, /key === 'lost' \? 'text-red-600' : ''/);
  assert.match(page, /segment\.key === 'lost' \? 'text-gray-500' : 'text-white'/);
  assert.match(page, /const isLostSales = row\.stage === 'lost'/);
  assert.match(page, /isLostSales \? 'Estimasi Lost Sales' : financial\.amountLabel/);
  assert.match(page, /isLostSales \? 'text-gray-400 line-through decoration-gray-400 decoration-1' : 'text-slate-900'/);
  assert.match(page, /isLostSales \? 'Tidak ada tagihan' : 'Belum ditagih'/);
});

test('centering Sekarang di HP memakai lebar jalur waktu yang sama dengan kartu', () => {
  const page = source('src/pages/WorkOrderTimeline.tsx');

  assert.doesNotMatch(page, /MOBILE_IDENTITY_WIDTH|MOBILE_FINANCIAL_WIDTH/);
  assert.match(page, /const absoluteNow = \(currentPosition \/ 100\) \* mobileTimelineWidth/);
  assert.match(page, /const target = absoluteNow - scroller\.clientWidth \/ 2/);
  assert.match(page, /style=\{\{ minWidth: `\$\{mobileTimelineWidth\}px` \}\}/);
  assert.match(page, /w-\[104px\] flex-none[\s\S]*?renderFinancialSummary\(row, true\)/);
});

test('desktop menempatkan Total Invoice di samping identitas dan merapatkan timeline', () => {
  const page = source('src/pages/WorkOrderTimeline.tsx');

  assert.match(page, /const timelineWidth = Math\.max\(620, Math\.round\(axisSpan \* 1\.05\)\)/);
  assert.match(page, /const gridColumns = `\$\{identityWidth\}px \$\{indicatorWidth\}px \$\{timelineWidth\}px`/);
  assert.match(page, /items-end justify-end bg-slate-50 px-2 py-2\.5 text-right">Total · Invoice/);
});

test('kolom Total Invoice rata kanan', () => {
  const page = source('src/pages/WorkOrderTimeline.tsx');

  assert.match(page, /flex min-w-0 flex-col items-end justify-center text-right/);
  assert.match(page, /items-end justify-end bg-slate-50 px-2 py-2\.5 text-right/);
});

test('item pekerjaan membentang di bawah timeline pada desktop dan mobile', () => {
  const page = source('src/pages/WorkOrderTimeline.tsx');

  assert.match(page, /const workDescription = \(wo: WorkOrder\) => wo\.description\?\.trim\(\)/);
  assert.match(page, /style=\{\{ gridColumn: '1 \/ -1', width: 'min\(100%, calc\(100vw - 24px\)\)'/);
  assert.match(page, /items-start justify-start gap-1 overflow-x-auto border-t border-slate-100[\s\S]*?text-left text-gray-500/);
  assert.match(page, /sticky left-0 z-20[\s\S]*?overflow-x-auto/);
  assert.match(page, /whitespace-nowrap text-left text-\[10px\] leading-4/);
  assert.match(page, /<Wrench className="mt-0\.5 h-3 w-3 flex-none text-gray-400" aria-label="Item pekerjaan" \/>/);
  assert.match(page, /wo\.services\.map\(service => service\.name\.trim\(\)\)/);
});

test('papan memakai riwayat harian WO Lost Sales yang memiliki kunjungan baru', () => {
  const page = source('src/pages/WorkOrderTimeline.tsx');

  assert.match(page, /\.filter\(wo => !isTransferredWorkOrder\(wo\) &&/);
  assert.match(source('src/lib/workOrderStatus.ts'), /Boolean\(wo\.continuedToWoId\) && !isLostSalesStatus\(wo\.status\)/);
  assert.match(page, /history: workOrderDay\(wo, date, clock\)/);
  assert.match(page, /\.filter\(\(\{ history \}\) => history\.visible\)/);
});

test('item pekerjaan tidak menjadi kolom timeline baru', () => {
  const page = source('src/pages/WorkOrderTimeline.tsx');

  assert.match(page, /const workItemSummary = \(wo: WorkOrder\) => wo\.services/);
  assert.match(page, /Item pekerjaan: \$\{workItemSummary\(wo\)\}/);
  assert.doesNotMatch(page, /workItemWidth/);
  assert.doesNotMatch(page, /bg-slate-50 px-3 py-2\.5">Pekerjaan/);
});
