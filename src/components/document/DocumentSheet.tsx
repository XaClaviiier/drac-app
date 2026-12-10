import type { ComponentProps, HTMLAttributes, ReactNode } from 'react';
import AccurateDocumentSideTabs from '../AccurateDocumentSideTabs';

/**
 * Lembar dokumen putih gaya Accurate dengan tab samping di kirinya (desktop)
 * atau di atasnya (mobile). Dipakai editor/detail WO dan Faktur Penjualan.
 * Header identitas dan rail aksi sengaja tetap di halaman: bentuknya beda per modul.
 * className hanya untuk tinggi minimum/penyesuaian; kelas lembar tetap di sini.
 */
type DocumentSheetProps = Omit<HTMLAttributes<HTMLElement>, 'children'> & {
  as?: 'div' | 'section';
  tabs: ComponentProps<typeof AccurateDocumentSideTabs>;
  children: ReactNode;
};

export default function DocumentSheet({ as: Tag = 'div', tabs, className = '', children, ...rest }: DocumentSheetProps) {
  return (
    <Tag {...rest} className={`relative ${className} bg-white lg:ml-10 lg:border lg:border-gray-400 lg:bg-white lg:shadow-[0_2px_7px_rgba(15,23,42,0.18)]`}>
      <AccurateDocumentSideTabs {...tabs} />
      {children}
    </Tag>
  );
}
