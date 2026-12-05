"use client";

import React, { useState } from "react";

type NewSeeMiInput = {
  caption: string;
  mediaNote: string;
  visibility: "Everyone" | "Followers" | "Only me";
};

type SeeMiComposerProps = {
  onCreate: (input: NewSeeMiInput) => void;
};

export default function SeeMiComposer({ onCreate }: SeeMiComposerProps) {
  const [caption, setCaption] = useState("");
  const [mediaNote, setMediaNote] = useState("");
  const [visibility, setVisibility] = useState<
    "Everyone" | "Followers" | "Only me"
  >("Everyone");

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleanCaption = caption.trim();
    if (!cleanCaption) return;

    onCreate({
      caption: cleanCaption,
      mediaNote: mediaNote.trim(),
      visibility,
    });
    setCaption("");
    setMediaNote("");
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-3 rounded-2xl border border-slate-700 bg-[#0b1628] p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-black uppercase tracking-wider text-white">
          Post a <span className="text-[#06b6d4]">SEE MI</span> Status
        </h2>
        <span className="text-[11px] text-[#94a3b8]">
          Active for 24 hours
        </span>
      </div>

      <textarea
        value={caption}
        onChange={(e) => setCaption(e.target.value)}
        rows={2}
        maxLength={500}
        placeholder="What are you sharing on SEE MI right now?"
        className="w-full rounded-xl border border-slate-700 bg-[#050914] p-3 text-sm text-white placeholder-[#94a3b8] outline-none focus:border-[#06b6d4]"
      />

      <div className="grid gap-2 sm:grid-cols-2">
        <input
          type="text"
          value={mediaNote}
          onChange={(e) => setMediaNote(e.target.value)}
          placeholder="Optional photo/video note or label..."
          className="rounded-xl border border-slate-700 bg-[#050914] px-3.5 py-2 text-xs text-white placeholder-[#94a3b8] outline-none focus:border-[#06b6d4]"
        />

        <select
          value={visibility}
          onChange={(e) =>
            setVisibility(
              e.target.value as "Everyone" | "Followers" | "Only me"
            )
          }
          className="rounded-xl border border-slate-700 bg-[#050914] px-3.5 py-2 text-xs font-semibold text-white outline-none focus:border-[#06b6d4]"
        >
          <option value="Everyone">Visible to: Everyone</option>
          <option value="Followers">Visible to: Followers</option>
          <option value="Only me">Visible to: Only me</option>
        </select>
      </div>

      <div className="flex justify-end">
        <button
          type="submit"
          className="rounded-xl bg-[#06b6d4] px-5 py-2 text-xs font-black text-[#050914] transition hover:bg-[#67e8f9]"
        >
          Publish SEE MI
        </button>
      </div>
    </form>
  );
}