"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase";
import { MessagePrivacyMode } from "@/components/settings/MessagePrivacyBar";

type BlockedPerson = {
  userId: string;
  name: string;
  handle: string;
};

type PersonalChatAppearance = {
  bgColor: string;
  fontSize: "sm" | "md" | "lg";
  textColor: string;
};

const STORAGE_BUCKET = "message-media";
const DISAPPEAR_24H_MS = 24 * 60 * 60 * 1000;

const DEFAULT_APPEARANCE: PersonalChatAppearance = {
  bgColor: "#050914",
  fontSize: "md",
  textColor: "#ffffff",
};

const BG_COLOR_OPTIONS = [
  { label: "Midnight", value: "#050914" },
  { label: "Slate Navy", value: "#0b1628" },
  { label: "Deep Teal", value: "#06202a" },
  { label: "Charcoal", value: "#14171f" },
  { label: "Plum Dark", value: "#1c1026" },
  { label: "Forest Dark", value: "#081f18" },
];

const TEXT_COLOR_OPTIONS = [
  { label: "Pure White", value: "#ffffff" },
  { label: "Ice Cyan", value: "#67e8f9" },
  { label: "Soft Mint", value: "#a7f3d0" },
  { label: "Warm Gold", value: "#fde68a" },
  { label: "Soft Rose", value: "#fecdd3" },
  { label: "Cool Silver", value: "#cbd5e1" },
];

function parsePrivacyMode(raw: unknown): MessagePrivacyMode {
  if (
    raw === "everyone" ||
    raw === "followers_or_following" ||
    raw === "nobody"
  ) {
    return raw;
  }
  return "everyone";
}

function getAppearanceKey(userId: string | null) {
  return `pojax-personal-chat-appearance-${userId || "guest"}`;
}

function getActiveStatusKey(userId: string | null) {
  return `pojax-active-status-${userId || "guest"}`;
}

function getBlockedKey(userId: string | null) {
  return `pojax-blocked-users-${userId || "guest"}`;
}

function getDisappear24hKey(userId: string | null) {
  return `pojax-disappearing-24h-${userId || "guest"}`;
}

function getPinKey(userId: string | null) {
  return `pojax-messages-pin-${userId || "guest"}`;
}

function getPinUnlockedKey(userId: string | null) {
  return `pojax-messages-pin-unlocked-${userId || "guest"}`;
}

function getReadReceiptsKey(userId: string | null) {
  return `pojax-read-receipts-${userId || "guest"}`;
}

function loadAppearance(userId: string | null): PersonalChatAppearance {
  if (typeof window === "undefined") return DEFAULT_APPEARANCE;
  try {
    const raw = window.localStorage.getItem(getAppearanceKey(userId));
    if (!raw) return DEFAULT_APPEARANCE;
    const parsed = JSON.parse(raw) as Partial<PersonalChatAppearance>;
    return {
      bgColor:
        typeof parsed.bgColor === "string" && parsed.bgColor.trim()
          ? parsed.bgColor.trim()
          : DEFAULT_APPEARANCE.bgColor,
      fontSize:
        parsed.fontSize === "sm" ||
        parsed.fontSize === "md" ||
        parsed.fontSize === "lg"
          ? parsed.fontSize
          : DEFAULT_APPEARANCE.fontSize,
      textColor:
        typeof parsed.textColor === "string" && parsed.textColor.trim()
          ? parsed.textColor.trim()
          : DEFAULT_APPEARANCE.textColor,
    };
  } catch {
    return DEFAULT_APPEARANCE;
  }
}

function saveAppearance(
  userId: string | null,
  appearance: PersonalChatAppearance
) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      getAppearanceKey(userId),
      JSON.stringify(appearance)
    );
  } catch {
    // Ignore storage errors
  }
}

export default function SettingsPage() {
  const [supabase] = useState(() => createClient());
  const [userId, setUserId] = useState<string | null>(null);
  const [messagePrivacy, setMessagePrivacy] =
    useState<MessagePrivacyMode>("everyone");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Text & Background (personal solid colors only)
  const [appearance, setAppearance] =
    useState<PersonalChatAppearance>(DEFAULT_APPEARANCE);

  // Active status (off = cannot see who is online + others cannot see you online)
  const [activeStatusEnabled, setActiveStatusEnabled] = useState(true);

  // Blocked users
  const [blockedPeople, setBlockedPeople] = useState<BlockedPerson[]>([]);

  // 24-hour disappearing messages (permanently deletes DB rows + storage files)
  const [disappearing24h, setDisappearing24h] = useState(false);
  const [purging24h, setPurging24h] = useState(false);

  // 6-digit messages PIN lock (set + confirm)
  const [savedPin, setSavedPin] = useState<string | null>(null);
  const [pinDraft, setPinDraft] = useState("");
  const [pinConfirm, setPinConfirm] = useState("");
  const [pinFeedback, setPinFeedback] = useState<string | null>(null);

  // Read receipts toggle
  const [readReceiptsEnabled, setReadReceiptsEnabled] = useState(true);

  useEffect(() => {
    let active = true;

    async function loadSettings() {
      setLoading(true);
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();

        if (!active) return;
        const authedId = user?.id ?? null;
        setUserId(authedId);

        setAppearance(loadAppearance(authedId));

        const statusRaw = window.localStorage.getItem(
          getActiveStatusKey(authedId)
        );
        setActiveStatusEnabled(statusRaw === null ? true : statusRaw === "true");

        setDisappearing24h(
          window.localStorage.getItem(getDisappear24hKey(authedId)) === "true"
        );

        const pinRaw = window.localStorage.getItem(getPinKey(authedId));
        setSavedPin(pinRaw && /^\d{6}$/.test(pinRaw) ? pinRaw : null);

        const receiptsRaw = window.localStorage.getItem(
          getReadReceiptsKey(authedId)
        );
        setReadReceiptsEnabled(
          receiptsRaw === null ? true : receiptsRaw === "true"
        );

        const blockedRaw = window.localStorage.getItem(getBlockedKey(authedId));
        const blockedIds: string[] = blockedRaw
          ? (JSON.parse(blockedRaw) as string[])
          : [];

        if (blockedIds.length > 0) {
          const { data: profiles } = await supabase
            .from("member_public_profiles")
            .select("*")
            .limit(100);

          if (active && Array.isArray(profiles)) {
            const mapped: BlockedPerson[] = blockedIds.map((id) => {
              const found = profiles.find((p) => {
                const r = p as Record<string, unknown>;
                return String(r.user_id || r.id || "") === id;
              }) as Record<string, unknown> | undefined;

              if (!found) {
                return { userId: id, name: "User", handle: "@user" };
              }
              const isPriv = Boolean(found.is_private);
              const handleClean = String(found.username || "")
                .trim()
                .replace(/^@+/, "");
              const realName = String(
                found.full_name ||
                  found.display_name ||
                  found.name ||
                  handleClean ||
                  "User"
              ).trim();

              return {
                userId: id,
                name: isPriv ? "Private Account" : realName,
                handle: isPriv
                  ? "@private"
                  : handleClean
                  ? `@${handleClean}`
                  : "@user",
              };
            });
            setBlockedPeople(mapped);
          }
        }

        if (!authedId) {
          setLoading(false);
          return;
        }

        const { data: profile } = await supabase
          .from("member_public_profiles")
          .select("message_privacy")
          .eq("user_id", authedId)
          .maybeSingle();

        if (!active) return;
        if (profile && "message_privacy" in profile) {
          setMessagePrivacy(
            parsePrivacyMode((profile as Record<string, unknown>).message_privacy)
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void loadSettings();
    return () => {
      active = false;
    };
  }, [supabase]);

  async function handleChangePrivacy(nextMode: MessagePrivacyMode) {
    setMessagePrivacy(nextMode);
    setStatusMessage(null);

    if (!userId) {
      setStatusMessage("Sign in to save your message privacy setting.");
      return;
    }

    setSaving(true);
    try {
      const { error } = await supabase
        .from("member_public_profiles")
        .update({ message_privacy: nextMode })
        .eq("user_id", userId);

      if (error) {
        setStatusMessage("Could not save setting right now.");
      } else {
        setStatusMessage("Message privacy saved.");
      }
    } finally {
      setSaving(false);
    }
  }

  function updateAppearance(patch: Partial<PersonalChatAppearance>) {
    setAppearance((prev) => {
      const next = { ...prev, ...patch };
      saveAppearance(userId, next);
      return next;
    });
  }

  function handleToggleActiveStatus() {
    const next = !activeStatusEnabled;
    setActiveStatusEnabled(next);
    window.localStorage.setItem(getActiveStatusKey(userId), String(next));
    setStatusMessage(
      next
        ? "Active status turned on."
        : "Active status turned off: you will not see who is online and others will not see you online."
    );
  }

  function handleUnblockUser(targetUserId: string) {
    const remaining = blockedPeople.filter((p) => p.userId !== targetUserId);
    setBlockedPeople(remaining);
    window.localStorage.setItem(
      getBlockedKey(userId),
      JSON.stringify(remaining.map((p) => p.userId))
    );
    setStatusMessage("Person unblocked.");
  }

  async function purgeMessagesOlderThan24h() {
    if (!userId) return;
    setPurging24h(true);
    try {
      const cutoffIso = new Date(Date.now() - DISAPPEAR_24H_MS).toISOString();
      const { data: oldRows } = await supabase
        .from("messages")
        .select("id, storage_path")
        .or(`sender_id.eq.${userId},recipient_id.eq.${userId}`)
        .lt("created_at", cutoffIso);

      if (Array.isArray(oldRows) && oldRows.length > 0) {
        const paths = oldRows
          .map((r) => String((r as Record<string, unknown>).storage_path || ""))
          .filter(Boolean);
        if (paths.length > 0) {
          await supabase.storage.from(STORAGE_BUCKET).remove(paths);
        }

        const ids = oldRows
          .map((r) => String((r as Record<string, unknown>).id || ""))
          .filter(Boolean);
        if (ids.length > 0) {
          await supabase.from("messages").delete().in("id", ids);
        }
        setStatusMessage(
          `Permanently deleted ${ids.length} message(s) older than 24 hours and removed their files.`
        );
      }
    } finally {
      setPurging24h(false);
    }
  }

  async function handleToggleDisappearing24h() {
    const next = !disappearing24h;
    setDisappearing24h(next);
    window.localStorage.setItem(getDisappear24hKey(userId), String(next));
    if (next) {
      await purgeMessagesOlderThan24h();
      setStatusMessage(
        "24-hour disappearing messages turned on: messages older than 24 hours and their files are permanently deleted."
      );
    } else {
      setStatusMessage("24-hour disappearing messages turned off.");
    }
  }

  function handleSaveSixDigitPin(e: React.FormEvent) {
    e.preventDefault();
    const cleanPin = pinDraft.trim();
    const cleanConfirm = pinConfirm.trim();

    if (!/^\d{6}$/.test(cleanPin)) {
      setPinFeedback("PIN must be exactly 6 digits.");
      return;
    }
    if (cleanPin !== cleanConfirm) {
      setPinFeedback("PIN and confirmation do not match.");
      return;
    }

    window.localStorage.setItem(getPinKey(userId), cleanPin);
    window.sessionStorage.setItem(getPinUnlockedKey(userId), "true");
    setSavedPin(cleanPin);
    setPinDraft("");
    setPinConfirm("");
    setPinFeedback("6-digit messages PIN set and confirmed.");
  }

  function handleRemoveSixDigitPin() {
    window.localStorage.removeItem(getPinKey(userId));
    window.sessionStorage.removeItem(getPinUnlockedKey(userId));
    setSavedPin(null);
    setPinDraft("");
    setPinConfirm("");
    setPinFeedback("6-digit messages PIN removed.");
  }

  function handleToggleReadReceipts() {
    const next = !readReceiptsEnabled;
    setReadReceiptsEnabled(next);
    window.localStorage.setItem(getReadReceiptsKey(userId), String(next));
    setStatusMessage(
      next ? "Read receipts enabled." : "Read receipts hidden."
    );
  }

  const previewFontClass =
    appearance.fontSize === "sm"
      ? "text-xs"
      : appearance.fontSize === "lg"
      ? "text-base"
      : "text-sm";

  return (
    <main className="min-h-screen bg-[#050914] text-white">
      <div className="mx-auto max-w-2xl space-y-4 px-4 py-4 pb-24">
        <div className="flex items-center justify-between">
          <Link
            href="/messages"
            className="flex h-9 items-center gap-1.5 rounded-full border border-slate-700 bg-[#0b1628] px-3.5 text-xs font-black text-white transition hover:border-[#06b6d4] hover:text-[#67e8f9]"
          >
            <span>&lt;</span>
            <span>Messages</span>
          </Link>
        </div>

        {/* MESSAGE PRIVACY */}
        <section className="space-y-3 rounded-2xl border border-slate-800 bg-[#0b1628] p-4">
          <div>
            <h1 className="text-base font-black text-white">
              Message Privacy
            </h1>
            <p className="mt-0.5 text-xs text-[#94a3b8]">
              Choose who can send you direct messages in POJAX Messenger.
            </p>
          </div>

          {loading ? (
            <p className="py-4 text-xs text-[#94a3b8]">
              Loading privacy settings...
            </p>
          ) : (
            <div className="space-y-2.5">
              <div
                onClick={() => !saving && void handleChangePrivacy("everyone")}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if ((e.key === "Enter" || e.key === " ") && !saving) {
                    e.preventDefault();
                    void handleChangePrivacy("everyone");
                  }
                }}
                className={`cursor-pointer rounded-2xl border p-3.5 transition ${
                  messagePrivacy === "everyone"
                    ? "border-[#06b6d4] bg-[#06b6d4]/10"
                    : "border-slate-800 bg-[#050914] hover:border-slate-700"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-white">
                    Everyone
                  </span>
                  <span
                    className={`h-3 w-3 rounded-full ${
                      messagePrivacy === "everyone"
                        ? "bg-[#06b6d4]"
                        : "bg-slate-600"
                    }`}
                  />
                </div>
                <p className="mt-1 text-xs text-[#94a3b8]">
                  Any signed-in user on POJAX can start a chat with you.
                </p>
              </div>

              <div
                onClick={() =>
                  !saving && void handleChangePrivacy("followers_or_following")
                }
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if ((e.key === "Enter" || e.key === " ") && !saving) {
                    e.preventDefault();
                    void handleChangePrivacy("followers_or_following");
                  }
                }}
                className={`cursor-pointer rounded-2xl border p-3.5 transition ${
                  messagePrivacy === "followers_or_following"
                    ? "border-[#06b6d4] bg-[#06b6d4]/10"
                    : "border-slate-800 bg-[#050914] hover:border-slate-700"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-white">
                    Followers &amp; Following
                  </span>
                  <span
                    className={`h-3 w-3 rounded-full ${
                      messagePrivacy === "followers_or_following"
                        ? "bg-[#06b6d4]"
                        : "bg-slate-600"
                    }`}
                  />
                </div>
                <p className="mt-1 text-xs text-[#94a3b8]">
                  Only people you follow or who follow you can message you.
                </p>
              </div>

              <div
                onClick={() => !saving && void handleChangePrivacy("nobody")}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if ((e.key === "Enter" || e.key === " ") && !saving) {
                    e.preventDefault();
                    void handleChangePrivacy("nobody");
                  }
                }}
                className={`cursor-pointer rounded-2xl border p-3.5 transition ${
                  messagePrivacy === "nobody"
                    ? "border-[#06b6d4] bg-[#06b6d4]/10"
                    : "border-slate-800 bg-[#050914] hover:border-slate-700"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-white">No One</span>
                  <span
                    className={`h-3 w-3 rounded-full ${
                      messagePrivacy === "nobody"
                        ? "bg-[#06b6d4]"
                        : "bg-slate-600"
                    }`}
                  />
                </div>
                <p className="mt-1 text-xs text-[#94a3b8]">
                  Block new incoming direct messages and chat requests.
                </p>
              </div>
            </div>
          )}
        </section>

        {/* TEXT AND BACKGROUND (PERSONAL SOLID COLORS ONLY) */}
        <section className="space-y-3 rounded-2xl border border-slate-800 bg-[#0b1628] p-4 text-xs">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-black text-white">
                Text and Background
              </h2>
              <p className="mt-0.5 text-[11px] text-[#94a3b8]">
                Personal page only. Solid colors only—no pictures.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setAppearance(DEFAULT_APPEARANCE);
                saveAppearance(userId, DEFAULT_APPEARANCE);
              }}
              className="rounded-lg border border-slate-700 bg-[#050914] px-2.5 py-1 text-[11px] font-bold text-slate-300 hover:text-white"
            >
              Reset
            </button>
          </div>

          <div
            style={{ backgroundColor: appearance.bgColor }}
            className="rounded-xl border border-slate-700/80 p-3"
          >
            <p
              style={{ color: appearance.textColor }}
              className={`font-semibold ${previewFontClass}`}
            >
              Preview message text with your chosen font size and solid color.
            </p>
          </div>

          <div className="space-y-1.5">
            <p className="font-bold text-slate-200">Background Color</p>
            <div className="flex flex-wrap gap-2">
              {BG_COLOR_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => updateAppearance({ bgColor: opt.value })}
                  className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] font-bold ${
                    appearance.bgColor === opt.value
                      ? "border-[#06b6d4] bg-slate-900 text-[#67e8f9]"
                      : "border-slate-700 bg-[#050914] text-slate-300"
                  }`}
                >
                  <span
                    style={{ backgroundColor: opt.value }}
                    className="h-3.5 w-3.5 rounded-full border border-white/30"
                  />
                  <span>{opt.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <p className="font-bold text-slate-200">Message Font Size</p>
            <div className="flex gap-2">
              {(
                [
                  ["sm", "Small"],
                  ["md", "Medium"],
                  ["lg", "Large"],
                ] as Array<[PersonalChatAppearance["fontSize"], string]>
              ).map(([sizeKey, label]) => (
                <button
                  key={sizeKey}
                  type="button"
                  onClick={() => updateAppearance({ fontSize: sizeKey })}
                  className={`rounded-xl border px-3 py-1.5 text-[11px] font-bold ${
                    appearance.fontSize === sizeKey
                      ? "border-[#06b6d4] bg-[#06b6d4] text-[#050914]"
                      : "border-slate-700 bg-[#050914] text-slate-300"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <p className="font-bold text-slate-200">Text Color</p>
            <div className="flex flex-wrap gap-2">
              {TEXT_COLOR_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => updateAppearance({ textColor: opt.value })}
                  className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] font-bold ${
                    appearance.textColor === opt.value
                      ? "border-[#06b6d4] bg-slate-900 text-[#67e8f9]"
                      : "border-slate-700 bg-[#050914] text-slate-300"
                  }`}
                >
                  <span
                    style={{ backgroundColor: opt.value }}
                    className="h-3.5 w-3.5 rounded-full border border-black/30"
                  />
                  <span>{opt.label}</span>
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* ACTIVE STATUS */}
        <section className="rounded-2xl border border-slate-800 bg-[#0b1628] p-4 text-xs">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-black text-white">Active Status</h2>
              <p className="mt-0.5 text-[11px] text-[#94a3b8]">
                When turned off, you cannot see who is online and others will
                not see that you are online.
              </p>
            </div>
            <button
              type="button"
              onClick={handleToggleActiveStatus}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-[11px] font-black transition ${
                activeStatusEnabled
                  ? "bg-[#06b6d4] text-[#050914]"
                  : "border border-slate-700 bg-[#050914] text-slate-300"
              }`}
            >
              {activeStatusEnabled ? "On" : "Off"}
            </button>
          </div>
        </section>

        {/* BLOCKED PEOPLE */}
        <section className="space-y-2.5 rounded-2xl border border-slate-800 bg-[#0b1628] p-4 text-xs">
          <div>
            <h2 className="text-sm font-black text-white">Blocked People</h2>
            <p className="mt-0.5 text-[11px] text-[#94a3b8]">
              People you have blocked in POJAX Messenger.
            </p>
          </div>

          {blockedPeople.length === 0 ? (
            <p className="rounded-xl bg-[#050914] px-3 py-2.5 text-[11px] text-[#94a3b8]">
              No blocked people right now.
            </p>
          ) : (
            <div className="space-y-2">
              {blockedPeople.map((person) => (
                <div
                  key={person.userId}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-[#050914] px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="truncate font-bold text-white">
                      {person.name}
                    </p>
                    <p className="truncate text-[11px] text-[#06b6d4]">
                      {person.handle}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleUnblockUser(person.userId)}
                    className="shrink-0 rounded-lg border border-slate-700 bg-[#0b1628] px-2.5 py-1 text-[11px] font-bold text-rose-300 hover:text-white"
                  >
                    Unblock
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 24-HOUR DISAPPEARING MESSAGES */}
        <section className="space-y-2.5 rounded-2xl border border-slate-800 bg-[#0b1628] p-4 text-xs">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-black text-white">
                Disappearing Messages (24 Hours)
              </h2>
              <p className="mt-0.5 text-[11px] text-[#94a3b8]">
                When turned on, messages older than 24 hours are permanently
                deleted along with all attached files in your database and
                storage.
              </p>
            </div>
            <button
              type="button"
              disabled={purging24h}
              onClick={() => void handleToggleDisappearing24h()}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-[11px] font-black transition disabled:opacity-50 ${
                disappearing24h
                  ? "bg-rose-500 text-white"
                  : "border border-slate-700 bg-[#050914] text-slate-300"
              }`}
            >
              {purging24h ? "Cleaning..." : disappearing24h ? "On" : "Off"}
            </button>
          </div>
        </section>

        {/* 6-DIGIT MESSAGES PIN LOCK */}
        <section className="space-y-3 rounded-2xl border border-slate-800 bg-[#0b1628] p-4 text-xs">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-black text-white">
                Messages Security (6-Digit PIN)
              </h2>
              <p className="mt-0.5 text-[11px] text-[#94a3b8]">
                Set and confirm a 6-digit PIN dedicated to opening Messages
                (separate from your phone PIN).
              </p>
            </div>
            {savedPin && (
              <button
                type="button"
                onClick={handleRemoveSixDigitPin}
                className="shrink-0 rounded-lg border border-rose-500/50 bg-rose-950/40 px-2.5 py-1 text-[11px] font-bold text-rose-200"
              >
                Remove PIN
              </button>
            )}
          </div>

          <form onSubmit={handleSaveSixDigitPin} className="space-y-2">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={pinDraft}
                onChange={(e) =>
                  setPinDraft(e.target.value.replace(/\D/g, "").slice(0, 6))
                }
                placeholder="Enter 6-digit PIN"
                className="rounded-xl border border-slate-700 bg-[#050914] px-3 py-2 text-xs text-white placeholder-[#94a3b8] outline-none focus:border-[#06b6d4]"
              />
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={pinConfirm}
                onChange={(e) =>
                  setPinConfirm(e.target.value.replace(/\D/g, "").slice(0, 6))
                }
                placeholder="Confirm 6-digit PIN"
                className="rounded-xl border border-slate-700 bg-[#050914] px-3 py-2 text-xs text-white placeholder-[#94a3b8] outline-none focus:border-[#06b6d4]"
              />
            </div>

            <button
              type="submit"
              className="rounded-xl bg-[#06b6d4] px-4 py-1.5 text-[11px] font-black text-[#050914] hover:bg-[#67e8f9]"
            >
              {savedPin ? "Update & Confirm 6-Digit PIN" : "Set & Confirm 6-Digit PIN"}
            </button>
          </form>

          {pinFeedback && (
            <p className="text-[11px] font-semibold text-[#67e8f9]">
              {pinFeedback}
            </p>
          )}
        </section>

        {/* EXTRA MESSAGING CONTROL: READ RECEIPTS */}
        <section className="rounded-2xl border border-slate-800 bg-[#0b1628] p-4 text-xs">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-black text-white">Read Receipts</h2>
              <p className="mt-0.5 text-[11px] text-[#94a3b8]">
                Control read-state tracking when you open incoming messages.
              </p>
            </div>
            <button
              type="button"
              onClick={handleToggleReadReceipts}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-[11px] font-black transition ${
                readReceiptsEnabled
                  ? "bg-[#06b6d4] text-[#050914]"
                  : "border border-slate-700 bg-[#050914] text-slate-300"
              }`}
            >
              {readReceiptsEnabled ? "On" : "Off"}
            </button>
          </div>
        </section>

        {statusMessage && (
          <p className="text-xs font-semibold text-[#67e8f9]">
            {statusMessage}
          </p>
        )}
      </div>
    </main>
  );
}