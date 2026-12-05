"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { NavItem } from "@/lib/dashboard/dashboard-types";

const MAIN_NAV: NavItem[] = [
  { id: "home", label: "Home", href: "/dashboard", section: "main" },
  { id: "feeds", label: "FEEDS", href: "/social", section: "main" },
  { id: "seemi", label: "SEE MI", href: "/dashboard#see-mi", section: "main" },
  { id: "friends", label: "Friends", href: "/connections", section: "main" },
  { id: "groups", label: "Groups", href: "/groups", section: "main" },
  { id: "messages", label: "Messages", href: "/connections", section: "main" },
  { id: "reels", label: "Reels", href: "/reels", section: "main" },
  {
    id: "notifications",
    label: "Notifications",
    href: "/social#notifications",
    section: "main",
  },
  { id: "saved", label: "Saved posts", href: "/social#saved", section: "main" },
];

const SERVICE_NAV: NavItem[] = [
  {
    id: "live",
    label: "POJAX LIVE",
    href: "",
    section: "services",
    planned: true,
  },
  { id: "news", label: "News", href: "", section: "services", planned: true },
  {
    id: "market",
    label: "Market",
    href: "",
    section: "services",
    planned: true,
  },
  {
    id: "academy",
    label: "Academy",
    href: "",
    section: "services",
    planned: true,
  },
  { id: "jobs", label: "Jobs", href: "", section: "services", planned: true },
  { id: "games", label: "Games", href: "", section: "services", planned: true },
];

function NavIcon({ id }: { id: string }) {
  switch (id) {
    case "home":
      return (
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.9">
          <path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1v-9.5Z" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "feeds":
      return (
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.9">
          <rect x="3" y="4" width="18" height="16" rx="3" />
          <path d="M7 8h10M7 12h10M7 16h6" strokeLinecap="round" />
        </svg>
      );
    case "seemi":
      return (
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.9">
          <circle cx="12" cy="12" r="9" />
          <circle cx="12" cy="12" r="4" />
        </svg>
      );
    case "friends":
      return (
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.9">
          <circle cx="9" cy="8" r="3.5" />
          <path d="M2.5 19a6.5 6.5 0 0 1 13 0" strokeLinecap="round" />
          <circle cx="17.5" cy="9" r="2.5" />
          <path d="M16.5 19a5 5 0 0 1 5-4" strokeLinecap="round" />
        </svg>
      );
    case "groups":
      return (
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.9">
          <circle cx="12" cy="7" r="3" />
          <circle cx="5.5" cy="9.5" r="2.5" />
          <circle cx="18.5" cy="9.5" r="2.5" />
          <path d="M6.5 19a5.5 5.5 0 0 1 11 0M2 19a4 4 0 0 1 4-3.5M22 19a4 4 0 0 0-4-3.5" strokeLinecap="round" />
        </svg>
      );
    case "messages":
      return (
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.9">
          <path d="M21 11.5a8.5 8.5 0 0 1-12.3 7.6L3 21l1.9-5.7A8.5 8.5 0 1 1 21 11.5Z" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "reels":
      return (
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.9">
          <rect x="3" y="4" width="18" height="16" rx="3" />
          <path d="m10 9 5 3-5 3V9Z" fill="currentColor" stroke="none" />
        </svg>
      );
    case "notifications":
      return (
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.9">
          <path d="M15 17h5l-1.4-1.4A2 2 0 0 1 18 14.2V11a6 6 0 1 0-12 0v3.2a2 2 0 0 1-.6 1.4L4 17h5m6 0v1a3 3 0 1 1-6 0v-1m6 0H9" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "saved":
      return (
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.9">
          <path d="M6 4h12a1 1 0 0 1 1 1v15l-7-4-7 4V5a1 1 0 0 1 1-1Z" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.9">
          <circle cx="12" cy="12" r="8" />
          <path d="M12 8v4l2.5 2.5" strokeLinecap="round" />
        </svg>
      );
  }
}

export default function DashboardSidebar() {
  const pathname = usePathname();

  return (
    <aside
      aria-label="Primary dashboard navigation"
      className="hidden w-60 shrink-0 lg:block"
    >
      <div className="sticky top-20 space-y-5">
        {/* Main Social Navigation */}
        <nav className="rounded-2xl border border-slate-800 bg-[#0b1628] p-2.5">
          <p className="px-3 pb-2 pt-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Navigation
          </p>
          <ul className="space-y-1">
            {MAIN_NAV.map((item) => {
              const isActive =
                item.href === "/dashboard"
                  ? pathname === "/dashboard"
                  : pathname === item.href;

              return (
                <li key={item.id}>
                  <Link
                    href={item.href}
                    className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition ${
                      isActive
                        ? "border border-cyan-500/30 bg-cyan-500/15 text-cyan-300"
                        : "text-slate-300 hover:bg-slate-800/70 hover:text-white"
                    }`}
                  >
                    <span className={isActive ? "text-cyan-400" : "text-slate-400"}>
                      <NavIcon id={item.id} />
                    </span>
                    <span className="truncate">{item.label}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        {/* Other POJAX Services */}
        <nav className="rounded-2xl border border-slate-800 bg-[#0b1628] p-2.5">
          <p className="px-3 pb-2 pt-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Discover POJAX
          </p>
          <ul className="space-y-1">
            {SERVICE_NAV.map((item) => (
              <li key={item.id}>
                <div
                  title={`${item.label} — Coming soon`}
                  className="flex cursor-not-allowed items-center justify-between rounded-xl px-3 py-2 text-sm text-slate-400 opacity-75"
                >
                  <span className="flex items-center gap-3 truncate">
                    <span className="text-slate-500">
                      <NavIcon id={item.id} />
                    </span>
                    <span className="truncate font-medium">{item.label}</span>
                  </span>
                  <span className="rounded-full border border-slate-700 bg-[#050914] px-2 py-0.5 text-[10px] font-semibold text-slate-400">
                    Soon
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </aside>
  );
}