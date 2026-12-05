"use client";

import React, { useState } from "react";
import { createClient } from "@/lib/supabase";

export type MessagePrivacyMode =
  | "everyone"
  | "followers_or_following"
  | "nobody";

type MessagePrivacyBarProps = {
  userId: string | null;
  value: MessagePrivacyMode;
  onChange: (nextValue: MessagePrivacyMode) => void;
};

const PRIVACY_OPTIONS: Array<{
  id: MessagePrivacyMode;
  label: string;
  description: string;
}> = [
  {
    id: "everyone",
    label: "Everyone",
    description: "Any signed-in POJAX member can start a chat with you.",
  },
  {
    id: "followers_or_following",
    label: "Followers & Following",
    description: "Only people you follow or who follow you can message you.",
  },
  {
    id: "nobody",
    label: "No One",
    description: "Block new incoming direct messages and chat requests.",
  },
];

export default function MessagePrivacyBar({
  userId,
  value,
  onChange,
}: MessagePrivacyBarProps) {
  const [supabase] = useState(() => createClient());
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleSelect(nextMode: MessagePrivacyMode) {
    if (saving || nextMode === value) return;
    setErrorMessage(null);
    setStatusMessage(null);

    const previousMode = value;
    onChange(nextMode);

    if (!userId) {
      setStatusMessage("Updated locally (sign in to sync with your profile).");
      return;
    }

    setSaving(true);
    try {
      const { error } = await supabase
        .from("profiles")
        .update({ message_privacy: nextMode })
        .eq("user_id", userId);

      if (error) {
        onChange(previousMode);
        setErrorMessage(error.message || "Could not save message privacy.");
        return;
      }

      setStatusMessage("Message privacy saved.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="space-y-3 rounded-2xl border border-slate-800 bg-[#0b1628] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-black text-white">
            Message <span className="text-[#06b6d4]">Privacy</span>
          </h2>
          <p className="text-[11px] text-[#94a3b8]">
            Choose who can send you direct messages in POJAX Messenger.
          </p>
        </div>
        {saving && (
          <span className="text-[11px] font-bold text-[#67e8f9]">
            Saving...
          </span>
        )}
      </div>

      <div
        role="radiogroup"
        aria-label="Who can message you"
        className="grid gap-2.5 sm:grid-cols-3"
      >
        {PRIVACY_OPTIONS.map((option) => {
          const isSelected = value === option.id;
          return (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={isSelected}
              disabled={saving}
              onClick={() => void handleSelect(option.id)}
              className={`flex flex-col items-start justify-between rounded-xl border p-3 text-left transition ${
                isSelected
                  ? "border-[#06b6d4] bg-[#06b6d4]/15 text-white"
                  : "border-slate-800 bg-[#050914] text-slate-300 hover:border-slate-700"
              }`}
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span className="text-xs font-black text-white">
                  {option.label}
                </span>
                <span
                  className={`h-2.5 w-2.5 rounded-full ${
                    isSelected ? "bg-[#06b6d4]" : "bg-slate-700"
                  }`}
                />
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-[#94a3b8]">
                {option.description}
              </p>
            </button>
          );
        })}
      </div>

      {statusMessage && (
        <p className="text-xs font-semibold text-emerald-300">
          {statusMessage}
        </p>
      )}
      {errorMessage && (
        <p className="text-xs font-semibold text-rose-300">{errorMessage}</p>
      )}
    </section>
  );
}