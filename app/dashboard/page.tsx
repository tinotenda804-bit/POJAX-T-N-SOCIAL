"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import DashboardShell from "@/components/dashboard/DashboardShell";
import FeedTimeline from "@/components/dashboard/FeedTimeline";
import LiveStudioModal from "@/components/dashboard/LiveStudioModal";
import PostComposerModal from "@/components/dashboard/PostComposerModal";
import SeeMiSection from "@/components/dashboard/SeeMiSection";
import {
  fetchAuthenticatedDashboardUser,
  fetchSuggestedGroups,
  fetchSuggestedMembers,
  fetchUnreadNotificationCount,
} from "@/lib/dashboard/dashboard-queries";
import type {
  DashboardUserProfile,
  SuggestedGroupItem,
  SuggestedMemberItem,
} from "@/lib/dashboard/dashboard-types";
import { createClient } from "@/lib/supabase";

function getReadStorageKey(userId: string): string {
  return `pojax-read-timestamps-${userId}`;
}

function getLastOpenedMessagesKey(userId: string): string {
  return `pojax-last-opened-messages-${userId}`;
}

function loadReadMap(userId: string | null): Record<string, number> {
  if (!userId || typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(getReadStorageKey(userId));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const map: Record<string, number> = {};
    for (const [key, val] of Object.entries(parsed)) {
      const ts = typeof val === "number" && Number.isFinite(val) ? val : 0;
      if (ts > 0) map[key] = ts;
    }
    return map;
  } catch {
    return {};
  }
}

function loadLastOpenedMessagesMs(userId: string | null): number {
  if (!userId || typeof window === "undefined") return 0;
  try {
    const raw = window.localStorage.getItem(getLastOpenedMessagesKey(userId));
    const ts = raw ? Number(raw) : 0;
    return Number.isFinite(ts) && ts > 0 ? ts : 0;
  } catch {
    return 0;
  }
}

function parseTimestampMs(raw: unknown): number {
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) return raw;
  if (typeof raw === "string" && raw.trim()) {
    const ms = new Date(raw).getTime();
    if (Number.isFinite(ms) && ms > 0) return ms;
  }
  return 0;
}

export default function DashboardPage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [signingOut, setSigningOut] = useState(false);
  const [user, setUser] = useState<DashboardUserProfile | null>(null);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [suggestedMembers, setSuggestedMembers] = useState<
    SuggestedMemberItem[]
  >([]);
  const [suggestedGroups, setSuggestedGroups] = useState<SuggestedGroupItem[]>(
    []
  );

  // Interactive Modals
  const [composerOpen, setComposerOpen] = useState(false);
  const [liveStudioOpen, setLiveStudioOpen] = useState(false);
  const [serviceModal, setServiceModal] = useState<{
    title: string;
    description: string;
  } | null>(null);
  const [feedRefreshKey, setFeedRefreshKey] = useState(0);
  const [statusMessageToast, setStatusMessageToast] = useState<string | null>(
    null
  );

  useEffect(() => {
    const supabase = createClient();
    let active = true;

    async function refreshUnreadNotifications(authedId: string) {
      const baseCount = await fetchUnreadNotificationCount(authedId);
      const { count: extraCount } = await supabase
        .from("notifications")
        .select("id", { count: "exact", head: true })
        .eq("recipient_id", authedId)
        .eq("is_read", false);

      if (active) {
        setUnreadNotifications(Math.max(baseCount, extraCount ?? 0));
      }
    }

    async function computeUnreadMessages(authedId: string) {
      const readMap = loadReadMap(authedId);
      const lastOpenedMs = loadLastOpenedMessagesMs(authedId);

      const { data: rows, error } = await supabase
        .from("messages")
        .select("id, sender_id, recipient_id, is_read, read_at, created_at")
        .eq("recipient_id", authedId)
        .limit(200);

      if (!active || error || !Array.isArray(rows)) return;

      let count = 0;
      for (const item of rows) {
        const row = item as Record<string, unknown>;
        const senderId = String(row.sender_id || "");
        const dbIsRead =
          Boolean(row.is_read ?? false) ||
          parseTimestampMs(row.read_at) > 0;
        const createdMs = parseTimestampMs(row.created_at);
        const localReadUntil = readMap[senderId] || 0;
        const isReadLocally =
          localReadUntil > 0 && (createdMs === 0 || createdMs <= localReadUntil);
        const openedAfterMessage =
          lastOpenedMs > 0 && createdMs > 0 && createdMs <= lastOpenedMs;

        if (!dbIsRead && !isReadLocally && !openedAfterMessage) {
          count += 1;
        }
      }

      if (active) {
        setUnreadMessages(count);
      }
    }

    async function loadDashboard() {
      const currentUser = await fetchAuthenticatedDashboardUser();
      if (!active) return;

      if (!currentUser) {
        router.replace("/login");
        return;
      }

      setUser(currentUser);

      const [members, groups] = await Promise.all([
        fetchSuggestedMembers(currentUser.id),
        fetchSuggestedGroups(),
      ]);

      if (!active) return;

      setSuggestedMembers(members);
      setSuggestedGroups(groups);
      await Promise.all([
        refreshUnreadNotifications(currentUser.id),
        computeUnreadMessages(currentUser.id),
      ]);
      if (!active) return;
      setLoading(false);
    }

    loadDashboard();

    const handleStorageOrFocus = () => {
      if (active && user?.id) {
        void computeUnreadMessages(user.id);
        void refreshUnreadNotifications(user.id);
      }
    };
    window.addEventListener("storage", handleStorageOrFocus);
    window.addEventListener("focus", handleStorageOrFocus);

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session) {
        router.replace("/login");
      }
    });

    return () => {
      active = false;
      window.removeEventListener("storage", handleStorageOrFocus);
      window.removeEventListener("focus", handleStorageOrFocus);
      subscription.unsubscribe();
    };
  }, [router, user?.id]);

  useEffect(() => {
    if (!user?.id) return;
    const supabase = createClient();

    const channel = supabase
      .channel(`pojax-dashboard-badges-${user.id}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "notifications",
          filter: `recipient_id=eq.${user.id}`,
        },
        (payload) => {
          const row = payload.new as Record<string, unknown>;
          if (!Boolean(row.is_read ?? false)) {
            setUnreadNotifications((prev) => prev + 1);
          }
        }
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "notifications",
          filter: `recipient_id=eq.${user.id}`,
        },
        (payload) => {
          const nextRow = payload.new as Record<string, unknown>;
          const oldRow = payload.old as Record<string, unknown>;
          if (!Boolean(oldRow.is_read ?? false) && Boolean(nextRow.is_read ?? false)) {
            setUnreadNotifications((prev) => Math.max(0, prev - 1));
          }
        }
      )
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "member_notifications",
          filter: `recipient_id=eq.${user.id}`,
        },
        (payload) => {
          const row = payload.new as Record<string, unknown>;
          if (!Boolean(row.is_read ?? false)) {
            setUnreadNotifications((prev) => prev + 1);
          }
        }
      )
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
          filter: `recipient_id=eq.${user.id}`,
        },
        (payload) => {
          const row = payload.new as Record<string, unknown>;
          const dbIsRead =
            Boolean(row.is_read ?? false) ||
            parseTimestampMs(row.read_at) > 0;
          const createdMs = parseTimestampMs(row.created_at);
          const lastOpenedMs = loadLastOpenedMessagesMs(user.id);
          const openedAfterMessage =
            lastOpenedMs > 0 && createdMs > 0 && createdMs <= lastOpenedMs;

          if (!dbIsRead && !openedAfterMessage) {
            setUnreadMessages((prev) => prev + 1);
          }
        }
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "messages",
          filter: `recipient_id=eq.${user.id}`,
        },
        (payload) => {
          const nextRow = payload.new as Record<string, unknown>;
          const oldRow = payload.old as Record<string, unknown>;
          const wasRead =
            Boolean(oldRow.is_read ?? false) ||
            parseTimestampMs(oldRow.read_at) > 0;
          const nowRead =
            Boolean(nextRow.is_read ?? false) ||
            parseTimestampMs(nextRow.read_at) > 0;

          if (!wasRead && nowRead) {
            setUnreadMessages((prev) => Math.max(0, prev - 1));
          }
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [user?.id]);

  async function handleSignOut(mode: "switch_account" | "remove_device") {
    setSigningOut(true);
    const supabase = createClient();

    if (mode === "switch_account" && user) {
      try {
        localStorage.setItem(
          "pojax_saved_quick_account",
          JSON.stringify({
            email: user.email,
            displayName: user.displayName,
            expiresAt: Date.now() + 24 * 60 * 60 * 1000,
          })
        );
      } catch {
        // Ignore storage errors
      }
    } else {
      try {
        localStorage.removeItem("pojax_saved_quick_account");
      } catch {
        // Ignore storage errors
      }
    }

    const { error } = await supabase.auth.signOut();

    if (error) {
      setSigningOut(false);
      alert("We couldn't sign you out. Please try again.");
      return;
    }

    router.replace("/login");
  }

  async function handleStatusReplyToMessages(payload: {
    recipientId: string;
    recipientName: string;
    statusPreviewText: string;
    statusMediaType: "text" | "image" | "video";
    statusMediaUrl: string | null;
    replyText: string;
  }) {
    if (!user) return;
    const supabase = createClient();

    await supabase.from("member_notifications").insert({
      recipient_id: payload.recipientId,
      actor_id: user.id,
      notification_type: "seemi_reply",
      message: `${user.displayName} replied to your SEE MI (${payload.statusPreviewText}): "${payload.replyText}"`,
      is_read: false,
    });

    try {
      const existing = JSON.parse(
        localStorage.getItem("pojax_seemi_message_replies") || "[]"
      );
      existing.unshift({
        id: `msg-${Date.now()}`,
        fromUserId: user.id,
        fromUserName: user.displayName,
        toUserId: payload.recipientId,
        toUserName: payload.recipientName,
        statusPreviewText: payload.statusPreviewText,
        statusMediaType: payload.statusMediaType,
        statusMediaUrl: payload.statusMediaUrl,
        replyText: payload.replyText,
        createdAt: new Date().toISOString(),
      });
      localStorage.setItem(
        "pojax_seemi_message_replies",
        JSON.stringify(existing)
      );
    } catch {
      // Ignore storage errors
    }

    setStatusMessageToast(
      `Reply sent to ${payload.recipientName}'s Messages with status thumbnail.`
    );
    setTimeout(() => setStatusMessageToast(null), 4000);
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#050914] text-cyan-400">
        <div className="text-center">
          <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-slate-800 border-t-cyan-400" />
          <p className="mt-4 text-sm font-normal text-slate-300">
            Loading your POJAX dashboard...
          </p>
        </div>
      </div>
    );
  }

  if (!user) return null;

  return (
    <DashboardShell
      user={user}
      unreadNotifications={unreadNotifications}
      unreadMessages={unreadMessages}
      suggestedMembers={suggestedMembers}
      suggestedGroups={suggestedGroups}
      signingOut={signingOut}
      onSignOut={handleSignOut}
      onOpenLiveStudio={() => setLiveStudioOpen(true)}
      onOpenServiceInfo={(service) => setServiceModal(service)}
    >
      <div className="mx-auto max-w-2xl space-y-4 font-normal">
        {statusMessageToast && (
          <div className="rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-4 py-2.5 text-xs font-normal text-cyan-200">
            {statusMessageToast}
          </div>
        )}

        {/* 1. Clean Single-Bar "WHAT'S ON YOUR MIND......." Button (No Extra Buttons Underneath) */}
        <section aria-label="Create a post">
          <button
            type="button"
            onClick={() => setComposerOpen(true)}
            className="w-full rounded-2xl border border-cyan-500/40 bg-[#0b1628] px-4 py-3.5 text-center text-xs font-normal tracking-[0.14em] text-slate-100 shadow-sm transition hover:border-cyan-400 hover:text-cyan-300"
          >
            WHAT&apos;S ON YOUR MIND............
          </button>
        </section>

        {/* 2. SEE MI 24-Hour Status Row */}
        <SeeMiSection
          currentUserId={user.id}
          currentUserName={user.displayName}
          currentUserAvatar={user.avatarUrl}
          onStatusReplyToMessages={handleStatusReplyToMessages}
        />

        {/* 3. Home Mixed Discovery Feed (Mixes Old & New Posts, Videos & Reels) */}
        <section aria-label="Home feed" className="space-y-3">
          <FeedTimeline
            currentUserId={user.id}
            currentUserName={user.displayName}
            refreshTrigger={feedRefreshKey}
            mixOrder={true}
          />
        </section>
      </div>

      {/* Rich Post Composer Modal (Contains Styled Text, Photo & Video/Reel inside) */}
      <PostComposerModal
        open={composerOpen}
        initialTab="text"
        onClose={() => setComposerOpen(false)}
        userId={user.id}
        userName={user.displayName}
        onPostCreated={() => setFeedRefreshKey((k) => k + 1)}
      />

      {/* 3-Mode POJAX LIVE Studio Modal */}
      <LiveStudioModal
        open={liveStudioOpen}
        onClose={() => setLiveStudioOpen(false)}
        userId={user.id}
        userName={user.displayName}
        onLiveSummaryPosted={() => setFeedRefreshKey((k) => k + 1)}
      />

      {/* POJAX Services Preview Modal */}
      {serviceModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-2xl border border-cyan-500/40 bg-[#0b1628] p-5 text-white shadow-2xl">
            <h2 className="text-base font-normal text-cyan-300">
              {serviceModal.title}
            </h2>
            <p className="mt-2.5 text-sm font-normal leading-relaxed text-slate-300">
              {serviceModal.description}
            </p>
            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setServiceModal(null)}
                className="rounded-full bg-cyan-500 px-5 py-2 text-xs font-normal text-[#050914] hover:bg-cyan-300"
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}
    </DashboardShell>
  );
}