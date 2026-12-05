"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";

type HubRouteCard = {
  href: string;
  title: string;
  description: string;
  area: "Feed & Video" | "People & Groups" | "Account & Tools";
};

const HUB_ROUTES: HubRouteCard[] = [
  {
    href: "/social",
    title: "Social Feed",
    description: "Main POJAX social stream and community posts.",
    area: "Feed & Video",
  },
  {
    href: "/reels",
    title: "Reels",
    description: "Short-form video feed and creator profiles.",
    area: "Feed & Video",
  },
  {
    href: "/explore",
    title: "Explore",
    description: "Search and filter discovery sections.",
    area: "Feed & Video",
  },
  {
    href: "/create",
    title: "Draft Studio",
    description: "Draft Reel and Post captions before publishing.",
    area: "Feed & Video",
  },
  {
    href: "/groups",
    title: "Groups",
    description: "Browse and join community groups.",
    area: "People & Groups",
  },
  {
    href: "/connections",
    title: "Connections",
    description: "Manage your network connections.",
    area: "People & Groups",
  },
  {
    href: "/following",
    title: "Following List",
    description: "Keep track of followed creators and jump to profiles.",
    area: "People & Groups",
  },
  {
    href: "/messages",
    title: "Messages",
    description: "Direct conversations with members.",
    area: "People & Groups",
  },
  {
    href: "/saved",
    title: "Saved Items",
    description: "Saved video notes and quick bookmarks.",
    area: "Account & Tools",
  },
  {
    href: "/notifications",
    title: "Activity Log",
    description: "Review and manage session notifications.",
    area: "Account & Tools",
  },
  {
    href: "/profile",
    title: "Profile",
    description: "View your member profile details.",
    area: "Account & Tools",
  },
  {
    href: "/settings",
    title: "Settings",
    description: "Adjust POJAX SOCIAL display and feed preferences.",
    area: "Account & Tools",
  },
];

const AREAS = ["All", "Feed & Video", "People & Groups", "Account & Tools"] as const;

export default function PojaxHubPage() {
  const [selectedArea, setSelectedArea] = useState<(typeof AREAS)[number]>("All");
  const [search, setSearch] = useState("");

  const filteredRoutes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return HUB_ROUTES.filter((route) => {
      const matchesArea = selectedArea === "All" || route.area === selectedArea;
      const matchesSearch =
        !q ||
        route.title.toLowerCase().includes(q) ||
        route.description.toLowerCase().includes(q) ||
        route.href.toLowerCase().includes(q);
      return matchesArea && matchesSearch;
    });
  }, [selectedArea, search]);

  return (
    <main className="min-h-screen bg-[#050914] px-4 py-8 text-white">
      <div className="mx-auto max-w-3xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-[#0b1628] p-5">
          <div>
            <h1 className="text-2xl font-black tracking-tight text-white">
              POJAX <span className="text-[#06b6d4]">SOCIAL HUB</span>
            </h1>
            <p className="text-xs text-slate-400">
              One-click directory for your POJAX SOCIAL pages and tools.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/bookmarks"
              className="rounded-full bg-[#06b6d4] px-4 py-1.5 text-xs font-black text-[#050914] transition hover:bg-[#67e8f9]"
            >
              Bookmarks
            </Link>
            <Link
              href="/activity-notes"
              className="rounded-full border border-slate-700 bg-[#050914] px-4 py-1.5 text-xs font-bold text-slate-200 hover:border-[#06b6d4]"
            >
              Notes
            </Link>
          </div>
        </header>

        <section className="space-y-3 rounded-2xl border border-slate-800 bg-[#0b1628] p-4">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter pages by name or route (e.g. /reels, groups, settings)..."
            className="w-full rounded-xl border border-slate-700 bg-[#050914] px-4 py-2.5 text-sm text-white placeholder-slate-400 outline-none focus:border-[#06b6d4]"
          />

          <div className="flex flex-wrap gap-2">
            {AREAS.map((area) => (
              <button
                key={area}
                type="button"
                onClick={() => setSelectedArea(area)}
                className={`rounded-full px-3.5 py-1 text-xs font-bold transition ${
                  selectedArea === area
                    ? "bg-[#06b6d4] text-[#050914]"
                    : "bg-[#050914] text-slate-300 hover:text-[#67e8f9]"
                }`}
              >
                {area}
              </button>
            ))}
          </div>
        </section>

        <section className="grid gap-3 sm:grid-cols-2">
          {filteredRoutes.map((route) => (
            <Link
              key={route.href}
              href={route.href}
              className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-[#0b1628] p-4 transition hover:border-[#06b6d4]"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-full bg-[#06b6d4]/15 px-2.5 py-0.5 text-[11px] font-bold text-[#06b6d4]">
                    {route.area}
                  </span>
                  <span className="font-mono text-[11px] text-slate-400">
                    {route.href}
                  </span>
                </div>
                <h2 className="mt-2 text-base font-bold text-white">
                  {route.title}
                </h2>
                <p className="mt-1 text-xs text-slate-400">
                  {route.description}
                </p>
              </div>
              <p className="mt-3 text-xs font-bold text-[#06b6d4]">
                Open page -&gt;
              </p>
            </Link>
          ))}
        </section>
      </div>
    </main>
  );
}