"use client";

import React, { useState } from "react";

type CompactPostComposerProps = {
  onPublish: (content: string, channel: "For You" | "Following") => void;
};

export default function CompactPostComposer({
  onPublish,
}: CompactPostComposerProps) {
  const [content, setContent] = useState("");
  const [channel, setChannel] = useState<"For You" | "Following">("For You");

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const clean = content.trim();
    if (!clean) return;
    onPublish(clean, channel);
    setContent("");
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-3 rounded-2xl border border-slate-700 bg-[#0b1628] p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold uppercase tracking-wider text-[#94a3b8]">
          Quick Post
        </span>
        <div className="flex gap-1.5">
          {(["For You", "Following"] as const).map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => setChannel(option)}
              className={`rounded-full px-3 py-1 text-[11px] font-bold transition ${
                channel === option
                  ? "bg-[#06b6d4] text-[#050914]"
                  : "bg-[#050914] text-[#94a3b8] hover:text-[#67e8f9]"
              }`}
            >
              {option}
            </button>
          ))}
        </div>
      </div>

      <textarea
        value={content}
        onChange={(e) => setContent(e.target.value)}
        rows={3}
        placeholder="Share an update, idea, or question on POJAX SOCIAL..."
        className="w-full rounded-xl border border-slate-700 bg-[#050914] p-3 text-sm text-white placeholder-[#94a3b8] outline-none focus:border-[#06b6d4]"
      />

      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] text-[#94a3b8]">
          {content.trim().length} characters
        </span>
        <button
          type="submit"
          className="rounded-xl bg-[#06b6d4] px-5 py-2 text-xs font-black text-[#050914] transition hover:bg-[#67e8f9]"
        >
          Post
        </button>
      </div>
    </form>
  );
}