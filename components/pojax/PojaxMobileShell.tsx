"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

type PojaxMobileShellProps = {
  children: React.ReactNode;
  onCreateClick?: () => void;
  createLabel?: string;
};

const MOBILE_NAV_ITEMS = [
  { href: "/dashboard", label: "Home" },
  { href: "/reels", label: "Reels" },
  { href: "/connections", label: "Friends" },
  { href: "/messages", label: "Messages" },
  { href: "/profile", label: "Profile" },
];

const ALL_NAV_LINKS = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/messages", label: "Messages" },
  { href: "/reels", label: "Reels" },
  { href: "/connections", label: "Friends" },
  { href: "/explore", label: "Explore" },
  { href: "/profile", label: "Profile" },
  { href: "/settings", label: "Settings" },
];

export default function PojaxMobileShell({
  children,
  onCreateClick,
  createLabel = "+ Create",
}: PojaxMobileShellProps) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#050914] pb-20 text-white md:pb-8">
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-[#0b1628]/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-3 py-2.5 sm:px-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <Link
              href="/dashboard"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#06b6d4] text-sm font-black text-[#050914]"
            >
              P
            </Link>
            <div className="min-w-0">
              <p className="truncate text-sm font-black tracking-tight text-white">
                POJAX <span className="text-[#06b6d4]">T-N</span>
              </p>
              <p className="hidden truncate text-[11px] text-[#94a3b8] sm:block">
                Connect. Share. Create. Learn. Grow.
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {onCreateClick && (
              <button
                type="button"
                onClick={onCreateClick}
                className="rounded-full bg-[#06b6d4] px-3 py-1.5 text-xs font-black text-[#050914] transition hover:bg-[#67e8f9]"
              >
                {createLabel}
              </button>
            )}

            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-label="Toggle navigation menu"
              className="rounded-full border border-slate-700 bg-[#050914] px-3 py-1.5 text-xs font-bold text-slate-200 transition hover:border-[#06b6d4]"
            >
              {menuOpen ? "Close" : "Menu"}
            </button>
          </div>
        </div>

        {menuOpen && (
          <nav
            aria-label="All POJAX sections"
            className="border-t border-slate-800 bg-[#0b1628] px-3 py-3 sm:px-4"
          >
            <div className="mx-auto flex max-w-5xl flex-wrap gap-2">
              {ALL_NAV_LINKS.map((item) => {
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMenuOpen(false)}
                    className={`rounded-full px-3 py-1.5 text-xs font-bold transition ${
                      active
                        ? "bg-[#06b6d4] text-[#050914]"
                        : "border border-slate-700 bg-[#050914] text-slate-200 hover:border-[#06b6d4]"
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </div>
          </nav>
        )}
      </header>

      <div className="mx-auto max-w-5xl px-3 pt-4 sm:px-4">{children}</div>

      <nav
        aria-label="Mobile bottom navigation"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-800 bg-[#0b1628]/95 backdrop-blur md:hidden"
      >
        <div className="grid grid-cols-5 gap-1 px-2 py-2">
          {MOBILE_NAV_ITEMS.map((tab) => {
            const active = pathname === tab.href;
            return (
              <Link
                key={tab.href}
                href={tab.href}
                className={`flex min-w-0 items-center justify-center rounded-xl px-1.5 py-2 text-[11px] font-bold transition ${
                  active
                    ? "bg-[#06b6d4] text-[#050914]"
                    : "text-slate-300 hover:bg-[#050914]"
                }`}
              >
                <span className="truncate">{tab.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}