"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LEFT_NAV_ITEMS = [
  { label: "Home", href: "/dashboard" },
  { label: "FEEDS", href: "/social" },
  { label: "SEE MI", href: "/dashboard#see-mi" },
  { label: "Groups", href: "/groups" },
  { label: "Notifications", href: "/notifications" },
  { label: "Saved posts", href: "/social#saved" },
];

export default function DashboardSidebar() {
  const pathname = usePathname();

  return (
    <aside
      aria-label="Primary dashboard navigation"
      className="sticky top-[116px] hidden w-60 shrink-0 space-y-4 lg:block"
    >
      <nav className="rounded-2xl border border-slate-800 bg-[#0b1628] p-3">
        <p className="px-3 pb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
          Navigation
        </p>
        <ul className="space-y-1">
          {LEFT_NAV_ITEMS.map((item) => {
            const active = pathname === item.href;
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  className={`flex items-center rounded-xl px-3 py-2.5 text-sm font-semibold transition ${
                    active
                      ? "bg-cyan-500/15 text-cyan-300"
                      : "text-slate-200 hover:bg-slate-800/70 hover:text-white"
                  }`}
                >
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </aside>
  );
}