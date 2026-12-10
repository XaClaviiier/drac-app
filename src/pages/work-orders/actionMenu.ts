import { useEffect, type FocusEvent, type KeyboardEvent, type MouseEvent, type SyntheticEvent } from 'react';

/**
 * Menu aksi baris WO memakai <details data-wo-action-menu>. Handler di sini
 * menjaga hanya satu menu terbuka dan menutupnya saat Esc, blur, atau setelah memilih.
 */
const OPEN_MENUS = 'details[data-wo-action-menu][open]';

export const handleActionMenuToggle = (event: SyntheticEvent<HTMLDetailsElement>) => {
  const currentMenu = event.currentTarget;
  if (!currentMenu.open) return;
  document.querySelectorAll<HTMLDetailsElement>(OPEN_MENUS).forEach(menu => {
    if (menu !== currentMenu) menu.open = false;
  });
};

export const handleActionMenuBlur = (event: FocusEvent<HTMLDetailsElement>) => {
  const nextTarget = event.relatedTarget as Node | null;
  if (!nextTarget || !event.currentTarget.contains(nextTarget)) {
    event.currentTarget.open = false;
  }
};

export const handleActionMenuKeyDown = (event: KeyboardEvent<HTMLDetailsElement>) => {
  if (event.key !== 'Escape') return;
  event.currentTarget.open = false;
  event.currentTarget.querySelector<HTMLElement>('summary')?.focus();
};

export const closeActionMenuAfterChoice = (event: MouseEvent<HTMLDivElement>) => {
  if (!(event.target as HTMLElement).closest('button')) return;
  const menu = event.currentTarget.closest('details') as HTMLDetailsElement | null;
  if (menu) menu.open = false;
};

/** Klik di luar menu aksi menutup semua menu yang terbuka. */
export function useCloseActionMenusOnOutsideClick() {
  useEffect(() => {
    const closeMenusFromOutsideClick = (event: PointerEvent) => {
      const target = event.target as Node | null;
      document.querySelectorAll<HTMLDetailsElement>(OPEN_MENUS).forEach(menu => {
        if (!target || !menu.contains(target)) menu.open = false;
      });
    };
    document.addEventListener('pointerdown', closeMenusFromOutsideClick);
    return () => document.removeEventListener('pointerdown', closeMenusFromOutsideClick);
  }, []);
}
