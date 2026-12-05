"use client";

import React, { useEffect, useState } from "react";

export type WhoCanMessage =
  | "Everyone"
  | "Followers & Friends"
  | "Friends Only"
  | "No One";

const MSG_PRIVACY_KEY = "pojax_who_can_message_me";

type MessagePrivacyBarProps = {
  value?: WhoCanMessage;
  onChange?: (next: WhoCanMessage) => void;
};

export default function MessagePrivacyBar({
  value,
  onChange,
}: MessagePrivacyBarProps) {
  const [selected, setSelected] = useState<WhoCanMessage>(value ?? "Everyone");
  const [savedToast, setSavedToast] = useState("");

  useEffect(() => {
    if (value) {
      setSelected(value);
      return;
    }
    try {
      const raw = localStorage.getItem(MSG_PRIVACY_KEY) as WhoCanMessage | null;
      if (
        raw === "Everyone" ||
        raw === "Followers & Friends" ||
        raw === "Friends Only" ||
        raw === "No One"
      ) {
        setSelected(raw);
      }
    } catch {
      // Ignore storage read errors
    }
  }, [value]);

  function handleSelect(next: WhoCanMessage) {
    setSelected(next);
    try {
      localStorage.setItem(MSG_PRIVACY_KEY, next);
    } catch {
      // Ignore storage write errors
    }
    onChange?.(next);
    setSavedToast(`Who can message you: ${next}`);
    window.setTimeout(() => setSavedToast(""), 2500);
  }

  return (
    <section
      aria-label="Message privacy settings"
      className="space-y-2.5 rounded-2xl border border-slate-700 bg-[#0b1628] p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-xs font-black uppercase tracking-wider text-white">
            Who Can Message You
          </h2>
          <p className="text-[11px] text-[#94a3b8]">
            Free messaging · Control who can start a conversation with you
          </p>
        </div>
        {savedToast && (
          <span className="rounded-full border border-cyan-500/30 bg-[#050914] px-3 py-1 text-[11px] font-bold text-[#67e8f9]">
            {savedToast}
          </span>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {(
          [
            "Everyone",
            "Followers & Friends",
            "Friends Only",
            "No One",
          ] as const
        ).map((option) => (
          <button
            key={option}
            type="button"
            onClick={() => handleSelect(option)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
              selected === option
                ? "bg-[#06b6d4] text-[#050914]"
                : "border border-slate-700 bg-[#050914] text-slate-200 hover:border-[#06b6d4] hover:text-[#67e8f9]"
            }`}
          >
            {option}
          </button>
        ))}
      </div>
    </section>
  );
}