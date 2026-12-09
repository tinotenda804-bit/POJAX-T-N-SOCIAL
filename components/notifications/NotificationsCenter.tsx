"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase";

export type NotificationType =
  | "follow"
  | "friend_unlock"
  | "favourite"
  | "post_like"
  | "reel_like"
  | "comment_like"
  | "comment"
  | "comment_reply"
  | "mention"
  | "tag"
  | "message"
  | "group_invite"
  | "group_update"
  | "pojared_submitted"
  | "pojared_approved"
  | "pojared_rejected"
  | "pojared_expiring_soon"
  | "pojared_expired"
  | "followers_award"
  | "book_purchase"
  | "payment_update"
  | "allowance_update"
  | "info_update"
  | "pojax_update"
  | "security_alert"
  | "staff_notice";

export type NotificationPreferences = {
  socialEnabled: boolean;
  tagsAndMentionsEnabled: boolean;
  messagesAndGroupsEnabled: boolean;
  pojaredBadgeEnabled: boolean;
  infoAndUpdatesEnabled: boolean;
  securityAndBillingEnabled: boolean;
};

export type PojaxNotification = {
  id: string;
  recipientId: string;
  actorId: string | null;
  type: NotificationType;
  title: string;
  body: string;
  targetUrl: string;
  metadata: Record<string, unknown>;
  isRead: boolean;
  createdAt: string;
};

type SupabaseLikeClient = ReturnType<typeof createClient>;

const DEFAULT_PREFS: NotificationPreferences = {
  socialEnabled: true,
  tagsAndMentionsEnabled: true,
  messagesAndGroupsEnabled: true,
  pojaredBadgeEnabled: true,
  infoAndUpdatesEnabled: true,
  securityAndBillingEnabled: true,
};

const VALID_NOTIFICATION_TYPES: NotificationType[] = [
  "follow",
  "friend_unlock",
  "favourite",
  "post_like",
  "reel_like",
  "comment_like",
  "comment",
  "comment_reply",
  "mention",
  "tag",
  "message",
  "group_invite",
  "group_update",
  "pojared_submitted",
  "pojared_approved",
  "pojared_rejected",
  "pojared_expiring_soon",
  "pojared_expired",
  "followers_award",
  "book_purchase",
  "payment_update",
  "allowance_update",
  "info_update",
  "pojax_update",
  "security_alert",
  "staff_notice",
];

function isOfficialUpdateType(type: NotificationType): boolean {
  return type === "info_update" || type === "pojax_update";
}

function getPreferenceCategory(
  type: NotificationType
): keyof NotificationPreferences {
  switch (type) {
    case "mention":
    case "tag":
      return "tagsAndMentionsEnabled";
    case "follow":
    case "friend_unlock":
    case "favourite":
    case "post_like":
    case "reel_like":
    case "comment_like":
    case "comment":
    case "comment_reply":
      return "socialEnabled";
    case "message":
    case "group_invite":
    case "group_update":
      return "messagesAndGroupsEnabled";
    case "pojared_submitted":
    case "pojared_approved":
    case "pojared_rejected":
    case "pojared_expiring_soon":
    case "pojared_expired":
    case "followers_award":
      return "pojaredBadgeEnabled";
    case "info_update":
    case "pojax_update":
      return "infoAndUpdatesEnabled";
    case "book_purchase":
    case "payment_update":
    case "allowance_update":
    case "security_alert":
    case "staff_notice":
      return "securityAndBillingEnabled";
  }
}

export async function pushPojaxNotification(
  supabase: SupabaseLikeClient,
  params: {
    recipientId: string;
    actorId?: string | null;
    type: NotificationType;
    title: string;
    body: string;
    targetUrl?: string;
    metadata?: Record<string, unknown>;
  }
): Promise<void> {
  if (!params.recipientId) return;
  await supabase.from("notifications").insert({
    recipient_id: params.recipientId,
    actor_id: params.actorId ?? null,
    type: params.type,
    title: params.title,
    body: params.body,
    target_url: params.targetUrl || "/messages",
    metadata: params.metadata ?? {},
    is_read: false,
  });
}

export async function notifyFollowEvent(
  supabase: SupabaseLikeClient,
  params: {
    actorId: string;
    actorName: string;
    targetUserId: string;
    becameMutualFriends: boolean;
  }
): Promise<void> {
  if (params.actorId === params.targetUserId) return;

  if (params.becameMutualFriends) {
    await pushPojaxNotification(supabase, {
      recipientId: params.targetUserId,
      actorId: params.actorId,
      type: "friend_unlock",
      title: `${params.actorName} followed back — You are Friends`,
      body: `You and ${params.actorName} are now friends on POJAX.`,
      targetUrl: "/messages",
      metadata: { peerUserId: params.actorId },
    });
  } else {
    await pushPojaxNotification(supabase, {
      recipientId: params.targetUserId,
      actorId: params.actorId,
      type: "follow",
      title: `${params.actorName} followed you`,
      body: `Tap to view ${params.actorName}'s profile or Follow Back.`,
      targetUrl: "/messages",
      metadata: { peerUserId: params.actorId },
    });
  }
}

export async function notifyFavouriteAdded(
  supabase: SupabaseLikeClient,
  params: {
    actorId: string;
    actorName: string;
    targetUserId: string;
  }
): Promise<void> {
  if (params.actorId === params.targetUserId) return;
  await pushPojaxNotification(supabase, {
    recipientId: params.targetUserId,
    actorId: params.actorId,
    type: "favourite",
    title: `${params.actorName} added you to Favourites`,
    body: `${params.actorName} marked you as a favourite on POJAX.`,
    targetUrl: "/dashboard",
    metadata: { peerUserId: params.actorId },
  });
}

export async function notifyPostOrReelLike(
  supabase: SupabaseLikeClient,
  params: {
    actorId: string;
    actorName: string;
    postOwnerId: string;
    postId: string;
    isReel: boolean;
    postLabel?: string;
  }
): Promise<void> {
  if (!params.postOwnerId || params.actorId === params.postOwnerId) return;
  const label = params.postLabel?.trim()
    ? ` "${params.postLabel.trim().slice(0, 48)}"`
    : "";

  await pushPojaxNotification(supabase, {
    recipientId: params.postOwnerId,
    actorId: params.actorId,
    type: params.isReel ? "reel_like" : "post_like",
    title: params.isReel
      ? `${params.actorName} liked your reel${label}`
      : `${params.actorName} liked your post${label}`,
    body: params.isReel
      ? "Someone liked one of your reels on POJAX."
      : "Someone liked your post on POJAX.",
    targetUrl: params.isReel ? "/reels" : "/dashboard",
    metadata: { postId: params.postId, isReel: params.isReel },
  });
}

export async function notifyCommentReplyAndMention(
  supabase: SupabaseLikeClient,
  params: {
    actorId: string;
    actorName: string;
    commentAuthorId?: string | null;
    mentionedUserIds?: string[];
    taggedUserIds?: string[];
    targetUrl: string;
    contentId: string;
  }
): Promise<void> {
  if (params.commentAuthorId && params.commentAuthorId !== params.actorId) {
    await pushPojaxNotification(supabase, {
      recipientId: params.commentAuthorId,
      actorId: params.actorId,
      type: "comment_reply",
      title: `${params.actorName} replied to your comment.`,
      body: "Tap to view the reply on POJAX.",
      targetUrl: params.targetUrl,
      metadata: { contentId: params.contentId },
    });
  }

  const uniqueMentions = Array.from(new Set(params.mentionedUserIds ?? []));
  for (const mentionedId of uniqueMentions) {
    if (!mentionedId || mentionedId === params.actorId) continue;
    await pushPojaxNotification(supabase, {
      recipientId: mentionedId,
      actorId: params.actorId,
      type: "mention",
      title: `${params.actorName} mentioned you.`,
      body: "Tap to open the content where you were mentioned.",
      targetUrl: params.targetUrl,
      metadata: { contentId: params.contentId },
    });
  }

  const uniqueTags = Array.from(new Set(params.taggedUserIds ?? []));
  for (const taggedId of uniqueTags) {
    if (!taggedId || taggedId === params.actorId) continue;
    await pushPojaxNotification(supabase, {
      recipientId: taggedId,
      actorId: params.actorId,
      type: "tag",
      title: `${params.actorName} tagged you.`,
      body: "Tap to open the post or content where you were tagged.",
      targetUrl: params.targetUrl,
      metadata: { contentId: params.contentId },
    });
  }
}

export async function notifyGroupInvite(
  supabase: SupabaseLikeClient,
  params: {
    actorId: string;
    actorName: string;
    invitedUserId: string;
    groupId: string;
    groupName: string;
  }
): Promise<void> {
  if (!params.invitedUserId || params.actorId === params.invitedUserId) return;

  await pushPojaxNotification(supabase, {
    recipientId: params.invitedUserId,
    actorId: params.actorId,
    type: "group_invite",
    title: `${params.actorName} invited you to "${params.groupName}"`,
    body: "Open Groups to accept or decline joining this group chat.",
    targetUrl: "/messages",
    metadata: { groupId: params.groupId, groupName: params.groupName },
  });
}

export async function notifyPojaRedBadge(
  supabase: SupabaseLikeClient,
  params: {
    recipientId: string;
    stage:
      | "submitted"
      | "approved"
      | "rejected"
      | "expiring_soon"
      | "expired";
    daysRemaining?: number;
    reason?: string;
  }
): Promise<void> {
  if (!params.recipientId) return;

  if (params.stage === "submitted") {
    await pushPojaxNotification(supabase, {
      recipientId: params.recipientId,
      type: "pojared_submitted",
      title: "PojaRed Badge verification submitted",
      body: "Your verification details are queued for review by authorized verification staff.",
      targetUrl: "/profile",
      metadata: { badge: "pojared", stage: params.stage },
    });
  } else if (params.stage === "approved") {
    await pushPojaxNotification(supabase, {
      recipientId: params.recipientId,
      type: "pojared_approved",
      title: "PojaRed Badge active on your profile",
      body: "Your PojaRed badge is now displayed beside your name across POJAX.",
      targetUrl: "/profile",
      metadata: { badge: "pojared", stage: params.stage },
    });
  } else if (params.stage === "rejected") {
    await pushPojaxNotification(supabase, {
      recipientId: params.recipientId,
      type: "pojared_rejected",
      title: "PojaRed Badge verification update",
      body:
        params.reason?.trim() ||
        "Your PojaRed verification request was not approved. Review your details or appeal in your profile.",
      targetUrl: "/profile",
      metadata: { badge: "pojared", stage: params.stage },
    });
  } else if (params.stage === "expiring_soon") {
    const days = params.daysRemaining ?? 7;
    await pushPojaxNotification(supabase, {
      recipientId: params.recipientId,
      type: "pojared_expiring_soon",
      title: `PojaRed Badge expires in ${days} days`,
      body: "Renew your PojaRed Badge subscription before it expires to keep it active.",
      targetUrl: "/profile",
      metadata: { badge: "pojared", stage: params.stage, daysRemaining: days },
    });
  } else {
    await pushPojaxNotification(supabase, {
      recipientId: params.recipientId,
      type: "pojared_expired",
      title: "PojaRed Badge subscription expired",
      body: "Your PojaRed Badge has expired and been removed from your display name. Renew anytime.",
      targetUrl: "/profile",
      metadata: { badge: "pojared", stage: params.stage },
    });
  }
}

export async function notifyInformationAndPojaxUpdate(
  supabase: SupabaseLikeClient,
  params: {
    recipientId: string;
    kind: "info_update" | "pojax_update";
    title: string;
    body: string;
    targetUrl?: string;
    tag?: string;
  }
): Promise<void> {
  if (!params.recipientId) return;
  await pushPojaxNotification(supabase, {
    recipientId: params.recipientId,
    actorId: null,
    type: params.kind,
    title: params.title,
    body: params.body,
    targetUrl:
      params.targetUrl || (params.kind === "info_update" ? "/news" : "/dashboard"),
    metadata: { tag: params.tag || params.kind },
  });
}

function normalizeNotificationRow(
  row: Record<string, unknown>
): PojaxNotification | null {
  const id = String(row.id || "");
  const recipientId = String(row.recipient_id || "");
  if (!id || !recipientId) return null;

  const rawType = String(row.type || "pojax_update");
  const type: NotificationType = VALID_NOTIFICATION_TYPES.includes(
    rawType as NotificationType
  )
    ? (rawType as NotificationType)
    : "pojax_update";

  const rawMeta = row.metadata;
  const metadata =
    rawMeta && typeof rawMeta === "object" && !Array.isArray(rawMeta)
      ? (rawMeta as Record<string, unknown>)
      : {};

  return {
    id,
    recipientId,
    actorId: typeof row.actor_id === "string" ? row.actor_id : null,
    type,
    title: String(row.title || "POJAX Notification"),
    body: String(row.body || ""),
    targetUrl:
      typeof row.target_url === "string" && row.target_url.trim()
        ? row.target_url.trim()
        : "/messages",
    metadata,
    isRead: Boolean(row.is_read ?? false),
    createdAt: String(row.created_at || new Date().toISOString()),
  };
}

function formatRelativeTime(iso: string): string {
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts) || ts <= 0) return "Just now";
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
}

function getTypeBadge(type: NotificationType): string {
  switch (type) {
    case "follow":
      return "Follow";
    case "friend_unlock":
      return "Friends";
    case "favourite":
      return "Favourite";
    case "reel_like":
      return "Reel Like";
    case "post_like":
      return "Post Like";
    case "comment_like":
      return "Comment Like";
    case "comment":
      return "Comment";
    case "comment_reply":
      return "Reply";
    case "mention":
      return "Mention";
    case "tag":
      return "Tag";
    case "message":
      return "Message";
    case "group_invite":
      return "Group Invite";
    case "group_update":
      return "Group Update";
    case "pojared_submitted":
    case "pojared_approved":
    case "pojared_rejected":
    case "pojared_expiring_soon":
    case "pojared_expired":
      return "PojaRed Badge";
    case "followers_award":
      return "Followers Award";
    case "book_purchase":
      return "Book Purchase";
    case "payment_update":
      return "Wallet / Payment";
    case "allowance_update":
      return "Allowance";
    case "info_update":
      return "Information";
    case "pojax_update":
      return "POJAX Update";
    case "security_alert":
      return "Security Alert";
    case "staff_notice":
      return "Account Notice";
  }
}

export default function NotificationsCenter({
  userId,
  onAcceptGroupInvite,
  onDeclineGroupInvite,
}: {
  userId: string | null;
  onAcceptGroupInvite?: (groupId: string) => Promise<void> | void;
  onDeclineGroupInvite?: (groupId: string) => Promise<void> | void;
}) {
  const router = useRouter();
  const [supabase] = useState(() => createClient());
  const [items, setItems] = useState<PojaxNotification[]>([]);
  const [prefs, setPrefs] = useState<NotificationPreferences>(DEFAULT_PREFS);
  const [showPrefs, setShowPrefs] = useState(false);
  const [tab, setTab] = useState<
    "all" | "unread" | "pojared" | "info_updates"
  >("all");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    if (!userId) {
      setItems([]);
      setPrefs(DEFAULT_PREFS);
      setLoading(false);
      return;
    }

    let active = true;

    async function loadData() {
      setLoading(true);
      try {
        const [notifRes, prefRes] = await Promise.all([
          supabase
            .from("notifications")
            .select("*")
            .eq("recipient_id", userId)
            .order("created_at", { ascending: false })
            .limit(120),
          supabase
            .from("notification_preferences")
            .select("*")
            .eq("user_id", userId)
            .maybeSingle(),
        ]);

        if (!active) return;

        if (Array.isArray(notifRes.data)) {
          const parsed = notifRes.data
            .map((r) => normalizeNotificationRow(r as Record<string, unknown>))
            .filter((n): n is PojaxNotification => Boolean(n));
          setItems(parsed);
        }

        if (prefRes.data) {
          const p = prefRes.data as Record<string, unknown>;
          setPrefs({
            socialEnabled: Boolean(p.social_enabled ?? true),
            tagsAndMentionsEnabled: Boolean(
              p.tags_and_mentions_enabled ?? true
            ),
            messagesAndGroupsEnabled: Boolean(
              p.messages_and_groups_enabled ?? true
            ),
            pojaredBadgeEnabled: Boolean(p.pojared_badge_enabled ?? true),
            infoAndUpdatesEnabled: true,
            securityAndBillingEnabled: Boolean(
              p.security_and_billing_enabled ?? true
            ),
          });
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadData();

    const channel = supabase
      .channel(`pojax-notifications-${userId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "notifications",
          filter: `recipient_id=eq.${userId}`,
        },
        (payload) => {
          const parsed = normalizeNotificationRow(
            payload.new as Record<string, unknown>
          );
          if (!parsed) return;
          setItems((prev) => {
            if (prev.some((x) => x.id === parsed.id)) return prev;
            return [parsed, ...prev];
          });
        }
      )
      .subscribe();

    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [supabase, userId]);

  const filteredByPrefs = useMemo(
    () =>
      items.filter(
        (n) => isOfficialUpdateType(n.type) || prefs[getPreferenceCategory(n.type)]
      ),
    [items, prefs]
  );

  const unreadCount = useMemo(
    () => filteredByPrefs.filter((n) => !n.isRead).length,
    [filteredByPrefs]
  );

  const visibleItems = useMemo(() => {
    if (tab === "unread") return filteredByPrefs.filter((n) => !n.isRead);
    if (tab === "pojared") {
      return filteredByPrefs.filter(
        (n) =>
          n.type.startsWith("pojared_") || n.type === "followers_award"
      );
    }
    if (tab === "info_updates") {
      return filteredByPrefs.filter(
        (n) => n.type === "info_update" || n.type === "pojax_update"
      );
    }
    return filteredByPrefs;
  }, [filteredByPrefs, tab]);

  const markAsRead = useCallback(
    async (id: string) => {
      setItems((prev) =>
        prev.map((n) => (n.id === id ? { ...n, isRead: true } : n))
      );
      await supabase
        .from("notifications")
        .update({ is_read: true })
        .eq("id", id);
    },
    [supabase]
  );

  async function handleTogglePref(
    key: Exclude<keyof NotificationPreferences, "infoAndUpdatesEnabled">
  ) {
    if (!userId) return;
    const next: NotificationPreferences = {
      ...prefs,
      [key]: !prefs[key],
      infoAndUpdatesEnabled: true,
    };
    setPrefs(next);
    await supabase.from("notification_preferences").upsert({
      user_id: userId,
      social_enabled: next.socialEnabled,
      tags_and_mentions_enabled: next.tagsAndMentionsEnabled,
      messages_and_groups_enabled: next.messagesAndGroupsEnabled,
      pojared_badge_enabled: next.pojaredBadgeEnabled,
      info_and_updates_enabled: true,
      security_and_billing_enabled: next.securityAndBillingEnabled,
      updated_at: new Date().toISOString(),
    });
  }

  async function handleMarkAllRead() {
    if (!userId) return;
    setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
    await supabase
      .from("notifications")
      .update({ is_read: true })
      .eq("recipient_id", userId)
      .eq("is_read", false);
  }

  async function handleDeleteNotification(id: string) {
    setItems((prev) => prev.filter((n) => n.id !== id));
    await supabase.from("notifications").delete().eq("id", id);
  }

  async function handleOpenNotification(item: PojaxNotification) {
    if (!item.isRead) {
      await markAsRead(item.id);
    }
    router.push(item.targetUrl || "/messages");
  }

  return (
    <div className="mx-auto max-w-2xl space-y-3 p-4 text-xs text-white">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-black text-white">Notifications</h2>
          {unreadCount > 0 && (
            <span className="rounded-full bg-[#06b6d4] px-2 py-0.5 text-[10px] font-black text-[#050914]">
              {unreadCount} unread
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowPrefs((prev) => !prev)}
            className="rounded-lg border border-slate-700 bg-[#0b1628] px-2.5 py-1 text-[11px] font-bold text-slate-200 hover:border-[#06b6d4]"
          >
            {showPrefs ? "Hide Preferences" : "Preferences"}
          </button>
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={() => void handleMarkAllRead()}
              className="rounded-lg border border-slate-700 bg-[#0b1628] px-2.5 py-1 text-[11px] font-bold text-[#67e8f9] hover:border-[#06b6d4]"
            >
              Mark all read
            </button>
          )}
        </div>
      </div>

      {showPrefs && (
        <div className="space-y-2 rounded-2xl border border-slate-800 bg-[#0b1628] p-3.5">
          <p className="font-black text-white">Notification Preferences</p>
          {(
            [
              {
                key: "socialEnabled",
                label: "Follows, Favourites, Likes, Comments & Replies",
              },
              {
                key: "tagsAndMentionsEnabled",
                label: "Tags & Mentions",
              },
              {
                key: "messagesAndGroupsEnabled",
                label: "Messages, Group Invites & Group Updates",
              },
              {
                key: "pojaredBadgeEnabled",
                label: "PojaRed Badge & Followers Award",
              },
              {
                key: "securityAndBillingEnabled",
                label: "Security Alerts, Allowances, Purchases & Payments",
              },
            ] as const
          ).map((row) => (
            <label
              key={row.key}
              className="flex cursor-pointer items-center justify-between gap-3 rounded-xl bg-[#050914]/70 px-3 py-2 text-[11px]"
            >
              <span className="text-slate-200">{row.label}</span>
              <input
                type="checkbox"
                checked={prefs[row.key]}
                onChange={() => void handleTogglePref(row.key)}
                className="h-4 w-4 accent-[#06b6d4]"
              />
            </label>
          ))}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {(
          [
            { key: "all", label: "All" },
            { key: "unread", label: `Unread (${unreadCount})` },
            { key: "pojared", label: "PojaRed Badge" },
            { key: "info_updates", label: "Info & Updates" },
          ] as const
        ).map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className={`rounded-full px-3 py-1 text-[11px] font-bold transition ${
              tab === t.key
                ? "bg-[#06b6d4] text-[#050914]"
                : "border border-slate-700 bg-[#0b1628] text-slate-300 hover:border-[#06b6d4]"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <p className="py-8 text-center text-[#94a3b8]">
          Loading notifications...
        </p>
      ) : visibleItems.length === 0 ? (
        <p className="rounded-2xl border border-slate-800 bg-[#0b1628] p-6 text-center text-[#94a3b8]">
          No notifications match this view yet.
        </p>
      ) : (
        <div className="space-y-2">
          {visibleItems.map((item) => {
            const groupId =
              typeof item.metadata.groupId === "string"
                ? item.metadata.groupId
                : null;
            const isGroupInvite = item.type === "group_invite" && Boolean(groupId);

            return (
              <div
                key={item.id}
                className={`space-y-2 rounded-2xl border p-3.5 transition ${
                  item.isRead
                    ? "border-slate-800 bg-[#0b1628]/80"
                    : "border-[#06b6d4]/50 bg-[#0b1628]"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => void handleOpenNotification(item)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="flex items-center gap-2">
                      <span className="rounded-full bg-[#050914] px-2 py-0.5 text-[10px] font-black text-[#67e8f9]">
                        {getTypeBadge(item.type)}
                      </span>
                      <span className="text-[10px] text-[#94a3b8]">
                        {formatRelativeTime(item.createdAt)}
                      </span>
                      {!item.isRead && (
                        <span className="h-2 w-2 rounded-full bg-[#06b6d4]" />
                      )}
                    </div>
                    <p className="mt-1.5 font-black text-white">{item.title}</p>
                    {item.body && (
                      <p className="mt-0.5 text-[11px] text-[#94a3b8]">
                        {item.body}
                      </p>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleDeleteNotification(item.id)}
                    aria-label="Remove notification"
                    className="rounded-lg px-2 py-1 text-[11px] font-bold text-slate-400 hover:bg-[#050914] hover:text-rose-300"
                  >
                    ×
                  </button>
                </div>

                {isGroupInvite && groupId && (
                  <div className="flex gap-2 pt-1">
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={async () => {
                        setBusyId(item.id);
                        try {
                          await onAcceptGroupInvite?.(groupId);
                          await markAsRead(item.id);
                        } finally {
                          setBusyId(null);
                        }
                      }}
                      className="rounded-xl bg-[#06b6d4] px-3 py-1.5 text-[11px] font-black text-[#050914] disabled:opacity-50"
                    >
                      Accept Invite
                    </button>
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={async () => {
                        setBusyId(item.id);
                        try {
                          await onDeclineGroupInvite?.(groupId);
                          await markAsRead(item.id);
                        } finally {
                          setBusyId(null);
                        }
                      }}
                      className="rounded-xl border border-slate-700 bg-[#050914] px-3 py-1.5 text-[11px] font-bold text-slate-300 disabled:opacity-50"
                    >
                      Decline
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}