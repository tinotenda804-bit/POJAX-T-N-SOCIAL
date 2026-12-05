"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const MOBILE_ITEMS = [
  { label: "Home", href: "/dashboard" },
  { label: "Reels", href: "/reels" },
  { label: "Friends", href: "/connections" },
  { label: "Messages", href: "/messages" },
  { label: "Profile", href: "/profile" },
];

export default function DashboardMobileNav() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Mobile bottom navigation"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-800 bg-[#050914]/95 px-2 py-2 backdrop-blur-xl lg:hidden"
    >
      <ul className="grid grid-cols-5 gap-1">
        {MOBILE_ITEMS.map((item) => {
          const active = pathname === item.href;
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                className={`flex flex-col items-center justify-center rounded-xl py-1.5 text-[11px] font-bold transition ${
                  active
                    ? "bg-cyan-500/15 text-cyan-300"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                <span>{item.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}