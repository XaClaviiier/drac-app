/**
 * Aturan visual bersama untuk layar administrasi.
 * Simpan class yang berulang di sini supaya tab, toolbar, pencarian, dan tabel
 * tidak memiliki versi berbeda di setiap modul.
 */
export const ui = {
  modulePage: 'app-module-page',
  modulePanel: 'app-module-panel',
  tableScroll: 'app-table-scroll',
  tableScrollFill: 'app-table-scroll app-table-scroll--fill',
  fillStack: 'app-fill-stack',
  workspaceBar: 'app-workspace-bar',
  workspaceTab: 'app-workspace-tab',
  workspaceTabActive: 'app-workspace-tab app-workspace-tab--active',
  childBar: 'app-child-bar',
  childTab: 'app-child-tab',
  childTabActive: 'app-child-tab app-child-tab--active',
  childListTab: 'app-child-list-tab',
  helpButton: 'app-help-button',
  moduleFilters: 'app-module-filters',
  toolbar: 'app-toolbar',
  toolbarPrimary: 'app-toolbar-primary',
  toolbarButton: 'app-toolbar-button',
  toolbarRight: 'app-toolbar-right',
  listSearch: 'app-list-search',
  dataTable: 'app-data-table',
  dataCount: 'app-data-count',
  columnMenu: 'app-column-menu',
  field: 'app-control',
  search: 'app-search-control',
  tableShell: 'app-table-shell',
  documentAction: 'inline-flex h-9 w-[104px] items-center justify-center gap-1 rounded border border-blue-500 bg-white px-3 text-sm font-semibold text-blue-700 hover:bg-blue-50 disabled:cursor-not-allowed disabled:border-gray-300 disabled:bg-gray-100 disabled:text-gray-400',
  documentRail: 'absolute bottom-4 right-4 top-4 z-50 hidden gap-1.5 lg:flex [&>button:first-child]:mb-1.5 [&>div]:mt-1.5',
} as const;

export function workspaceTabClass(active: boolean) {
  return active ? ui.workspaceTabActive : ui.workspaceTab;
}

export function childTabClass(active: boolean) {
  return active ? ui.childTabActive : ui.childTab;
}
