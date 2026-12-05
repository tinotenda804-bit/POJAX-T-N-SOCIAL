"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Logo from "@/components/Logo";
import type { DashboardUserProfile } from "@/lib/dashboard/dashboard-types";

type DashboardHeaderProps = {
  user: DashboardUserProfile;
  unreadNotifications: number;
  signingOut: boolean;
  onSignOut: () => void;
  onOpenLiveStudio: () => void;
  onOpenServiceInfo: (service: {
    title: string;
    description: string;
    href?: string;
    actionLabel?: string;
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
  const [menuOpen, setMenuOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node)
      ) {
        setMenuOpen(false);
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = searchQuery.trim();
    router.push(trimmed ? `/search?q=${encodeURIComponent(trimmed)}` : "/search");
  }

  const initial = user.displayName.charAt(0).toUpperCase() || "P";

  return (
    <header className="sticky top-0 z-40 border-b border-slate-800/90 bg-[#050914]/95 backdrop-blur-xl">
      {/* Row 1: Exact PDF Top Bar — Profile Avatar + PojaX T-N | Bell, Search, Menu (≡) */}
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-3 px-3 sm:px-6">
        {/* Left: Member Profile Photo + PojaX T-N */}
        <div className="flex items-center gap-2.5">
          <Link
            href="/profile"
            title="View my profile"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 border-cyan-500/60 bg-[#0b1628] text-sm font-black text-cyan-300 transition hover:border-cyan-300"
          >
            {user.avatarUrl ? (
              <img
                src={user.avatarUrl}
                alt={user.displayName}
                className="h-full w-full rounded-full object-cover"
              />
            ) : (
              initial
            )}
          </Link>

          <Link href="/dashboard" className="flex items-center gap-2">
            <Logo size={24} showText={false} />
            <span className="text-sm font-black tracking-wider text-white sm:text-base">
              PojaX <span className="text-cyan-400">T-N</span>
            </span>
          </Link>
        </div>

        {/* Desktop Inline Search Bar */}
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

        {/* Right: Notification Bell, Search Toggle, Account Settings Menu (≡) */}
        <div className="flex items-center gap-2">
          {/* Notification Bell */}
          <Link
            href="/social#notifications"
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
            {unreadNotifications > 0 && (
              <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-cyan-500 px-1 text-[10px] font-black text-[#050914]">
                {unreadNotifications > 9 ? "9+" : unreadNotifications}
              </span>
            )}
          </Link>

          {/* Search Icon Button */}
          <button
            type="button"
            onClick={() => setSearchOpen((prev) => !prev)}
            aria-label="Search"
            title="Search"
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

          {/* Account Settings Menu (≡) */}
          <div className="relative" ref={dropdownRef}>
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-expanded={menuOpen}
              aria-label="Account Settings Menu"
              title="Menu & Settings"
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

            {menuOpen && (
              <div
                role="menu"
                className="absolute right-0 mt-2 w-60 rounded-2xl border border-cyan-500/30 bg-[#0b1628] p-2 shadow-2xl"
              >
                <div className="border-b border-slate-800 px-3 py-2">
                  <p className="truncate text-sm font-bold text-white">
                    {user.displayName}
                  </p>
                  <p className="truncate text-xs text-slate-400">{user.email}</p>
                </div>

                <div className="py-1">
                  <Link
                    href="/profile"
                    onClick={() => setMenuOpen(false)}
                    className="block rounded-xl px-3 py-2 text-sm text-slate-200 hover:bg-slate-800 hover:text-cyan-300"
                  >
                    View my profile
                  </Link>
                  <Link
                    href="/social"
                    onClick={() => setMenuOpen(false)}
                    className="block rounded-xl px-3 py-2 text-sm text-slate-200 hover:bg-slate-800 hover:text-cyan-300"
                  >
                    My activity
                  </Link>
                  <Link
                    href="/settings"
                    onClick={() => setMenuOpen(false)}
                    className="block rounded-xl px-3 py-2 text-sm text-slate-200 hover:bg-slate-800 hover:text-cyan-300"
                  >
                    Settings
                  </Link>
                  <Link
                    href="/privacy"
                    onClick={() => setMenuOpen(false)}
                    className="block rounded-xl px-3 py-2 text-sm text-slate-200 hover:bg-slate-800 hover:text-cyan-300"
                  >
                    Privacy and security
                  </Link>
                </div>

                <div className="border-t border-slate-800 pt-1">
                  <button
                    type="button"
                    disabled={signingOut}
                    onClick={() => {
                      setMenuOpen(false);
                      onSignOut();
                    }}
                    className="w-full rounded-xl px-3 py-2 text-left text-sm font-semibold text-rose-300 hover:bg-rose-950/40"
                  >
                    {signingOut ? "Signing out..." : "Sign out"}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Expandable Mobile Search Input */}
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

      {/* Row 2: Exact PDF Feature Icon Strip (Messages, Reels, News, Friends, Market, Academy, Jobs, Games, LIVE) */}
      <div className="border-t border-slate-800/80 bg-[#0b1628]/85">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-1.5 overflow-x-auto px-3 py-2 sm:px-6">
          {/* 1. Messages */}
          <Link
            href="/connections"
            title="Messages & Group Chats"
            className="flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-700/80 bg-[#050914] px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-cyan-400 hover:text-cyan-300"
          >
            <span>Messages</span>
          </Link>

          {/* 2. Reels */}
          <Link
            href="/reels"
            title="Reels — Friends & Public Figures Videos"
            className="flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-700/80 bg-[#050914] px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-cyan-400 hover:text-cyan-300"
          >
            <span>Reels</span>
          </Link>

          {/* 3. News */}
          <button
            type="button"
            onClick={() =>
              onOpenServiceInfo({
                title: "POJAX News & Financial Market",
                description:
                  "Daily world news, local updates, currency rates, and market & financial news curated for POJAX members.",
              })
            }
            className="flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-700/80 bg-[#050914] px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-cyan-400 hover:text-cyan-300"
          >
            <span>News</span>
          </button>

          {/* 4. Friends (Followers, Following & Mutuals) */}
          <Link
            href="/connections"
            title="Friends — Followers, Following & Mutual Follow-Backs"
            className="flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-700/80 bg-[#050914] px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-cyan-400 hover:text-cyan-300"
          >
            <span>Friends</span>
          </Link>

          {/* 5. Marketplace */}
          <button
            type="button"
            onClick={() =>
              onOpenServiceInfo({
                title: "POJAX Marketplace",
                description:
                  "Buy and sell products safely within your community. Sellers post items with photos, pricing, and full specifications.",
              })
            }
            className="flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-700/80 bg-[#050914] px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-cyan-400 hover:text-cyan-300"
          >
            <span>Market</span>
          </button>

          {/* 6. Pojax Academy */}
          <button
            type="button"
            onClick={() =>
              onOpenServiceInfo({
                title: "POJAX Academy",
                description:
                  "Access books, stories, courses, and educational materials—available free or paid as set by each creator and educator.",
              })
            }
            className="flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-700/80 bg-[#050914] px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-cyan-400 hover:text-cyan-300"
          >
            <span>Academy</span>
          </button>

          {/* 7. Jobs / Employer */}
          <button
            type="button"
            onClick={() =>
              onOpenServiceInfo({
                title: "POJAX Jobs & Employers",
                description:
                  "Browse verified career opportunities. To protect job seekers from scams, posting job listings requires National ID verification and the PojaRed Badge.",
              })
            }
            className="flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-700/80 bg-[#050914] px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-cyan-400 hover:text-cyan-300"
          >
            <span>Jobs</span>
          </button>

          {/* 8. Games (Live Football Scores + Mini-Game while waiting for messages) */}
          <button
            type="button"
            onClick={() =>
              onOpenServiceInfo({
                title: "POJAX Games & Live Football Center",
                description:
                  "Follow live scores and final results for popular football matches, and play quick mini-games right inside POJAX while waiting for messages.",
              })
            }
            className="flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-700/80 bg-[#050914] px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-cyan-400 hover:text-cyan-300"
          >
            <span>Games</span>
          </button>

          {/* 9. POJAX LIVE (3-Mode Studio Button) */}
          <button
            type="button"
            onClick={onOpenLiveStudio}
            className="flex shrink-0 items-center gap-1.5 rounded-xl border border-rose-500/50 bg-rose-600/20 px-3 py-1.5 text-xs font-black text-rose-200 transition hover:bg-rose-600/35"
          >
            <span className="h-2 w-2 rounded-full bg-rose-500" />
            <span>LIVE</span>
          </button>
        </div>
      </div>
    </header>
  );
}