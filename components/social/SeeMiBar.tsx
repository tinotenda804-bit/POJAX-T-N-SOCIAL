"use client";

import React, { useEffect, useState } from "react";

export type SeeMiStatus = {
  id: string;
  creatorName: string;
  handle: string;
  caption: string;
  viewed: boolean;
};

const SEE_MI_KEY = "pojax_see_mi_statuses";

const INITIAL_SEE_MI: SeeMiStatus[] = [
  {
    id: "seemi-1",
    creatorName: "POJAX T-N",
    handle: "@pojax",
    caption: "Welcome to POJAX SOCIAL — Connect. Share. Create. Learn. Grow.",
    viewed: false,
  },
  {
    id: "seemi-2",
    creatorName: "Creators Desk",
    handle: "@creators",
    caption: "Share original videos, photos, and weekly challenge ideas.",
    viewed: false,
  },
  {
    id: "seemi-3",
    creatorName: "Community Hub",
    handle: "@community",
    caption: "Check out FEEDS for latest posts or jump into Reels.",
    viewed: true,
  },
];

export default function SeeMiBar() {
  const [statuses, setStatuses] = useState<SeeMiStatus[]>([]);
  const [activeStatus, setActiveStatus] = useState<SeeMiStatus | null>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(SEE_MI_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as SeeMiStatus[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          setStatuses(parsed);
          return;
        }
      }
    } catch {
      // Fall back to starter items
    }
    setStatuses(INITIAL_SEE_MI);
  }, []);

  function persist(next: SeeMiStatus[]) {
    setStatuses(next);
    try {
      localStorage.setItem(SEE_MI_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
  }

  function handleOpenStatus(item: SeeMiStatus) {
    const updated = statuses.map((s) =>
      s.id === item.id ? { ...s, viewed: true } : s
    );
    persist(updated);
    setActiveStatus({ ...item, viewed: true });
  }

  return (
    <section
      aria-label="SEE MI statuses"
      className="rounded-2xl border border-slate-700 bg-[#0b1628] p-4"
    >
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-xs font-black uppercase tracking-wider text-white">
          SEE <span className="text-[#06b6d4]">MI</span>
        </h2>
        <span className="text-[11px] text-[#94a3b8]">
          Blue = unseen · Cream-white = viewed
        </span>
      </div>

      <div className="flex gap-4 overflow-x-auto pb-1">
        {statuses.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => handleOpenStatus(item)}
            className="group flex shrink-0 flex-col items-center gap-1.5 text-center"
          >
            <span
              className={`flex h-16 w-16 items-center justify-center rounded-full p-[3px] transition ${
                item.viewed
                  ? "bg-[#fef3c7]"
                  : "bg-[#06b6d4] group-hover:bg-[#67e8f9]"
              }`}
            >
              <span className="flex h-full w-full items-center justify-center rounded-full border-2 border-[#0b1628] bg-[#050914] text-sm font-black text-white">
                {item.creatorName.charAt(0).toUpperCase()}
              </span>
            </span>
            <span className="max-w-[74px] truncate text-[11px] font-semibold text-[#94a3b8] group-hover:text-white">
              {item.creatorName}
            </span>
          </button>
        ))}
      </div>

      {activeStatus && (
        <div className="mt-4 rounded-xl border border-cyan-500/30 bg-[#050914] p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-sm font-bold text-white">
                {activeStatus.creatorName}{" "}
                <span className="text-xs font-normal text-[#06b6d4]">
                  {activeStatus.handle}
                </span>
              </p>
              <p className="mt-1.5 text-sm text-slate-200">
                {activeStatus.caption}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveStatus(null)}
              className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs font-bold text-slate-300 hover:border-[#06b6d4] hover:text-white"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </section>
  );
}