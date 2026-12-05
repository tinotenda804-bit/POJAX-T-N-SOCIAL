"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Logo from "@/components/Logo";
import MenuDrawer from "./MenuDrawer";
import { createClient } from "@/lib/supabase";
import type { DashboardUserProfile } from "@/lib/dashboard/dashboard-types";

type NotificationRow = {
  id: number;
  message: string;
  is_read: boolean;
  created_at: string;
};

type DashboardHeaderProps = {
  user: DashboardUserProfile;
  unreadNotifications: number;
  signingOut: boolean;
  onSignOut: (mode: "switch_account" | "remove_device") => void;
  onOpenLiveStudio: () => void;
  onOpenServiceInfo: (service: {
    title: string;
    description: string;
  }) => void;
};

export default function DashboardHeader({
  user,
  unreadNotifications,
  signingOut,
  onSignOut,
  onOpenLiveStudio,
  onOpenServiceInfo,
}: DashboardHeaderProps) {
  const router = useRouter();
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [menuDrawerOpen, setMenuDrawerOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationRow[]>([]);
  const [unreadCount, setUnreadCount] = useState(unreadNotifications);

  useEffect(() => {
    setUnreadCount(unreadNotifications);
  }, [unreadNotifications]);

  async function handleOpenNotifications() {
    setNotifOpen((prev) => !prev);
    const supabase = createClient();

    const { data } = await supabase
      .from("member_notifications")
      .select("id, message, is_read, created_at")
      .eq("recipient_id", user.id)
      .order("created_at", { ascending: false })
      .limit(12);

    if (data) {
      setNotifications(data as NotificationRow[]);
    }
  }

  async function handleMarkAllRead() {
    const supabase = createClient();
    await supabase
      .from("member_notifications")
      .update({ is_read: true })
      .eq("recipient_id", user.id)
      .eq("is_read", false);

    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    setUnreadCount(0);
  }

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = searchQuery.trim();
    router.push(
      trimmed ? `/search?q=${encodeURIComponent(trimmed)}` : "/search"
    );
  }

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-slate-800/90 bg-[#050914]/95 backdrop-blur-xl">
        {/* Top Row: ONLY PojaX T-N Logo on Left | Bell, Search, Menu (≡) on Right */}
        <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-3 px-3 sm:px-6">
          <Link
            href="/dashboard"
            aria-label="POJAX T-N Home"
            className="flex shrink-0 items-center gap-2.5"
          >
            <Logo size={32} showText={false} />
            <span className="text-base font-black tracking-wider text-white">
              PojaX <span className="text-cyan-400">T-N</span>
            </span>
          </Link>

          {/* Desktop Search Bar */}
          <form
            onSubmit={handleSearchSubmit}
            className="hidden max-w-md flex-1 items-center md:flex"
          >
            <div className="relative w-full">
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-3.5-3.5" strokeLinecap="round" />
              </svg>
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search people, posts, videos, marketplace..."
                className="h-10 w-full rounded-full border border-slate-700 bg-[#0b1628] pl-10 pr-4 text-sm text-white placeholder-slate-400 focus:border-cyan-500 focus:outline-none"
              />
            </div>
          </form>

          {/* Right: Notification Bell, Search Toggle, Menu (≡) */}
          <div className="relative flex items-center gap-2">
            {/* Notification Bell */}
            <button
              type="button"
              onClick={handleOpenNotifications}
              aria-label="Notifications"
              title="Notifications"
              className="relative flex h-10 w-10 items-center justify-center rounded-full border border-slate-700 bg-[#0b1628] text-slate-200 transition hover:border-cyan-500/50 hover:text-cyan-300"
            >
              <svg
                viewBox="0 0 24 24"
                className="h-5 w-5"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path
                  d="M15 17h5l-1.4-1.4A2 2 0 0 1 18 14.2V11a6 6 0 1 0-12 0v3.2a2 2 0 0 1-.6 1.4L4 17h5m6 0v1a3 3 0 1 1-6 0v-1m6 0H9"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              {unreadCount > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-black text-white">
                  {unreadCount > 9 ? "9+" : unreadCount}
                </span>
              )}
            </button>

            {/* Mobile Search Icon */}
            <button
              type="button"
              onClick={() => setSearchOpen((prev) => !prev)}
              aria-label="Search"
              className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-700 bg-[#0b1628] text-slate-200 transition hover:border-cyan-500/50 hover:text-cyan-300 md:hidden"
            >
              <svg
                viewBox="0 0 24 24"
                className="h-5 w-5"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-3.5-3.5" strokeLinecap="round" />
              </svg>
            </button>

            {/* Menu Button (≡) */}
            <button
              type="button"
              onClick={() => setMenuDrawerOpen(true)}
              aria-label="Open Menu Dashboard"
              title="Menu"
              className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-700 bg-[#0b1628] text-slate-200 transition hover:border-cyan-500/50 hover:text-cyan-300"
            >
              <svg
                viewBox="0 0 24 24"
                className="h-5 w-5"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
              >
                <path d="M4 7h16M4 12h16M4 17h16" strokeLinecap="round" />
              </svg>
            </button>

            {/* Notifications Dropdown Panel */}
            {notifOpen && (
              <div className="absolute right-0 top-12 w-80 rounded-2xl border border-cyan-500/30 bg-[#0b1628] p-3.5 shadow-2xl">
                <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                  <span className="text-xs font-black uppercase tracking-wider text-cyan-300">
                    Notifications
                  </span>
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={handleMarkAllRead}
                      className="text-[11px] font-bold text-slate-300 hover:text-cyan-300"
                    >
                      Mark all read
                    </button>
                  )}
                </div>

                <div className="mt-2 max-h-72 space-y-2 overflow-y-auto">
                  {notifications.length === 0 ? (
                    <p className="py-6 text-center text-xs text-slate-400">
                      No notifications yet.
                    </p>
                  ) : (
                    notifications.map((n) => (
                      <div
                        key={n.id}
                        className={`rounded-xl border px-3 py-2 text-xs ${
                          n.is_read
                            ? "border-slate-800 bg-[#050914]/60 text-slate-400"
                            : "border-cyan-500/30 bg-[#050914] text-white"
                        }`}
                      >
                        <p>{n.message}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Mobile Expandable Search */}
        {searchOpen && (
          <form
            onSubmit={handleSearchSubmit}
            className="border-t border-slate-800 px-3 py-2.5 md:hidden"
          >
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search people, posts, videos..."
              autoFocus
              className="h-10 w-full rounded-full border border-cyan-500/40 bg-[#0b1628] px-4 text-sm text-white placeholder-slate-400 focus:outline-none"
            />
          </form>
        )}

        {/* Top Feature Bar — Always Visible on Desktop & Mobile */}
        <div className="border-t border-slate-800/80 bg-[#0b1628]/85">
          <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-1.5 overflow-x-auto px-3 py-2 sm:px-6">
            <Link
              href="/messages"
              className="flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-700/80 bg-[#050914] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-cyan-400 hover:text-cyan-300"
            >
              Messages
            </Link>

            <Link
              href="/reels"
              className="flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-700/80 bg-[#050914] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-cyan-400 hover:text-cyan-300"
            >
              Reels
            </Link>

            <button
              type="button"
              onClick={() =>
                onOpenServiceInfo({
                  title: "POJAX News & Financial Market",
                  description:
                    "Today's breaking news, local updates, currency rates, and financial market insights.",
                })
              }
              className="flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-700/80 bg-[#050914] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-cyan-400 hover:text-cyan-300"
            >
              News
            </button>

            <Link
              href="/connections"
              className="flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-700/80 bg-[#050914] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-cyan-400 hover:text-cyan-300"
            >
              Friends
            </Link>

            <button
              type="button"
              onClick={() =>
                onOpenServiceInfo({
                  title: "POJAX Marketplace",
                  description:
                    "Buy and sell items safely with verified seller details and product photos.",
                })
              }
              className="flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-700/80 bg-[#050914] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-cyan-400 hover:text-cyan-300"
            >
              Market
            </button>

            <button
              type="button"
              onClick={() =>
                onOpenServiceInfo({
                  title: "POJAX Academy",
                  description:
                    "Read books, stories, and educational lessons—free or paid as set by each author.",
                })
              }
              className="flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-700/80 bg-[#050914] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-cyan-400 hover:text-cyan-300"
            >
              Academy
            </button>

            <button
              type="button"
              onClick={() =>
                onOpenServiceInfo({
                  title: "POJAX Jobs & Employers",
                  description:
                    "Find verified local and international jobs. Employers require National ID verification and the PojaRed Badge to post vacancies.",
                })
              }
              className="flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-700/80 bg-[#050914] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-cyan-400 hover:text-cyan-300"
            >
              Jobs
            </button>

            <button
              type="button"
              onClick={() =>
                onOpenServiceInfo({
                  title: "POJAX Games & Live Football",
                  description:
                    "Check live scores and final results for popular football matches, and play mini-games while waiting for messages.",
                })
              }
              className="flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-700/80 bg-[#050914] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-cyan-400 hover:text-cyan-300"
            >
              Games
            </button>

            <button
              type="button"
              onClick={onOpenLiveStudio}
              className="flex shrink-0 items-center gap-1.5 rounded-xl border border-rose-500/50 bg-rose-600/20 px-3.5 py-1.5 text-xs font-black text-rose-200 hover:bg-rose-600/35"
            >
              <span className="h-2 w-2 rounded-full bg-rose-500" />
              <span>LIVE</span>
            </button>
          </div>
        </div>
      </header>

      <MenuDrawer
        open={menuDrawerOpen}
        onClose={() => setMenuDrawerOpen(false)}
        user={user}
        signingOut={signingOut}
        onSignOut={onSignOut}
      />
    </>
  );
}