"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase";

type EditablePreferenceKey =
  | "socialEnabled"
  | "tagsAndMentionsEnabled"
  | "messagesAndGroupsEnabled"
  | "pojaredBadgeEnabled"
  | "securityAndBillingEnabled";

type PreferencesFormState = Record<EditablePreferenceKey, boolean>;

const PREFS_STORAGE_KEY = "pojax_notification_preferences";

const DEFAULT_FORM_STATE: PreferencesFormState = {
  socialEnabled: true,
  tagsAndMentionsEnabled: true,
  messagesAndGroupsEnabled: true,
  pojaredBadgeEnabled: true,
  securityAndBillingEnabled: true,
};

const SEPARATE_OPTIONS: ReadonlyArray<{
  key: EditablePreferenceKey;
  title: string;
}> = [
  {
    key: "socialEnabled",
    title: "Follows, Favourites, Likes (Posts & Reels), Comments & Replies",
  },
  {
    key: "tagsAndMentionsEnabled",
    title: "Tags & Mentions",
  },
  {
    key: "messagesAndGroupsEnabled",
    title: "Messages, Group Invites & Group Updates",
  },
  {
    key: "pojaredBadgeEnabled",
    title: "PojaRed Badge & Followers Award",
  },
  {
    key: "securityAndBillingEnabled",
    title: "Security Alerts, Allowances, Purchases & Wallet Updates",
  },
];

function readLocalPrefs(): PreferencesFormState {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_FORM_STATE;
    const parsed = JSON.parse(raw) as Partial<PreferencesFormState>;
    return {
      socialEnabled: Boolean(parsed.socialEnabled ?? true),
      tagsAndMentionsEnabled: Boolean(parsed.tagsAndMentionsEnabled ?? true),
      messagesAndGroupsEnabled: Boolean(
        parsed.messagesAndGroupsEnabled ?? true
      ),
      pojaredBadgeEnabled: Boolean(parsed.pojaredBadgeEnabled ?? true),
      securityAndBillingEnabled: Boolean(
        parsed.securityAndBillingEnabled ?? true
      ),
    };
  } catch {
    return DEFAULT_FORM_STATE;
  }
}

export default function NotificationPreferencesPage() {
  const router = useRouter();
  const [supabase] = useState(() => createClient());
  const [userId, setUserId] = useState<string | null>(null);
  const [formState, setFormState] =
    useState<PreferencesFormState>(DEFAULT_FORM_STATE);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;

    async function loadPreferences() {
      const localState = readLocalPrefs();
      if (active) setFormState(localState);

      try {
        const { data: userRes } = await supabase.auth.getUser();
        const uid = userRes.user?.id ?? null;
        if (!active) return;
        setUserId(uid);
        if (!uid) return;

        const { data } = await supabase
          .from("notification_preferences")
          .select("*")
          .eq("user_id", uid)
          .maybeSingle();

        if (!active || !data) return;
        const row = data as Record<string, unknown>;
        setFormState({
          socialEnabled: Boolean(row.social_enabled ?? localState.socialEnabled),
          tagsAndMentionsEnabled: Boolean(
            row.tags_and_mentions_enabled ?? localState.tagsAndMentionsEnabled
          ),
          messagesAndGroupsEnabled: Boolean(
            row.messages_and_groups_enabled ??
              localState.messagesAndGroupsEnabled
          ),
          pojaredBadgeEnabled: Boolean(
            row.pojared_badge_enabled ?? localState.pojaredBadgeEnabled
          ),
          securityAndBillingEnabled: Boolean(
            row.security_and_billing_enabled ??
              localState.securityAndBillingEnabled
          ),
        });
      } catch {
        // Keep local preferences if offline or table not yet synced
      }
    }

    void loadPreferences();

    return () => {
      active = false;
    };
  }, [supabase]);

  function toggleOption(key: EditablePreferenceKey) {
    setFormState((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  }

  async function handleSave() {
    if (saving) return;
    setSaving(true);

    try {
      localStorage.setItem(
        PREFS_STORAGE_KEY,
        JSON.stringify({
          ...formState,
          infoAndUpdatesEnabled: true,
        })
      );
    } catch {
      // Ignore storage errors
    }

    if (userId) {
      try {
        await supabase.from("notification_preferences").upsert({
          user_id: userId,
          social_enabled: formState.socialEnabled,
          tags_and_mentions_enabled: formState.tagsAndMentionsEnabled,
          messages_and_groups_enabled: formState.messagesAndGroupsEnabled,
          pojared_badge_enabled: formState.pojaredBadgeEnabled,
          info_and_updates_enabled: true,
          security_and_billing_enabled: formState.securityAndBillingEnabled,
          updated_at: new Date().toISOString(),
        });
      } catch {
        // Ignore database write error and still return to dashboard
      }
    }

    router.push("/dashboard");
  }

  function handleCancel() {
    router.push("/dashboard");
  }

  return (
    <main className="min-h-screen bg-[#050914] px-4 py-6 text-white">
      <div className="mx-auto max-w-2xl space-y-4">
        <header className="flex items-center gap-2.5 rounded-2xl border border-slate-800 bg-[#0b1628] px-4 py-3.5">
          <button
            type="button"
            onClick={handleCancel}
            aria-label="Back to dashboard"
            title="Back"
            className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-700 bg-[#050914] text-base font-bold text-slate-200 transition hover:border-[#06b6d4] hover:text-white"
          >
            &lt;
          </button>
          <h1 className="text-base font-black tracking-wide text-white">
            NOTIFICATION PREFERENCES
          </h1>
        </header>

        <section className="space-y-3">
          {SEPARATE_OPTIONS.map((option) => (
            <label
              key={option.key}
              className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-[#0b1628] px-4 py-3.5 text-xs transition hover:border-[#06b6d4]/50"
            >
              <span className="font-semibold text-slate-200">
                {option.title}
              </span>
              <input
                type="checkbox"
                checked={formState[option.key]}
                onChange={() => toggleOption(option.key)}
                className="h-4 w-4 shrink-0 accent-[#06b6d4]"
              />
            </label>
          ))}
        </section>

        <footer className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            disabled={saving}
            onClick={handleCancel}
            className="rounded-xl border border-slate-700 bg-[#0b1628] px-5 py-2.5 text-xs font-bold text-slate-200 transition hover:border-slate-500 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="rounded-xl bg-[#06b6d4] px-5 py-2.5 text-xs font-black text-[#050914] transition hover:bg-[#67e8f9] disabled:opacity-50"
          >
            {saving ? "Saving..." : "Save"}
          </button>
        </footer>
      </div>
    </main>
  );
}