"use client";

import React from "react";

export type BadgeStripProps = {
  pojaredActive?: boolean;
  pojaredLabel?: string;
  followersAwardActive?: boolean;
  followersAwardMilestone?: string | null;
  followersAwardColor?: string | null;
  canToggleAward?: boolean;
  togglingAward?: boolean;
  onToggleAwardDisplay?: () => void;
};

function getStarPalette(colorName: string | null | undefined) {
  switch ((colorName || "").toLowerCase()) {
    case "slate_blue":
      return "border-slate-400/50 bg-slate-500/20 text-slate-200";
    case "emerald":
      return "border-emerald-400/50 bg-emerald-500/20 text-emerald-200";
    case "cyan":
      return "border-cyan-400/50 bg-cyan-500/20 text-cyan-200";
    case "royal_blue":
      return "border-blue-400/50 bg-blue-600/25 text-blue-200";
    case "purple":
      return "border-purple-400/50 bg-purple-600/25 text-purple-200";
    case "pink":
      return "border-pink-400/50 bg-pink-500/20 text-pink-200";
    case "orange":
      return "border-orange-400/50 bg-orange-500/20 text-orange-200";
    case "ruby_red":
      return "border-rose-400/50 bg-rose-600/25 text-rose-200";
    case "teal":
      return "border-teal-400/50 bg-teal-500/20 text-teal-200";
    case "indigo":
      return "border-indigo-400/50 bg-indigo-600/25 text-indigo-200";
    case "violet":
      return "border-violet-400/50 bg-violet-600/25 text-violet-200";
    case "deep_rose":
      return "border-rose-300/50 bg-rose-500/20 text-rose-100";
    case "bronze":
      return "border-amber-600/60 bg-amber-700/25 text-amber-200";
    case "silver":
      return "border-zinc-300/60 bg-zinc-400/20 text-zinc-100";
    case "gold":
      return "border-yellow-400/60 bg-yellow-500/20 text-yellow-200";
    case "diamond":
      return "border-cyan-300/70 bg-cyan-400/20 text-cyan-100";
    default:
      return "border-sky-400/50 bg-sky-500/20 text-sky-200";
  }
}

export default function BadgeStrip({
  pojaredActive = false,
  pojaredLabel = "PojaRed",
  followersAwardActive = false,
  followersAwardMilestone = null,
  followersAwardColor = null,
  canToggleAward = false,
  togglingAward = false,
  onToggleAwardDisplay,
}: BadgeStripProps) {
  if (!pojaredActive && !followersAwardActive && !canToggleAward) {
    return null;
  }

  return (
    <div className="inline-flex flex-wrap items-center gap-1.5 align-middle">
      {pojaredActive && (
        <span
          title="PojaRed Verified Badge"
          className="inline-flex shrink-0 items-center gap-1 rounded-full bg-red-600 px-2 py-0.5 text-[11px] font-bold text-white shadow-sm"
        >
          <span className="inline-flex h-3.5 w-3.5 items-center justify-center rounded-full bg-white text-[9px] font-black text-red-600">
            ✓
          </span>
          <span>{pojaredLabel}</span>
        </span>
      )}

      {followersAwardActive && followersAwardMilestone && (
        <span
          title={`Followers Award (${followersAwardMilestone})`}
          className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold ${getStarPalette(
            followersAwardColor
          )}`}
        >
          <span>★</span>
          <span>{followersAwardMilestone}</span>
        </span>
      )}

      {canToggleAward && onToggleAwardDisplay && (
        <button
          type="button"
          disabled={togglingAward}
          onClick={onToggleAwardDisplay}
          className="rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] font-semibold text-slate-300 hover:border-sky-400 hover:text-white disabled:opacity-50"
        >
          {togglingAward
            ? "Updating..."
            : followersAwardActive
            ? "Hide Star"
            : "Show Star"}
        </button>
      )}
    </div>
  );
}