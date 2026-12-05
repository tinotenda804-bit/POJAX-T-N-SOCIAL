"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import LiveUserSearchBox from "@/components/pojax/LiveUserSearchBox";

const NAV_ITEMS = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/see-mi", label: "SEE MI" },
  { href: "/explore", label: "Explore" },
  { href: "/connections", label: "Connections" },
  { href: "/reels", label: "Reels" },
  { href: "/groups", label: "Groups" },
  { href: "/messages", label: "Messages" },
  { href: "/notifications", label: "Alerts" },
  { href: "/profile", label: "Profile" },
  { href: "/settings", label: "Settings" },
];

type PojaxNavBarProps = {
  showSearch?: boolean;
};

export default function PojaxNavBar({ showSearch = true }: PojaxNavBarProps) {
  const pathname = usePathname();

  return (
    <header className="space-y-3 rounded-2xl border border-slate-700 bg-[#0b1628] p-4 text-white">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/dashboard" className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#06b6d4] text-xs font-black text-[#050914]">
            P
          </span>
          <div>
            <span className="block text-sm font-black tracking-tight text-white">
              POJAX <span className="text-[#06b6d4]">T-N</span>
            </span>
            <span className="block text-[10px] text-[#94a3b8]">
              Connect. Share. Create. Learn. Grow.
            </span>
          </div>
        </Link>

        <Link
          href="/create"
          className="rounded-full bg-[#06b6d4] px-4 py-1.5 text-xs font-black text-[#050914] transition hover:bg-[#67e8f9]"
        >
          + Create
        </Link>
      </div>

      {showSearch && <LiveUserSearchBox />}

      <nav
        aria-label="POJAX SOCIAL navigation"
        className="flex flex-wrap items-center gap-1.5"
      >
        {NAV_ITEMS.map((item) => {
          const isActive =
            pathname === item.href ||
            (item.href !== "/dashboard" && pathname?.startsWith(`${item.href}/`));

          return (
            <Link
              key={item.href}
              href={item.href}
              className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                isActive
                  ? "bg-[#06b6d4] text-[#050914]"
                  : "border border-slate-700 bg-[#050914] text-slate-200 hover:border-[#06b6d4] hover:text-[#67e8f9]"
              }`}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>
    </header>
  );
}