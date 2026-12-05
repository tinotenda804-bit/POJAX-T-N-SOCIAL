"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const MOBILE_TABS = [
  { id: "home", label: "Home", href: "/dashboard" },
  { id: "feeds", label: "FEEDS", href: "/social" },
  { id: "reels", label: "Reels", href: "/reels" },
  { id: "groups", label: "Groups", href: "/groups" },
  { id: "friends", label: "Friends", href: "/connections" },
];

export default function DashboardMobileNav() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Mobile bottom navigation"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-800 bg-[#050914]/95 px-2 py-1.5 backdrop-blur-xl lg:hidden"
    >
      <ul className="mx-auto flex max-w-lg items-center justify-around">
        {MOBILE_TABS.map((tab) => {
          const isActive = pathname === tab.href;

          return (
            <li key={tab.id} className="flex-1">
              <Link
                href={tab.href}
                className={`flex flex-col items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-semibold transition ${
                  isActive
                    ? "text-cyan-300"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    isActive ? "bg-cyan-400" : "bg-transparent"
                  }`}
                />
                <span>{tab.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}