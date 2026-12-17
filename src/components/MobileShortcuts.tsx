import { Link } from "react-router-dom";
import { Activity, Banknote, FileText, Wrench, type LucideIcon } from "lucide-react";
import { useApp } from "../context/AppContext";
import type { Permission } from "../types";

const shortcuts: Array<{ label: string; path: string; perm: Permission; icon: LucideIcon; tone: string }> = [
  { label: "Timeline WO", path: "/workorders/timeline", perm: "wo:view", icon: Activity, tone: "bg-cyan-100 text-cyan-800" },
  { label: "Order Kerja", path: "/workorders", perm: "wo:view", icon: Wrench, tone: "bg-orange-100 text-orange-800" },
  { label: "Faktur", path: "/invoices", perm: "invoice:view", icon: FileText, tone: "bg-emerald-100 text-emerald-800" },
  { label: "Pembayaran", path: "/customer-payments", perm: "payment:view", icon: Banknote, tone: "bg-sky-100 text-sky-800" },
];

/** Pintasan harian di Dashboard HP; bar bawah hanya Dashboard, Buat, dan Menu. */
export default function MobileShortcuts() {
  const { hasPermission } = useApp();
  const visible = shortcuts.filter(item => hasPermission(item.perm));
  if (visible.length === 0) return null;
  return <nav aria-label="Pintasan" className="grid grid-cols-4 gap-2 lg:hidden">
    {visible.map(item => <Link key={item.path} to={item.path}
      className="flex min-h-[5.25rem] flex-col items-center justify-start gap-1.5 rounded-xl border border-slate-200 bg-white px-1 pt-3 text-center shadow-sm active:scale-[.97]">
      <span className={`grid size-10 place-items-center rounded-lg ${item.tone}`}><item.icon size={20} /></span>
      <span className="text-[11px] font-semibold leading-tight text-slate-800">{item.label}</span>
    </Link>)}
  </nav>;
}
