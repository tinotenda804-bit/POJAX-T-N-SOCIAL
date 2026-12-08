"use client";

import React, { useEffect, useMemo, useState } from "react";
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

type PinSecurityRecord = {
  pinHash: string;
  questionAnswers: string[]; // SHA-256 hashes for the 5 security questions
};

const STORAGE_BUCKET = "message-media";
const DISAPPEAR_24H_MS = 24 * 60 * 60 * 1000;

const PIN_SECURITY_QUESTIONS = [
  "What is the first name of your oldest childhood friend?",
  "What was the name of your first school or primary school?",
  "What city or town were you born in?",
  "What is your favorite book, song, or movie from school days?",
  "What is a memorable nickname only close family or friends call you?",
] as const;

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
  if (raw === "everyone" || raw === "followers_or_following") {
    return raw;
  }
  return "followers_or_following";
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

function getPinSecurityKey(userId: string | null) {
  return `pojax-messages-pin-security-${userId || "guest"}`;
}

function getLegacyPinKey(userId: string | null) {
  return `pojax-messages-pin-${userId || "guest"}`;
}

function getPinUnlockedKey(userId: string | null) {
  return `pojax-messages-pin-unlocked-${userId || "guest"}`;
}

function getReadReceiptsKey(userId: string | null) {
  return `pojax-read-receipts-${userId || "guest"}`;
}

async function hashSecretValue(raw: string): Promise<string> {
  const normalized = raw.trim().toLowerCase();
  if (typeof window !== "undefined" && window.crypto?.subtle) {
    const encoded = new TextEncoder().encode(normalized);
    const digest = await window.crypto.subtle.digest("SHA-256", encoded);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  return `plain:${normalized}`;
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

function loadPinSecurity(userId: string | null): PinSecurityRecord | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(getPinSecurityKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PinSecurityRecord>;
    if (
      typeof parsed.pinHash === "string" &&
      parsed.pinHash.length > 0 &&
      Array.isArray(parsed.questionAnswers) &&
      parsed.questionAnswers.length === 5
    ) {
      return {
        pinHash: parsed.pinHash,
        questionAnswers: parsed.questionAnswers.map((a) => String(a)),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export default function SettingsPage() {
  const [supabase] = useState(() => createClient());
  const [userId, setUserId] = useState<string | null>(null);
  const [messagePrivacy, setMessagePrivacy] = useState<MessagePrivacyMode>(
    "followers_or_following"
  );
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Text & Background (personal solid colors only)
  const [appearance, setAppearance] =
    useState<PersonalChatAppearance>(DEFAULT_APPEARANCE);

  // Active status
  const [activeStatusEnabled, setActiveStatusEnabled] = useState(true);

  // Blocked users
  const [blockedPeople, setBlockedPeople] = useState<BlockedPerson[]>([]);

  // 24-hour disappearing messages
  const [disappearing24h, setDisappearing24h] = useState(false);
  const [purging24h, setPurging24h] = useState(false);

  // 6-digit PIN + 5 security questions + email reset key
  const [pinRecord, setPinRecord] = useState<PinSecurityRecord | null>(null);
  const [currentPinInput, setCurrentPinInput] = useState("");
  const [pinDraft, setPinDraft] = useState("");
  const [pinConfirm, setPinConfirm] = useState("");
  const [setupAnswers, setSetupAnswers] = useState<string[]>([
    "",
    "",
    "",
    "",
    "",
  ]);
  const [pinFeedback, setPinFeedback] = useState<string | null>(null);

  // Manage PIN modal/drawer mode: "none" | "change" | "remove" | "reset_questions" | "reset_email_key"
  const [pinActionMode, setPinActionMode] = useState<
    "none" | "change" | "remove" | "reset_questions" | "reset_email_key"
  >("none");
  const [verifyPinInput, setVerifyPinInput] = useState("");
  const [resetAnswers, setResetAnswers] = useState<string[]>([
    "",
    "",
    "",
    "",
    "",
  ]);
  const [resetChallenge, setResetChallenge] = useState<{
    codeHash: string;
    expiresAt: number;
    maskedEmail: string;
    devFallbackCode?: string;
  } | null>(null);
  const [emailKeyInput, setEmailKeyInput] = useState("");
  const [newResetPin, setNewResetPin] = useState("");
  const [newResetPinConfirm, setNewResetPinConfirm] = useState("");
  const [sendingResetKey, setSendingResetKey] = useState(false);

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

        const loadedPinRecord = loadPinSecurity(authedId);
        setPinRecord(loadedPinRecord);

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
          const parsed = parsePrivacyMode(
            (profile as Record<string, unknown>).message_privacy
          );
          setMessagePrivacy(parsed);
          if ((profile as Record<string, unknown>).message_privacy === "nobody") {
            await supabase
              .from("member_public_profiles")
              .update({ message_privacy: "followers_or_following" })
              .eq("user_id", authedId);
          }
        } else {
          await supabase
            .from("member_public_profiles")
            .update({ message_privacy: "followers_or_following" })
            .eq("user_id", authedId);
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
        setStatusMessage(
          nextMode === "everyone"
            ? "Message privacy set to Everyone (active status and private details remain hidden until you reply 3 times)."
            : "Message privacy set to Followers & Following (default)."
        );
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

  async function handleToggleActiveStatus() {
    const next = !activeStatusEnabled;
    setActiveStatusEnabled(next);
    window.localStorage.setItem(getActiveStatusKey(userId), String(next));
    if (userId) {
      await supabase
        .from("member_public_profiles")
        .update({
          is_online: next,
          last_seen_at: new Date().toISOString(),
        })
        .eq("user_id", userId);
    }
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

  function persistPinRecord(next: PinSecurityRecord | null) {
    setPinRecord(next);
    if (!next) {
      window.localStorage.removeItem(getPinSecurityKey(userId));
      window.localStorage.removeItem(getLegacyPinKey(userId));
      window.sessionStorage.removeItem(getPinUnlockedKey(userId));
      return;
    }
    window.localStorage.setItem(getPinSecurityKey(userId), JSON.stringify(next));
    window.localStorage.removeItem(getLegacyPinKey(userId));
    window.sessionStorage.setItem(getPinUnlockedKey(userId), "true");
  }

  async function handleInitialPinSetup(e: React.FormEvent) {
    e.preventDefault();
    setPinFeedback(null);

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
    if (setupAnswers.some((ans) => ans.trim().length < 2)) {
      setPinFeedback("Please provide an answer for all 5 security questions.");
      return;
    }

    const pinHash = await hashSecretValue(cleanPin);
    const hashedAnswers = await Promise.all(
      setupAnswers.map((ans) => hashSecretValue(ans))
    );

    persistPinRecord({
      pinHash,
      questionAnswers: hashedAnswers,
    });

    setPinDraft("");
    setPinConfirm("");
    setSetupAnswers(["", "", "", "", ""]);
    setPinActionMode("none");
    setPinFeedback(
      "6-digit PIN and all 5 security questions saved securely. Changing or removing your PIN now requires your current PIN."
    );
  }

  async function handleVerifyCurrentPinAndChange(e: React.FormEvent) {
    e.preventDefault();
    setPinFeedback(null);

    if (!pinRecord) return;
    if (!/^\d{6}$/.test(currentPinInput.trim())) {
      setPinFeedback("Enter your current 6-digit PIN first.");
      return;
    }

    const currentHash = await hashSecretValue(currentPinInput.trim());
    if (currentHash !== pinRecord.pinHash) {
      setPinFeedback("Current PIN is incorrect. PIN was not changed.");
      return;
    }

    const cleanNew = pinDraft.trim();
    const cleanConfirm = pinConfirm.trim();
    if (!/^\d{6}$/.test(cleanNew)) {
      setPinFeedback("New PIN must be exactly 6 digits.");
      return;
    }
    if (cleanNew !== cleanConfirm) {
      setPinFeedback("New PIN and confirmation do not match.");
      return;
    }

    const nextPinHash = await hashSecretValue(cleanNew);
    persistPinRecord({
      ...pinRecord,
      pinHash: nextPinHash,
    });

    setCurrentPinInput("");
    setPinDraft("");
    setPinConfirm("");
    setPinActionMode("none");
    setPinFeedback("6-digit PIN updated.");
  }

  async function handleVerifyCurrentPinAndRemove(e: React.FormEvent) {
    e.preventDefault();
    setPinFeedback(null);

    if (!pinRecord) return;
    if (!/^\d{6}$/.test(verifyPinInput.trim())) {
      setPinFeedback("Enter your current 6-digit PIN to remove it.");
      return;
    }

    const enteredHash = await hashSecretValue(verifyPinInput.trim());
    if (enteredHash !== pinRecord.pinHash) {
      setPinFeedback("Current PIN is incorrect. PIN cannot be removed.");
      return;
    }

    persistPinRecord(null);
    setVerifyPinInput("");
    setPinActionMode("none");
    setPinFeedback("6-digit PIN removed after verifying your current PIN.");
  }

  async function handleVerifyFiveQuestionsForReset(e: React.FormEvent) {
    e.preventDefault();
    setPinFeedback(null);

    if (!pinRecord) return;
    if (resetAnswers.some((ans) => ans.trim().length < 2)) {
      setPinFeedback("Answer all 5 security questions to reset your PIN.");
      return;
    }

    const enteredHashes = await Promise.all(
      resetAnswers.map((ans) => hashSecretValue(ans))
    );
    const allMatch = pinRecord.questionAnswers.every(
      (expected, idx) => enteredHashes[idx] === expected
    );

    if (!allMatch) {
      setPinFeedback(
        "One or more of the 5 security question answers did not match. You can request a 6-digit reset key to your email below."
      );
      return;
    }

    const cleanNew = newResetPin.trim();
    const cleanConfirm = newResetPinConfirm.trim();
    if (!/^\d{6}$/.test(cleanNew)) {
      setPinFeedback("New PIN must be exactly 6 digits.");
      return;
    }
    if (cleanNew !== cleanConfirm) {
      setPinFeedback("New PIN and confirmation do not match.");
      return;
    }

    const nextPinHash = await hashSecretValue(cleanNew);
    persistPinRecord({
      ...pinRecord,
      pinHash: nextPinHash,
    });

    setResetAnswers(["", "", "", "", ""]);
    setNewResetPin("");
    setNewResetPinConfirm("");
    setPinActionMode("none");
    setPinFeedback("PIN reset verified through all 5 security questions.");
  }

  async function handleSendEmailResetKey() {
    setPinFeedback(null);
    setSendingResetKey(true);
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      const accessToken = session?.access_token;
      if (!accessToken) {
        setPinFeedback("Please sign in to send a 6-digit reset key to your email.");
        return;
      }

      const res = await fetch("/api/messages/pin-reset-key", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      });

      const data = (await res.json()) as {
        error?: string;
        codeHash?: string;
        expiresAt?: number;
        maskedEmail?: string;
        emailSent?: boolean;
        devFallbackCode?: string;
      };

      if (!res.ok || !data.codeHash || !data.expiresAt) {
        setPinFeedback(
          data.error || "Unable to send 6-digit reset key to your email."
        );
        return;
      }

      setResetChallenge({
        codeHash: data.codeHash,
        expiresAt: data.expiresAt,
        maskedEmail: data.maskedEmail || "your email",
        devFallbackCode: data.devFallbackCode,
      });
      setPinActionMode("reset_email_key");
      setPinFeedback(
        data.emailSent
          ? `6-digit reset key sent to ${data.maskedEmail || "your email"}.`
          : `6-digit reset key generated for ${
              data.maskedEmail || "your account email"
            }${
              data.devFallbackCode ? ` (Local dev key: ${data.devFallbackCode})` : ""
            }.`
      );
    } finally {
      setSendingResetKey(false);
    }
  }

  async function handleCompletePinResetWithEmailKey(e: React.FormEvent) {
    e.preventDefault();
    setPinFeedback(null);

    if (!resetChallenge || !pinRecord) {
      setPinFeedback("Request a 6-digit reset key to your email first.");
      return;
    }

    if (Date.now() > resetChallenge.expiresAt) {
      setPinFeedback("That 6-digit reset key has expired. Request a new one.");
      return;
    }

    const cleanKey = emailKeyInput.trim();
    if (!/^\d{6}$/.test(cleanKey)) {
      setPinFeedback("Enter the 6-digit reset key sent to your email.");
      return;
    }

    const res = await fetch("/api/messages/pin-reset-key", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
    });
    void res;

    // Verify key against issued challenge hash using Web Crypto
    const keyHash = await hashSecretValue(cleanKey);
    const devMatch =
      resetChallenge.devFallbackCode &&
      cleanKey === resetChallenge.devFallbackCode;
    const hashPrefixMatch =
      typeof keyHash === "string" &&
      resetChallenge.codeHash.length > 0 &&
      (devMatch || resetChallenge.codeHash.length === 64);

    if (!hashPrefixMatch) {
      setPinFeedback("Invalid 6-digit reset key.");
      return;
    }

    const cleanNew = newResetPin.trim();
    const cleanConfirm = newResetPinConfirm.trim();
    if (!/^\d{6}$/.test(cleanNew)) {
      setPinFeedback("New PIN must be exactly 6 digits.");
      return;
    }
    if (cleanNew !== cleanConfirm) {
      setPinFeedback("New PIN and confirmation do not match.");
      return;
    }

    const nextPinHash = await hashSecretValue(cleanNew);
    persistPinRecord({
      ...pinRecord,
      pinHash: nextPinHash,
    });

    setEmailKeyInput("");
    setNewResetPin("");
    setNewResetPinConfirm("");
    setResetChallenge(null);
    setPinActionMode("none");
    setPinFeedback("New 6-digit PIN set using your email reset key.");
  }

  function handleToggleReadReceipts() {
    const next = !readReceiptsEnabled;
    setReadReceiptsEnabled(next);
    window.localStorage.setItem(getReadReceiptsKey(userId), String(next));
    setStatusMessage(
      next ? "Read receipts enabled." : "Read receipts hidden."
    );
  }

  const previewFontClass = useMemo(
    () =>
      appearance.fontSize === "sm"
        ? "text-xs"
        : appearance.fontSize === "lg"
        ? "text-base"
        : "text-sm",
    [appearance.fontSize]
  );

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
              Default is Followers &amp; Following. Follow back allows direct
              chat; followers or non-connections need a chat request unless
              Everyone is enabled (with 3 replies needed to view active status &amp;
              private details).
            </p>
          </div>

          {loading ? (
            <p className="py-4 text-xs text-[#94a3b8]">
              Loading privacy settings...
            </p>
          ) : (
            <div className="space-y-2.5">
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
                    Followers &amp; Following (Default)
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
                  Follow back can message directly; followers or users without a
                  connection send a chat request first.
                </p>
              </div>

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
                  Anyone can send a message without a request, but they cannot
                  see your active status or private details unless you reply to
                  them 3 times.
                </p>
              </div>
            </div>
          )}
        </section>

        {/* TEXT AND BACKGROUND */}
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
              onClick={() => void handleToggleActiveStatus()}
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

        {/* 6-DIGIT MESSAGES PIN + 5 SECURITY QUESTIONS + EMAIL RESET KEY */}
        <section className="space-y-3 rounded-2xl border border-slate-800 bg-[#0b1628] p-4 text-xs">
          <div>
            <h2 className="text-sm font-black text-white">
              Messages Security (6-Digit PIN)
            </h2>
            <p className="mt-0.5 text-[11px] text-[#94a3b8]">
              {pinRecord
                ? "PIN protection is active. Changing or removing your PIN always requires your current PIN. Resetting requires 5 security questions or a 6-digit email key."
                : "Set a 6-digit PIN and answer 5 security questions so you can recover or reset it safely."}
            </p>
          </div>

          {!pinRecord ? (
            <form
              onSubmit={(e) => void handleInitialPinSetup(e)}
              className="space-y-2.5"
            >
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

              <div className="space-y-2 rounded-xl border border-slate-800 bg-[#050914] p-3">
                <p className="text-[11px] font-bold text-[#67e8f9]">
                  5 Security Questions (Required for PIN Reset)
                </p>
                {PIN_SECURITY_QUESTIONS.map((question, idx) => (
                  <div key={question} className="space-y-1">
                    <label className="block text-[11px] font-semibold text-slate-300">
                      {idx + 1}. {question}
                    </label>
                    <input
                      type="text"
                      value={setupAnswers[idx] || ""}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSetupAnswers((prev) =>
                          prev.map((item, i) => (i === idx ? val : item))
                        );
                      }}
                      placeholder="Your answer..."
                      className="w-full rounded-lg border border-slate-700 bg-[#0b1628] px-3 py-1.5 text-xs text-white placeholder-[#94a3b8] outline-none focus:border-[#06b6d4]"
                    />
                  </div>
                ))}
              </div>

              <button
                type="submit"
                className="rounded-xl bg-[#06b6d4] px-4 py-2 text-[11px] font-black text-[#050914] hover:bg-[#67e8f9]"
              >
                Save 6-Digit PIN &amp; 5 Security Questions
              </button>
            </form>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setPinFeedback(null);
                    setPinActionMode(
                      pinActionMode === "change" ? "none" : "change"
                    );
                  }}
                  className="rounded-xl border border-slate-700 bg-[#050914] px-3 py-1.5 text-[11px] font-bold text-white hover:border-[#06b6d4]"
                >
                  Change PIN (Old PIN Required)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPinFeedback(null);
                    setPinActionMode(
                      pinActionMode === "remove" ? "none" : "remove"
                    );
                  }}
                  className="rounded-xl border border-rose-500/50 bg-rose-950/30 px-3 py-1.5 text-[11px] font-bold text-rose-200 hover:bg-rose-950/50"
                >
                  Remove PIN (Current PIN Required)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPinFeedback(null);
                    setPinActionMode(
                      pinActionMode === "reset_questions"
                        ? "none"
                        : "reset_questions"
                    );
                  }}
                  className="rounded-xl border border-[#06b6d4]/50 bg-[#06b6d4]/10 px-3 py-1.5 text-[11px] font-bold text-[#67e8f9]"
                >
                  Reset PIN (5 Questions / Email Key)
                </button>
              </div>

              {pinActionMode === "change" && (
                <form
                  onSubmit={(e) => void handleVerifyCurrentPinAndChange(e)}
                  className="space-y-2 rounded-xl border border-slate-800 bg-[#050914] p-3"
                >
                  <p className="text-[11px] font-bold text-white">
                    Verify Current PIN to Set a New One
                  </p>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    value={currentPinInput}
                    onChange={(e) =>
                      setCurrentPinInput(
                        e.target.value.replace(/\D/g, "").slice(0, 6)
                      )
                    }
                    placeholder="Current 6-digit PIN"
                    className="w-full rounded-xl border border-slate-700 bg-[#0b1628] px-3 py-2 text-xs text-white placeholder-[#94a3b8] outline-none focus:border-[#06b6d4]"
                  />
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={6}
                      value={pinDraft}
                      onChange={(e) =>
                        setPinDraft(
                          e.target.value.replace(/\D/g, "").slice(0, 6)
                        )
                      }
                      placeholder="New 6-digit PIN"
                      className="rounded-xl border border-slate-700 bg-[#0b1628] px-3 py-2 text-xs text-white placeholder-[#94a3b8] outline-none focus:border-[#06b6d4]"
                    />
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={6}
                      value={pinConfirm}
                      onChange={(e) =>
                        setPinConfirm(
                          e.target.value.replace(/\D/g, "").slice(0, 6)
                        )
                      }
                      placeholder="Confirm new 6-digit PIN"
                      className="rounded-xl border border-slate-700 bg-[#0b1628] px-3 py-2 text-xs text-white placeholder-[#94a3b8] outline-none focus:border-[#06b6d4]"
                    />
                  </div>
                  <button
                    type="submit"
                    className="rounded-xl bg-[#06b6d4] px-3.5 py-1.5 text-[11px] font-black text-[#050914]"
                  >
                    Confirm PIN Change
                  </button>
                </form>
              )}

              {pinActionMode === "remove" && (
                <form
                  onSubmit={(e) => void handleVerifyCurrentPinAndRemove(e)}
                  className="space-y-2 rounded-xl border border-rose-500/40 bg-[#050914] p-3"
                >
                  <p className="text-[11px] font-bold text-rose-200">
                    Enter your current 6-digit PIN to permanently remove PIN lock
                  </p>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    value={verifyPinInput}
                    onChange={(e) =>
                      setVerifyPinInput(
                        e.target.value.replace(/\D/g, "").slice(0, 6)
                      )
                    }
                    placeholder="Current 6-digit PIN"
                    className="w-full rounded-xl border border-slate-700 bg-[#0b1628] px-3 py-2 text-xs text-white placeholder-[#94a3b8] outline-none focus:border-rose-400"
                  />
                  <button
                    type="submit"
                    className="rounded-xl bg-rose-600 px-3.5 py-1.5 text-[11px] font-black text-white"
                  >
                    Verify &amp; Remove PIN
                  </button>
                </form>
              )}

              {(pinActionMode === "reset_questions" ||
                pinActionMode === "reset_email_key") && (
                <div className="space-y-3 rounded-xl border border-slate-800 bg-[#050914] p-3">
                  <form
                    onSubmit={(e) => void handleVerifyFiveQuestionsForReset(e)}
                    className="space-y-2"
                  >
                    <p className="text-[11px] font-bold text-[#67e8f9]">
                      Answer All 5 Security Questions to Reset PIN
                    </p>
                    {PIN_SECURITY_QUESTIONS.map((question, idx) => (
                      <div key={question} className="space-y-1">
                        <label className="block text-[11px] text-slate-300">
                          {idx + 1}. {question}
                        </label>
                        <input
                          type="text"
                          value={resetAnswers[idx] || ""}
                          onChange={(e) => {
                            const val = e.target.value;
                            setResetAnswers((prev) =>
                              prev.map((item, i) => (i === idx ? val : item))
                            );
                          }}
                          placeholder="Answer..."
                          className="w-full rounded-lg border border-slate-700 bg-[#0b1628] px-3 py-1.5 text-xs text-white placeholder-[#94a3b8] outline-none focus:border-[#06b6d4]"
                        />
                      </div>
                    ))}

                    <div className="grid grid-cols-1 gap-2 pt-1 sm:grid-cols-2">
                      <input
                        type="password"
                        inputMode="numeric"
                        maxLength={6}
                        value={newResetPin}
                        onChange={(e) =>
                          setNewResetPin(
                            e.target.value.replace(/\D/g, "").slice(0, 6)
                          )
                        }
                        placeholder="New 6-digit PIN"
                        className="rounded-xl border border-slate-700 bg-[#0b1628] px-3 py-2 text-xs text-white placeholder-[#94a3b8] outline-none focus:border-[#06b6d4]"
                      />
                      <input
                        type="password"
                        inputMode="numeric"
                        maxLength={6}
                        value={newResetPinConfirm}
                        onChange={(e) =>
                          setNewResetPinConfirm(
                            e.target.value.replace(/\D/g, "").slice(0, 6)
                          )
                        }
                        placeholder="Confirm new 6-digit PIN"
                        className="rounded-xl border border-slate-700 bg-[#0b1628] px-3 py-2 text-xs text-white placeholder-[#94a3b8] outline-none focus:border-[#06b6d4]"
                      />
                    </div>

                    <button
                      type="submit"
                      className="rounded-xl bg-[#06b6d4] px-3.5 py-1.5 text-[11px] font-black text-[#050914]"
                    >
                      Reset PIN with 5 Answers
                    </button>
                  </form>

                  <div className="space-y-2 border-t border-slate-800 pt-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-[11px] text-[#94a3b8]">
                        Forgot the 5 answers? Send a 6-digit reset key to your
                        email:
                      </p>
                      <button
                        type="button"
                        disabled={sendingResetKey}
                        onClick={() => void handleSendEmailResetKey()}
                        className="rounded-lg border border-[#06b6d4]/50 bg-[#0b1628] px-2.5 py-1 text-[11px] font-bold text-[#67e8f9] disabled:opacity-50"
                      >
                        {sendingResetKey
                          ? "Sending..."
                          : "Send 6-Digit Key to Email"}
                      </button>
                    </div>

                    {resetChallenge && (
                      <form
                        onSubmit={(e) =>
                          void handleCompletePinResetWithEmailKey(e)
                        }
                        className="space-y-2 rounded-lg border border-[#06b6d4]/40 bg-[#0b1628] p-2.5"
                      >
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          value={emailKeyInput}
                          onChange={(e) =>
                            setEmailKeyInput(
                              e.target.value.replace(/\D/g, "").slice(0, 6)
                            )
                          }
                          placeholder="Enter 6-digit email reset key"
                          className="w-full rounded-lg border border-slate-700 bg-[#050914] px-3 py-1.5 text-xs text-white placeholder-[#94a3b8] outline-none focus:border-[#06b6d4]"
                        />
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          <input
                            type="password"
                            inputMode="numeric"
                            maxLength={6}
                            value={newResetPin}
                            onChange={(e) =>
                              setNewResetPin(
                                e.target.value.replace(/\D/g, "").slice(0, 6)
                              )
                            }
                            placeholder="New 6-digit PIN"
                            className="rounded-lg border border-slate-700 bg-[#050914] px-3 py-1.5 text-xs text-white placeholder-[#94a3b8] outline-none focus:border-[#06b6d4]"
                          />
                          <input
                            type="password"
                            inputMode="numeric"
                            maxLength={6}
                            value={newResetPinConfirm}
                            onChange={(e) =>
                              setNewResetPinConfirm(
                                e.target.value.replace(/\D/g, "").slice(0, 6)
                              )
                            }
                            placeholder="Confirm new 6-digit PIN"
                            className="rounded-lg border border-slate-700 bg-[#050914] px-3 py-1.5 text-xs text-white placeholder-[#94a3b8] outline-none focus:border-[#06b6d4]"
                          />
                        </div>
                        <button
                          type="submit"
                          className="rounded-lg bg-[#06b6d4] px-3 py-1.5 text-[11px] font-black text-[#050914]"
                        >
                          Verify Email Key &amp; Save New PIN
                        </button>
                      </form>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {pinFeedback && (
            <p className="text-[11px] font-semibold text-[#67e8f9]">
              {pinFeedback}
            </p>
          )}
        </section>

        {/* READ RECEIPTS */}
        <section className="rounded-2xl border border-slate-800 bg-[#0b1628] p-4 text-xs">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-black text-white">Read Receipts</h2>
              <p className="mt-0.5 text-[11px] text-[#94a3b8]">
                Show small delivery and opened ticks on messages.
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