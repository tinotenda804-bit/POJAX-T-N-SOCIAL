"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase";
import {
  type NotificationPreferences,
  type NotificationType,
  type PojaxNotification,
  notifyFavouriteAdded,
  notifyFollowEvent,
  notifyGroupInvite,
  notifyInformationAndPojaxUpdate,
  notifyPojaRedBadge,
  notifyPostOrReelLike,
  pushPojaxNotification,
} from "@/components/notifications/NotificationsCenter";

export {
  notifyFavouriteAdded,
  notifyFollowEvent,
  notifyGroupInvite,
  notifyInformationAndPojaxUpdate,
  notifyPojaRedBadge,
  notifyPostOrReelLike,
  pushPojaxNotification,
  type NotificationPreferences,
  type NotificationType,
  type PojaxNotification,
};

type ExtendedNotificationType = NotificationType | "tag";

type ExtendedNotificationPreferences = NotificationPreferences & {
  tagsAndMentionsEnabled: boolean;
};

type LocalNotificationItem = Omit<PojaxNotification, "type"> & {
  type: ExtendedNotificationType;
};

type LegacyLocalItem = {
  id: string;
  title: string;
  detail: string;
  read: boolean;
  createdAt: string;
  type?: ExtendedNotificationType;
  targetUrl?: string;
  metadata?: Record<string, unknown>;
};

const NOTIF_STORAGE_KEY = "pojax_local_notifications";
const PREFS_STORAGE_KEY = "pojax_notification_preferences";

const DEFAULT_PREFS: ExtendedNotificationPreferences = {
  socialEnabled: true,
  tagsAndMentionsEnabled: true,
  messagesAndGroupsEnabled: true,
  pojaredBadgeEnabled: true,
  infoAndUpdatesEnabled: true,
  securityAndBillingEnabled: true,
};

const VALID_TYPES: ExtendedNotificationType[] = [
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

function isMandatoryOfficialUpdate(type: ExtendedNotificationType): boolean {
  return type === "info_update" || type === "pojax_update";
}

function getPreferenceCategory(
  type: ExtendedNotificationType
): Exclude<keyof ExtendedNotificationPreferences, "infoAndUpdatesEnabled"> {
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
    case "book_purchase":
    case "payment_update":
    case "allowance_update":
    case "security_alert":
    case "staff_notice":
    case "info_update":
    case "pojax_update":
      return "securityAndBillingEnabled";
  }
}

function getBadgeLabel(type: ExtendedNotificationType): string {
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

function formatTimeLabel(isoOrClock: string): string {
  const ts = Date.parse(isoOrClock);
  if (!Number.isFinite(ts)) return isoOrClock || "Just now";
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
}

function normalizeDbRow(
  row: Record<string, unknown>,
  fallbackUserId: string
): LocalNotificationItem | null {
  const id = String(row.id || "");
  if (!id) return null;
  const rawType = String(row.type || "pojax_update");
  const type: ExtendedNotificationType = VALID_TYPES.includes(
    rawType as ExtendedNotificationType
  )
    ? (rawType as ExtendedNotificationType)
    : "pojax_update";

  const rawMeta = row.metadata;
  const metadata =
    rawMeta && typeof rawMeta === "object" && !Array.isArray(rawMeta)
      ? (rawMeta as Record<string, unknown>)
      : {};

  return {
    id,
    recipientId: String(row.recipient_id || fallbackUserId),
    actorId: typeof row.actor_id === "string" ? row.actor_id : null,
    type,
    title: String(row.title || "POJAX Notification"),
    body: String(row.body || ""),
    targetUrl:
      typeof row.target_url === "string" && row.target_url.trim()
        ? row.target_url.trim()
        : "/notifications",
    metadata,
    isRead: Boolean(row.is_read ?? false),
    createdAt: String(row.created_at || new Date().toISOString()),
  };
}

function readLocalFallback(): LocalNotificationItem[] {
  try {
    const raw = localStorage.getItem(NOTIF_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as LegacyLocalItem[];
    if (!Array.isArray(parsed)) return [];
    return parsed.map((entry) => {
      const candidateType =
        entry.type && VALID_TYPES.includes(entry.type)
          ? entry.type
          : "pojax_update";
      return {
        id: String(entry.id || `${Date.now()}`),
        recipientId: "local",
        actorId: null,
        type: candidateType,
        title: String(entry.title || "POJAX Alert"),
        body: String(entry.detail || "Saved in your POJAX activity log"),
        targetUrl:
          typeof entry.targetUrl === "string" && entry.targetUrl.trim()
            ? entry.targetUrl.trim()
            : "/notifications",
        metadata:
          entry.metadata && typeof entry.metadata === "object"
            ? entry.metadata
            : {},
        isRead: Boolean(entry.read),
        createdAt: String(entry.createdAt || "Just now"),
      };
    });
  } catch {
    return [];
  }
}

function writeLocalFallback(next: LocalNotificationItem[]) {
  try {
    const serialized: LegacyLocalItem[] = next.map((n) => ({
      id: n.id,
      title: n.title,
      detail: n.body,
      read: n.isRead,
      createdAt: n.createdAt,
      type: n.type,
      targetUrl: n.targetUrl,
      metadata: n.metadata,
    }));
    localStorage.setItem(NOTIF_STORAGE_KEY, JSON.stringify(serialized));
  } catch {
    // Ignore storage errors
  }
}

function readLocalPrefs(): ExtendedNotificationPreferences {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_PREFS;
    const p = JSON.parse(raw) as Partial<ExtendedNotificationPreferences>;
    return {
      socialEnabled: Boolean(p.socialEnabled ?? true),
      tagsAndMentionsEnabled: Boolean(p.tagsAndMentionsEnabled ?? true),
      messagesAndGroupsEnabled: Boolean(p.messagesAndGroupsEnabled ?? true),
      pojaredBadgeEnabled: Boolean(p.pojaredBadgeEnabled ?? true),
      infoAndUpdatesEnabled: true,
      securityAndBillingEnabled: Boolean(p.securityAndBillingEnabled ?? true),
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export default function NotificationsPage() {
  const router = useRouter();
  const [supabase] = useState(() => createClient());
  const [userId, setUserId] = useState<string | null>(null);
  const [items, setItems] = useState<LocalNotificationItem[]>([]);
  const [prefs, setPrefs] =
    useState<ExtendedNotificationPreferences>(DEFAULT_PREFS);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function initSessionAndData() {
      const localItems = readLocalFallback();
      const localPrefs = readLocalPrefs();
      if (active) {
        setItems(localItems);
        setPrefs(localPrefs);
      }

      try {
        const { data: userRes } = await supabase.auth.getUser();
        const uid = userRes.user?.id ?? null;
        if (!active) return;
        setUserId(uid);

        if (!uid) return;

        const [notifRes, prefRes] = await Promise.all([
          supabase
            .from("notifications")
            .select("*")
            .eq("recipient_id", uid)
            .order("created_at", { ascending: false })
            .limit(120),
          supabase
            .from("notification_preferences")
            .select("*")
            .eq("user_id", uid)
            .maybeSingle(),
        ]);

        if (!active) return;

        if (Array.isArray(notifRes.data)) {
          const dbItems = notifRes.data
            .map((r) => normalizeDbRow(r as Record<string, unknown>, uid))
            .filter((n): n is LocalNotificationItem => Boolean(n));

          const mergedMap = new Map<string, LocalNotificationItem>();
          for (const n of dbItems) mergedMap.set(n.id, n);
          for (const loc of localItems) {
            if (!mergedMap.has(loc.id)) mergedMap.set(loc.id, loc);
          }
          setItems(Array.from(mergedMap.values()));
        }

        if (prefRes.data) {
          const p = prefRes.data as Record<string, unknown>;
          const hydrated: ExtendedNotificationPreferences = {
            socialEnabled: Boolean(p.social_enabled ?? localPrefs.socialEnabled),
            tagsAndMentionsEnabled: Boolean(
              p.tags_and_mentions_enabled ?? localPrefs.tagsAndMentionsEnabled
            ),
            messagesAndGroupsEnabled: Boolean(
              p.messages_and_groups_enabled ?? localPrefs.messagesAndGroupsEnabled
            ),
            pojaredBadgeEnabled: Boolean(
              p.pojared_badge_enabled ?? localPrefs.pojaredBadgeEnabled
            ),
            infoAndUpdatesEnabled: true,
            securityAndBillingEnabled: Boolean(
              p.security_and_billing_enabled ??
                localPrefs.securityAndBillingEnabled
            ),
          };
          setPrefs(hydrated);
        }
      } catch {
        // Keep local items if Supabase fetch is unavailable
      }
    }

    void initSessionAndData();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (active) {
        setUserId(session?.user?.id ?? null);
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [supabase]);

  useEffect(() => {
    if (!userId) return;

    const channel = supabase
      .channel(`pojax-notifications-page-${userId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "notifications",
          filter: `recipient_id=eq.${userId}`,
        },
        (payload) => {
          const parsed = normalizeDbRow(
            payload.new as Record<string, unknown>,
            userId
          );
          if (!parsed) return;
          setItems((prev) => {
            if (prev.some((x) => x.id === parsed.id)) return prev;
            const next = [parsed, ...prev];
            writeLocalFallback(next);
            return next;
          });
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [supabase, userId]);

  const visibleItems = useMemo(
    () =>
      items.filter(
        (n) =>
          isMandatoryOfficialUpdate(n.type) || prefs[getPreferenceCategory(n.type)]
      ),
    [items, prefs]
  );

  const saveAndSync = useCallback(async (next: LocalNotificationItem[]) => {
    setItems(next);
    writeLocalFallback(next);
  }, []);

  async function setItemReadState(id: string, nextRead: boolean) {
    const next = items.map((item) =>
      item.id === id ? { ...item, isRead: nextRead } : item
    );
    await saveAndSync(next);
    if (userId) {
      await supabase
        .from("notifications")
        .update({ is_read: nextRead })
        .eq("id", id);
    }
  }

  async function handleOpenItem(item: LocalNotificationItem) {
    if (!item.isRead) {
      await setItemReadState(item.id, true);
    }
    router.push(item.targetUrl || "/notifications");
  }

  async function handleAcceptInvite(groupId: string) {
    if (!userId || !groupId) return;
    await supabase.from("chat_group_members").upsert(
      {
        group_id: groupId,
        user_id: userId,
        role: "member",
      },
      { onConflict: "group_id,user_id" }
    );
  }

  async function handleDeclineInvite(groupId: string) {
    if (!userId || !groupId) return;
    await supabase
      .from("chat_group_members")
      .delete()
      .eq("group_id", groupId)
      .eq("user_id", userId);
  }

  function handleBack() {
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back();
    } else {
      router.push("/dashboard");
    }
  }

  return (
    <main className="min-h-screen bg-[#050914] px-4 py-6 text-white">
      <div className="mx-auto max-w-2xl space-y-4">
        <header className="flex items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-[#0b1628] px-4 py-3.5">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleBack}
              aria-label="Back"
              title="Back"
              className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-700 bg-[#050914] text-base font-bold text-slate-200 transition hover:border-[#06b6d4] hover:text-white"
            >
              &lt;
            </button>
            <h1 className="text-base font-black tracking-wide text-white">
              NOTIFICATIONS
            </h1>
          </div>

          <button
            type="button"
            onClick={() => router.push("/notifications/preferences")}
            className="rounded-full border border-slate-700 bg-[#050914] px-3.5 py-1.5 text-xs font-bold text-slate-200 transition hover:border-[#06b6d4]"
          >
            Preferences
          </button>
        </header>

        <section className="space-y-3">
          {visibleItems.length === 0 ? (
            <div className="rounded-2xl border border-slate-800 bg-[#0b1628] p-6 text-center text-sm text-slate-400">
              No notifications yet.
            </div>
          ) : (
            visibleItems.map((item) => {
              const groupId =
                typeof item.metadata.groupId === "string"
                  ? item.metadata.groupId
                  : null;
              const isGroupInvite =
                item.type === "group_invite" && Boolean(groupId);

              return (
                <div
                  key={item.id}
                  className={`space-y-2.5 rounded-2xl border p-4 ${
                    item.isRead
                      ? "border-slate-800/80 bg-[#0b1628]/70"
                      : "border-[#06b6d4]/50 bg-[#0b1628]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => void handleOpenItem(item)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="flex items-center gap-2">
                        <span className="rounded-full bg-[#050914] px-2.5 py-0.5 text-[10px] font-black text-[#67e8f9]">
                          {getBadgeLabel(item.type)}
                        </span>
                        <span className="text-xs text-slate-400">
                          {formatTimeLabel(item.createdAt)}
                        </span>
                      </div>
                      <p className="mt-1 text-sm font-bold text-white">
                        {item.title}
                      </p>
                      <p className="text-xs text-slate-400">
                        {item.body || "POJAX activity"}
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        void setItemReadState(item.id, !item.isRead)
                      }
                      className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-bold text-slate-200 hover:border-[#06b6d4]"
                    >
                      {item.isRead ? "Mark Unread" : "Mark Read"}
                    </button>
                  </div>

                  {isGroupInvite && groupId && userId && (
                    <div className="flex gap-2 pt-1">
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={async () => {
                          setBusyId(item.id);
                          try {
                            await handleAcceptInvite(groupId);
                            await setItemReadState(item.id, true);
                          } finally {
                            setBusyId(null);
                          }
                        }}
                        className="rounded-xl bg-[#06b6d4] px-3.5 py-1.5 text-xs font-black text-[#050914] disabled:opacity-50"
                      >
                        Accept Invite
                      </button>
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={async () => {
                          setBusyId(item.id);
                          try {
                            await handleDeclineInvite(groupId);
                            await setItemReadState(item.id, true);
                          } finally {
                            setBusyId(null);
                          }
                        }}
                        className="rounded-xl border border-slate-700 bg-[#050914] px-3.5 py-1.5 text-xs font-bold text-slate-300 disabled:opacity-50"
                      >
                        Decline
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </section>
      </div>
    </main>
  );
}