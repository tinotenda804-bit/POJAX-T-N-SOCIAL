"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase";
import PojaxNavBar from "@/components/pojax/PojaxNavBar";
import MessagePrivacyBar, {
  MessagePrivacyMode,
} from "@/components/settings/MessagePrivacyBar";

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

export default function SettingsPage() {
  const [supabase] = useState(() => createClient());
  const [userId, setUserId] = useState<string | null>(null);
  const [messagePrivacy, setMessagePrivacy] =
    useState<MessagePrivacyMode>("everyone");
  const [loading, setLoading] = useState(true);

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

        if (!authedId) return;

        const { data, error } = await supabase
          .from("profiles")
          .select("message_privacy")
          .eq("user_id", authedId)
          .maybeSingle();

        if (!active || error || !data) return;
        setMessagePrivacy(parsePrivacyMode(data.message_privacy));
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

  return (
    <main className="min-h-screen bg-[#050914] px-4 py-6 text-white">
      <div className="mx-auto max-w-4xl space-y-5">
        <PojaxNavBar />

        <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-[#0b1628] p-4">
          <div className="flex items-center gap-3">
            <Link
              href="/messages"
              className="flex h-9 items-center gap-1 rounded-full border border-slate-700 bg-[#050914] px-3.5 text-xs font-black text-white transition hover:border-[#06b6d4] hover:text-[#67e8f9]"
            >
              <span>&lt;</span>
              <span>Messages</span>
            </Link>
            <div>
              <h1 className="text-base font-black tracking-tight text-white">
                ACCOUNT &amp; <span className="text-[#06b6d4]">SETTINGS</span>
              </h1>
              <p className="text-[11px] text-[#94a3b8]">
                Manage messaging preferences and privacy controls
              </p>
            </div>
          </div>
        </section>

        {loading ? (
          <section className="rounded-2xl border border-slate-800 bg-[#0b1628] p-6 text-xs text-[#94a3b8]">
            Loading privacy settings...
          </section>
        ) : (
          <MessagePrivacyBar
            userId={userId}
            value={messagePrivacy}
            onChange={setMessagePrivacy}
          />
        )}
      </div>
    </main>
  );
}