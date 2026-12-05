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

export default function DashboardPage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [signingOut, setSigningOut] = useState(false);
  const [user, setUser] = useState<DashboardUserProfile | null>(null);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [suggestedMembers, setSuggestedMembers] = useState<
    SuggestedMemberItem[]
  >([]);
  const [suggestedGroups, setSuggestedGroups] = useState<SuggestedGroupItem[]>(
    []
  );

  // Interactive Modals
  const [composerOpen, setComposerOpen] = useState(false);
  const [composerInitialTab, setComposerInitialTab] = useState<
    "text" | "photo" | "video"
  >("text");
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

    async function loadDashboard() {
      const currentUser = await fetchAuthenticatedDashboardUser();
      if (!active) return;

      if (!currentUser) {
        router.replace("/login");
        return;
      }

      setUser(currentUser);

      const [unreadCount, members, groups] = await Promise.all([
        fetchUnreadNotificationCount(currentUser.id),
        fetchSuggestedMembers(currentUser.id),
        fetchSuggestedGroups(),
      ]);

      if (!active) return;

      setUnreadNotifications(unreadCount);
      setSuggestedMembers(members);
      setSuggestedGroups(groups);
      setLoading(false);
    }

    loadDashboard();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session) {
        router.replace("/login");
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [router]);

  async function handleSignOut() {
    setSigningOut(true);
    const supabase = createClient();
    const { error } = await supabase.auth.signOut();

    if (error) {
      setSigningOut(false);
      alert("We couldn't sign you out. Please try again.");
      return;
    }

    router.replace("/login");
  }

  function openComposer(tab: "text" | "photo" | "video") {
    setComposerInitialTab(tab);
    setComposerOpen(true);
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

    // Send notification & store message payload with status thumbnail metadata for Messages inbox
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
          <p className="mt-4 text-sm text-slate-300">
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
      suggestedMembers={suggestedMembers}
      suggestedGroups={suggestedGroups}
      signingOut={signingOut}
      onSignOut={handleSignOut}
      onOpenLiveStudio={() => setLiveStudioOpen(true)}
      onOpenServiceInfo={(service) => setServiceModal(service)}
    >
      <div className="mx-auto max-w-2xl space-y-4">
        {statusMessageToast && (
          <div className="rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-4 py-2.5 text-xs font-semibold text-cyan-200">
            {statusMessageToast}
          </div>
        )}

        {/* 1. "WHAT'S ON YOUR MIND..." Post Creation Box (Matches PDF Wireframe Position) */}
        <section
          aria-label="Create a post"
          className="rounded-2xl border border-slate-800 bg-[#0b1628] p-3.5"
        >
          <button
            type="button"
            onClick={() => openComposer("text")}
            className="w-full rounded-xl border border-cyan-500/30 bg-[#050914] px-4 py-3 text-center text-xs font-black tracking-[0.14em] text-slate-200 transition hover:border-cyan-400 hover:text-cyan-300"
          >
            WHAT&apos;S ON YOUR MIND............
          </button>

          <div className="mt-3 grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => openComposer("text")}
              className="rounded-xl border border-slate-700/80 bg-[#050914] py-2 text-xs font-bold text-slate-200 transition hover:border-cyan-400 hover:text-cyan-300"
            >
              Styled Text
            </button>
            <button
              type="button"
              onClick={() => openComposer("photo")}
              className="rounded-xl border border-slate-700/80 bg-[#050914] py-2 text-xs font-bold text-slate-200 transition hover:border-cyan-400 hover:text-cyan-300"
            >
              Photo
            </button>
            <button
              type="button"
              onClick={() => openComposer("video")}
              className="rounded-xl border border-slate-700/80 bg-[#050914] py-2 text-xs font-bold text-slate-200 transition hover:border-cyan-400 hover:text-cyan-300"
            >
              Video / Reel
            </button>
          </div>
        </section>

        {/* 2. SEE MI 24-Hour Status Row (First Circle = SEE MI, Others = Mutual Follow-Backs) */}
        <SeeMiSection
          currentUserId={user.id}
          currentUserName={user.displayName}
          currentUserAvatar={user.avatarUrl}
          onStatusReplyToMessages={handleStatusReplyToMessages}
        />

        {/* 3. Main Social Feed Timeline (Text with backgrounds/fonts, Photos, Videos & Reels) */}
        <section aria-labelledby="feeds-heading" className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <h1 id="feeds-heading" className="text-sm font-black tracking-wider text-white">
              FEEDS · LATEST
            </h1>
            <span className="text-[11px] text-slate-400">
              Newest posts first
            </span>
          </div>

          <FeedTimeline
            currentUserId={user.id}
            currentUserName={user.displayName}
            refreshTrigger={feedRefreshKey}
          />
        </section>
      </div>

      {/* Rich Post Composer Modal */}
      <PostComposerModal
        open={composerOpen}
        initialTab={composerInitialTab}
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

      {/* POJAX Services Preview Modal (News, Market, Academy, Jobs, Games) */}
      {serviceModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-2xl border border-cyan-500/40 bg-[#0b1628] p-5 text-white shadow-2xl">
            <h2 className="text-base font-black text-cyan-300">
              {serviceModal.title}
            </h2>
            <p className="mt-2.5 text-sm leading-relaxed text-slate-300">
              {serviceModal.description}
            </p>
            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setServiceModal(null)}
                className="rounded-full bg-cyan-500 px-5 py-2 text-xs font-black text-[#050914] hover:bg-cyan-300"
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