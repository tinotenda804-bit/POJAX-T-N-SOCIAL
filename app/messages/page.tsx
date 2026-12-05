"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase";
import AvatarCircle from "@/components/pojax/AvatarCircle";
import ConfirmDeleteModal from "@/components/pojax/ConfirmDeleteModal";
import PojaxNavBar from "@/components/pojax/PojaxNavBar";
import MediaCallComposer, {
  OutgoingMessageDraft,
} from "@/components/messages/MediaCallComposer";
import { Coordinates } from "@/lib/pojaxLocation";
import { MessagePrivacyMode } from "@/components/settings/MessagePrivacyBar";

type UserThread = {
  userId: string;
  name: string;
  handle: string;
  avatarUrl: string | null;
  isPrivate: boolean;
  messagePrivacy: MessagePrivacyMode;
  isOnline: boolean;
  lastActiveAt: number;
  unreadCount: number;
  starred: boolean;
  allowsDistance: boolean;
  coords: Coordinates | null;
  previewText: string;
};

type PersistedChatMessage = {
  id: string;
  senderId: string;
  recipientId: string;
  sender: "me" | "them";
  text: string;
  attachmentLabel?: string;
  voiceNoteLabel?: string;
  mediaUrl?: string | null;
  storagePath?: string | null;
  mapUrl?: string;
  staticMapUrl?: string | null;
  timeLabel: string;
};

type FilterMode = "all" | "unread" | "starred";

const STORAGE_BUCKET = "message-media";
const SIGNED_URL_TTL_SECONDS = 900;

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

function sanitizeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_");
}

function formatRealtimePresence(
  isOnline: boolean,
  lastActiveAt: number,
  nowMs: number
): string {
  if (isOnline) return "Active now";
  if (!nowMs || !lastActiveAt) return "Offline";
  const diffMinutes = Math.max(
    1,
    Math.floor((nowMs - lastActiveAt) / 60000)
  );
  if (diffMinutes < 60) return `${diffMinutes}m`;
  const hours = Math.floor(diffMinutes / 60);
  return `${hours}h`;
}

function normalizeMessageRow(
  row: Record<string, unknown>,
  authedId: string,
  fallbackId: string
): PersistedChatMessage {
  const senderId = String(
    row.sender_id || row.from_user_id || row.user_id || ""
  );
  const recipientId = String(
    row.recipient_id || row.receiver_id || row.to_user_id || ""
  );
  const body = String(row.body || row.content || row.message || row.text || "");

  const rawFileName =
    typeof row.file_name === "string" && row.file_name.trim()
      ? row.file_name.trim()
      : undefined;
  const rawFileKind =
    typeof row.file_kind === "string" && row.file_kind.trim()
      ? row.file_kind.trim()
      : "File";
  const rawFileSize =
    typeof row.file_size_label === "string" && row.file_size_label.trim()
      ? row.file_size_label.trim()
      : "";

  const attachmentLabel = rawFileName
    ? `${rawFileKind}: ${rawFileName}${rawFileSize ? ` (${rawFileSize})` : ""}`
    : undefined;

  const rawVnSeconds =
    typeof row.voice_note_seconds === "number"
      ? row.voice_note_seconds
      : typeof row.voice_note_seconds === "string" &&
        row.voice_note_seconds.trim()
      ? Number(row.voice_note_seconds)
      : undefined;

  const voiceNoteLabel =
    typeof rawVnSeconds === "number" &&
    Number.isFinite(rawVnSeconds) &&
    rawVnSeconds > 0
      ? `Voice Note (${rawVnSeconds}s / 59s max)`
      : undefined;

  const storagePath =
    typeof row.storage_path === "string" && row.storage_path.trim()
      ? row.storage_path.trim()
      : null;

  const mapUrl =
    typeof row.map_url === "string" && row.map_url.trim()
      ? row.map_url.trim()
      : undefined;

  const staticMapUrl =
    typeof row.static_map_url === "string" && row.static_map_url.trim()
      ? row.static_map_url.trim()
      : null;

  const createdRaw = String(row.created_at || "");
  const timeLabel = createdRaw
    ? new Date(createdRaw).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      })
    : "Now";

  return {
    id: String(row.id || fallbackId),
    senderId,
    recipientId,
    sender: senderId === authedId ? "me" : "them",
    text: body,
    attachmentLabel,
    voiceNoteLabel,
    mediaUrl: null,
    storagePath,
    mapUrl,
    staticMapUrl,
    timeLabel,
  };
}

function buildPreviewFromMessage(msg: PersistedChatMessage): string {
  return (
    msg.voiceNoteLabel ||
    msg.attachmentLabel ||
    (msg.mapUrl ? "Shared a map location" : "") ||
    msg.text ||
    "New chat or conversation"
  );
}

export default function MessagesPage() {
  const [supabase] = useState(() => createClient());
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [connectedUserIds, setConnectedUserIds] = useState<Set<string>>(
    () => new Set()
  );
  const [threads, setThreads] = useState<UserThread[]>([]);
  const [activeUserId, setActiveUserId] = useState<string | null>(null);
  const [messages, setMessages] = useState<PersistedChatMessage[]>([]);
  const [filterMode, setFilterMode] = useState<FilterMode>("all");
  const [nowMs, setNowMs] = useState<number>(0);

  const [loadingUsers, setLoadingUsers] = useState(true);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  const [newMsgOpen, setNewMsgOpen] = useState(false);
  const [newMsgQuery, setNewMsgQuery] = useState("");

  const createSignedUrlForPath = useCallback(
    async (storagePath: string): Promise<string | null> => {
      const { data, error } = await supabase.storage
        .from(STORAGE_BUCKET)
        .createSignedUrl(storagePath, SIGNED_URL_TTL_SECONDS);
      if (error || !data?.signedUrl) return null;
      return data.signedUrl;
    },
    [supabase]
  );

  const attachSignedUrlsToMessages = useCallback(
    async (items: PersistedChatMessage[]): Promise<PersistedChatMessage[]> => {
      const paths = Array.from(
        new Set(
          items
            .map((m) => m.storagePath)
            .filter((p): p is string => Boolean(p && p.trim()))
        )
      );

      if (paths.length === 0) return items;

      const { data, error } = await supabase.storage
        .from(STORAGE_BUCKET)
        .createSignedUrls(paths, SIGNED_URL_TTL_SECONDS);

      if (error || !Array.isArray(data)) return items;

      const urlMap = new Map<string, string>();
      for (const entry of data) {
        if (entry?.path && entry?.signedUrl) {
          urlMap.set(entry.path, entry.signedUrl);
        }
      }

      return items.map((m) =>
        m.storagePath && urlMap.has(m.storagePath)
          ? { ...m, mediaUrl: urlMap.get(m.storagePath) || null }
          : m
      );
    },
    [supabase]
  );

  useEffect(() => {
    setNowMs(Date.now());
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 30000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    let active = true;

    async function loadUsersAndMessages() {
      setLoadingUsers(true);

      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();

        if (!active) return;
        const authedId = user?.id ?? null;
        setCurrentUserId(authedId);

        if (authedId) {
          const { data: followRows } = await supabase
            .from("follows")
            .select("follower_id, following_id")
            .or(`follower_id.eq.${authedId},following_id.eq.${authedId}`);

          if (active && Array.isArray(followRows)) {
            const linked = new Set<string>();
            for (const f of followRows) {
              const row = f as Record<string, unknown>;
              const follower = String(row.follower_id || "");
              const following = String(row.following_id || "");
              if (follower && follower !== authedId) linked.add(follower);
              if (following && following !== authedId) linked.add(following);
            }
            setConnectedUserIds(linked);
          }
        }

        const { data: profileRows, error: profErr } = await supabase
          .from("member_public_profiles")
          .select("*")
          .limit(60);

        if (!active || profErr) {
          setLoadingUsers(false);
          return;
        }

        const baseNow = Date.now();
        const mappedUsers: UserThread[] = (profileRows || [])
          .map((row, idx) => {
            const r = row as Record<string, unknown>;
            const uid = String(r.user_id || r.id || "").trim();
            const isPrivate = Boolean(r.is_private);
            const rawUsername = String(r.username || "")
              .trim()
              .replace(/^@+/, "");
            const realName = String(
              r.full_name || r.display_name || r.name || rawUsername || "User"
            ).trim();
            const rawAvatar =
              typeof r.avatar_url === "string" && r.avatar_url.trim()
                ? r.avatar_url.trim()
                : null;

            return {
              userId: uid,
              name: isPrivate ? "Private Account" : realName,
              handle: isPrivate
                ? "@private"
                : rawUsername
                ? `@${rawUsername}`
                : "@user",
              avatarUrl: isPrivate ? null : rawAvatar,
              isPrivate,
              messagePrivacy: parsePrivacyMode(r.message_privacy),
              isOnline: idx % 2 === 0,
              lastActiveAt: baseNow - (idx + 1) * 6 * 60000,
              unreadCount: 0,
              starred: false,
              allowsDistance: !isPrivate,
              coords: null,
              previewText: "New chat or conversation",
            };
          })
          .filter((u) => Boolean(u.userId) && u.userId !== authedId);

        setThreads(mappedUsers);
        if (mappedUsers.length > 0) {
          setActiveUserId((prev) => prev || mappedUsers[0].userId);
        }

        if (authedId) {
          const { data: msgRows, error: msgErr } = await supabase
            .from("messages")
            .select("*")
            .order("created_at", { ascending: true })
            .limit(100);

          if (!active || msgErr || !Array.isArray(msgRows)) return;

          const parsed: PersistedChatMessage[] = msgRows
            .map((row, i) =>
              normalizeMessageRow(
                row as Record<string, unknown>,
                authedId,
                `db-msg-${i}`
              )
            )
            .filter(
              (m) =>
                Boolean(m.id) &&
                (m.senderId === authedId || m.recipientId === authedId)
            );

          const withSignedUrls = await attachSignedUrlsToMessages(parsed);
          if (!active) return;

          setMessages(withSignedUrls);

          setThreads((prev) =>
            prev.map((t) => {
              const threadMsgs = withSignedUrls.filter(
                (m) =>
                  (m.senderId === authedId && m.recipientId === t.userId) ||
                  (m.senderId === t.userId && m.recipientId === authedId)
              );
              const latest = threadMsgs[threadMsgs.length - 1];
              return latest
                ? { ...t, previewText: buildPreviewFromMessage(latest) }
                : t;
            })
          );
        }
      } finally {
        if (active) {
          setLoadingUsers(false);
        }
      }
    }

    void loadUsersAndMessages();
    return () => {
      active = false;
    };
  }, [supabase, attachSignedUrlsToMessages]);

  useEffect(() => {
    if (!currentUserId) return;

    const channel = supabase
      .channel(`pojax-messages-${currentUserId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
          filter: `recipient_id=eq.${currentUserId}`,
        },
        async (payload) => {
          const row = payload.new as Record<string, unknown>;
          const normalized = normalizeMessageRow(
            row,
            currentUserId,
            `rt-${Date.now()}`
          );

          if (
            !normalized.id ||
            !normalized.senderId ||
            normalized.recipientId !== currentUserId
          ) {
            return;
          }

          const signedUrl = normalized.storagePath
            ? await createSignedUrlForPath(normalized.storagePath)
            : null;
          const hydrated: PersistedChatMessage = {
            ...normalized,
            mediaUrl: signedUrl,
          };

          const createdRaw = String(row.created_at || "");
          const createdMs = createdRaw
            ? new Date(createdRaw).getTime()
            : Date.now();

          setMessages((prev) => {
            if (prev.some((m) => m.id === hydrated.id)) return prev;
            return [...prev, hydrated];
          });

          setThreads((prev) =>
            prev.map((t) => {
              if (t.userId !== hydrated.senderId) return t;
              const isCurrentlyOpen = activeUserId === hydrated.senderId;
              return {
                ...t,
                isOnline: true,
                lastActiveAt: createdMs,
                previewText: buildPreviewFromMessage(hydrated),
                unreadCount: isCurrentlyOpen ? 0 : t.unreadCount + 1,
              };
            })
          );
        }
      )
      .on(
        "postgres_changes",
        {
          event: "DELETE",
          schema: "public",
          table: "messages",
        },
        (payload) => {
          const oldRow = payload.old as Record<string, unknown>;
          const deletedId = String(oldRow.id || "");
          if (!deletedId) return;

          setMessages((prev) => prev.filter((m) => m.id !== deletedId));
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [supabase, currentUserId, activeUserId, createSignedUrlForPath]);

  const activeThread = useMemo(
    () => threads.find((t) => t.userId === activeUserId) || null,
    [threads, activeUserId]
  );

  const visibleThreads = useMemo(() => {
    if (filterMode === "unread") {
      return threads.filter((t) => t.unreadCount > 0);
    }
    if (filterMode === "starred") {
      return threads.filter((t) => t.starred);
    }
    return threads;
  }, [threads, filterMode]);

  const totalUnread = useMemo(
    () => threads.reduce((sum, t) => sum + t.unreadCount, 0),
    [threads]
  );

  const starredCount = useMemo(
    () => threads.filter((t) => t.starred).length,
    [threads]
  );

  const threadMessages = useMemo(() => {
    if (!activeThread) return [];
    return messages.filter(
      (m) =>
        (m.senderId === currentUserId &&
          m.recipientId === activeThread.userId) ||
        (m.senderId === activeThread.userId &&
          m.recipientId === currentUserId) ||
        (m.sender === "me" && m.recipientId === activeThread.userId)
    );
  }, [messages, activeThread, currentUserId]);

  const blockedReason = useMemo(() => {
    if (!currentUserId) {
      return "Sign in to send messages on POJAX.";
    }
    if (!activeThread) {
      return "Select a person from the list or use + to start a new chat.";
    }
    if (activeThread.messagePrivacy === "nobody") {
      return `${activeThread.name} has disabled incoming messages.`;
    }
    if (
      activeThread.messagePrivacy === "followers_or_following" &&
      !connectedUserIds.has(activeThread.userId)
    ) {
      return `${activeThread.name} only accepts messages from followers or people they follow.`;
    }
    return null;
  }, [currentUserId, activeThread, connectedUserIds]);

  function selectThread(userId: string) {
    setActiveUserId(userId);
    setThreads((prev) =>
      prev.map((t) => (t.userId === userId ? { ...t, unreadCount: 0 } : t))
    );
  }

  function toggleStar(userId: string) {
    setThreads((prev) =>
      prev.map((t) =>
        t.userId === userId ? { ...t, starred: !t.starred } : t
      )
    );
  }

  function handleLocationCaptured(coords: Coordinates) {
    if (!activeThread) return;
    setThreads((prev) =>
      prev.map((t) =>
        t.userId === activeThread.userId ? { ...t, coords } : t
      )
    );
  }

  async function refreshMessageSignedUrl(msg: PersistedChatMessage) {
    if (!msg.storagePath) return;
    const freshUrl = await createSignedUrlForPath(msg.storagePath);
    if (!freshUrl) return;
    setMessages((prev) =>
      prev.map((m) => (m.id === msg.id ? { ...m, mediaUrl: freshUrl } : m))
    );
  }

  async function uploadDraftMedia(
    userId: string,
    draft: OutgoingMessageDraft,
    sentAt: number
  ): Promise<{ storagePath: string | null; mediaUrl: string | null }> {
    if (draft.fileBlob) {
      const safeName = sanitizeFileName(draft.fileBlob.name || "attachment");
      const path = `${userId}/files/${sentAt}-${safeName}`;
      const { error } = await supabase.storage
        .from(STORAGE_BUCKET)
        .upload(path, draft.fileBlob, {
          contentType: draft.fileBlob.type || "application/octet-stream",
          upsert: false,
        });

      if (!error) {
        const signedUrl = await createSignedUrlForPath(path);
        return {
          storagePath: path,
          mediaUrl: signedUrl,
        };
      }
    }

    if (draft.voiceNoteBlob) {
      const mime =
        draft.voiceNoteMimeType || draft.voiceNoteBlob.type || "audio/webm";
      const ext = mime.includes("mp4")
        ? "mp4"
        : mime.includes("ogg")
        ? "ogg"
        : "webm";
      const path = `${userId}/voice-notes/${sentAt}-vn.${ext}`;
      const { error } = await supabase.storage
        .from(STORAGE_BUCKET)
        .upload(path, draft.voiceNoteBlob, {
          contentType: mime,
          upsert: false,
        });

      if (!error) {
        const signedUrl = await createSignedUrlForPath(path);
        return {
          storagePath: path,
          mediaUrl: signedUrl,
        };
      }
    }

    return { storagePath: null, mediaUrl: null };
  }

  async function handleSendMessage(draft: OutgoingMessageDraft) {
    if (!activeThread || !currentUserId || blockedReason) return;

    const sentAt = Date.now();
    const timeLabel = new Date(sentAt).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });

    const localId = `msg-${sentAt}`;
    const voiceNoteLabel =
      draft.voiceNoteSeconds !== undefined
        ? `Voice Note (${draft.voiceNoteSeconds}s / 59s max)`
        : undefined;
    const attachmentLabel = draft.fileName
      ? `${draft.fileKind || "File"}: ${draft.fileName} (${
          draft.fileSizeLabel || ""
        })`
      : undefined;

    const hasMediaToUpload = Boolean(draft.fileBlob || draft.voiceNoteBlob);
    if (hasMediaToUpload) {
      setUploadingMedia(true);
    }

    let uploaded: { storagePath: string | null; mediaUrl: string | null } = {
      storagePath: null,
      mediaUrl: null,
    };

    try {
      uploaded = await uploadDraftMedia(currentUserId, draft, sentAt);
    } finally {
      if (hasMediaToUpload) {
        setUploadingMedia(false);
      }
    }

    const newMsg: PersistedChatMessage = {
      id: localId,
      senderId: currentUserId,
      recipientId: activeThread.userId,
      sender: "me",
      text: draft.text,
      attachmentLabel,
      voiceNoteLabel,
      mediaUrl: uploaded.mediaUrl,
      storagePath: uploaded.storagePath,
      mapUrl: draft.mapUrl,
      staticMapUrl: draft.staticMapUrl,
      timeLabel,
    };

    setMessages((prev) => [...prev, newMsg]);
    setThreads((prev) =>
      prev.map((t) =>
        t.userId === activeThread.userId
          ? {
              ...t,
              lastActiveAt: sentAt,
              previewText: buildPreviewFromMessage(newMsg),
            }
          : t
      )
    );

    const hasAnyPayload =
      Boolean(draft.text.trim()) ||
      Boolean(draft.fileName) ||
      draft.voiceNoteSeconds !== undefined ||
      Boolean(draft.mapUrl);

    if (hasAnyPayload) {
      const { data: inserted } = await supabase
        .from("messages")
        .insert({
          sender_id: currentUserId,
          recipient_id: activeThread.userId,
          body: draft.text.trim() || null,
          file_name: draft.fileName ?? null,
          file_size_label: draft.fileSizeLabel ?? null,
          file_kind: draft.fileKind ?? null,
          voice_note_seconds: draft.voiceNoteSeconds ?? null,
          storage_path: uploaded.storagePath,
          media_url: null,
          map_url: draft.mapUrl ?? null,
          static_map_url: draft.staticMapUrl ?? null,
        })
        .select("id")
        .single();

      if (inserted && typeof inserted.id === "string") {
        setMessages((prev) =>
          prev.map((m) => (m.id === localId ? { ...m, id: inserted.id } : m))
        );
      }
    }
  }

  async function handleConfirmDeleteYes() {
    if (!pendingDeleteId) return;
    const targetId = pendingDeleteId;
    const targetMsg = messages.find((m) => m.id === targetId);
    setPendingDeleteId(null);
    setMessages((prev) => prev.filter((m) => m.id !== targetId));

    if (targetMsg?.storagePath) {
      await supabase.storage
        .from(STORAGE_BUCKET)
        .remove([targetMsg.storagePath]);
    }

    if (!targetId.startsWith("msg-")) {
      await supabase.from("messages").delete().eq("id", targetId);
    }
  }

  const newChatMatches = useMemo(() => {
    const q = newMsgQuery.trim().toLowerCase().replace(/^@+/, "");
    if (!q) return threads;
    return threads.filter((t) => {
      const nameParts = t.name.toLowerCase().split(/\s+/);
      return (
        nameParts.some((part) => part.startsWith(q)) ||
        t.name.toLowerCase().includes(q) ||
        t.handle.toLowerCase().includes(q)
      );
    });
  }, [threads, newMsgQuery]);

  return (
    <main className="min-h-screen bg-[#050914] px-4 py-6 text-white">
      <div className="mx-auto max-w-4xl space-y-5">
        <PojaxNavBar />

        <section className="space-y-4 rounded-2xl border border-slate-800 bg-[#0b1628] p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Link
                href="/dashboard"
                className="flex h-9 items-center gap-1 rounded-full border border-slate-700 bg-[#050914] px-3.5 text-xs font-black text-white transition hover:border-[#06b6d4] hover:text-[#67e8f9]"
              >
                <span>&lt;</span>
                <span>Messages</span>
              </Link>
              <div>
                <h1 className="text-base font-black tracking-tight text-white">
                  POJAX <span className="text-[#06b6d4]">MESSENGER</span>
                </h1>
                <p className="text-[11px] text-[#94a3b8]">
                  New chat or conversation · Free messages, 59s VN &amp; up to 50 MB files
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Link
                href="/settings"
                title="Message & Account Settings"
                aria-label="Open Settings"
                className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-700 bg-[#050914] text-slate-200 transition hover:border-[#06b6d4] hover:text-[#67e8f9]"
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  className="h-4 w-4"
                  aria-hidden="true"
                >
                  <circle cx="12" cy="12" r="3" />
                  <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
                </svg>
              </Link>

              <button
                type="button"
                onClick={() => setNewMsgOpen((prev) => !prev)}
                aria-label="New chat or conversation"
                title="New chat or conversation"
                className="flex h-10 w-10 items-center justify-center rounded-full bg-[#06b6d4] text-lg font-black text-[#050914] transition hover:bg-[#67e8f9]"
              >
                +
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setFilterMode("all")}
              className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                filterMode === "all"
                  ? "bg-[#06b6d4] text-[#050914]"
                  : "border border-slate-700 bg-[#050914] text-slate-200 hover:border-[#06b6d4]"
              }`}
            >
              All Messages ({totalUnread})
            </button>
            <button
              type="button"
              onClick={() => setFilterMode("unread")}
              className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                filterMode === "unread"
                  ? "bg-[#06b6d4] text-[#050914]"
                  : "border border-slate-700 bg-[#050914] text-slate-200 hover:border-[#06b6d4]"
              }`}
            >
              Unread Messages ({totalUnread})
            </button>
            <button
              type="button"
              onClick={() => setFilterMode("starred")}
              className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                filterMode === "starred"
                  ? "bg-[#06b6d4] text-[#050914]"
                  : "border border-slate-700 bg-[#050914] text-slate-200 hover:border-[#06b6d4]"
              }`}
            >
              Starred People ({starredCount})
            </button>
          </div>
        </section>

        {newMsgOpen && (
          <section className="space-y-3 rounded-2xl border border-cyan-500/30 bg-[#0b1628] p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-black text-white">
                New chat or conversation
              </h2>
              <button
                type="button"
                onClick={() => setNewMsgOpen(false)}
                className="rounded-full border border-slate-700 bg-[#050914] px-3 py-1 text-xs font-bold text-slate-300"
              >
                Close
              </button>
            </div>

            <input
              type="text"
              value={newMsgQuery}
              onChange={(e) => setNewMsgQuery(e.target.value)}
              placeholder="Search name (e.g. Ba) or @username..."
              className="w-full rounded-xl border border-slate-700 bg-[#050914] px-3.5 py-2 text-xs text-white placeholder-[#94a3b8] outline-none focus:border-[#06b6d4]"
            />

            <div className="max-h-48 space-y-1 overflow-y-auto">
              {newChatMatches.length === 0 ? (
                <p className="py-3 text-xs text-[#94a3b8]">
                  No profiles matched &ldquo;{newMsgQuery}&rdquo;.
                </p>
              ) : (
                newChatMatches.map((person) => (
                  <button
                    key={person.userId}
                    type="button"
                    onClick={() => {
                      selectThread(person.userId);
                      setNewMsgOpen(false);
                    }}
                    className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left transition hover:bg-[#050914]"
                  >
                    <div className="flex items-center gap-2.5">
                      <AvatarCircle
                        name={person.name}
                        avatarUrl={person.avatarUrl}
                        sizeClassName="h-8 w-8"
                      />
                      <div>
                        <p className="text-xs font-bold text-white">
                          {person.name}
                        </p>
                        <p className="text-[11px] text-[#06b6d4]">
                          {person.handle}
                        </p>
                      </div>
                    </div>
                    <span className="text-xs font-bold text-[#06b6d4]">
                      New chat or conversation
                    </span>
                  </button>
                ))
              )}
            </div>
          </section>
        )}

        <div className="grid gap-4 md:grid-cols-12">
          <aside className="space-y-1 rounded-2xl border border-slate-800 bg-[#0b1628] p-3 md:col-span-5">
            {loadingUsers ? (
              <p className="py-8 text-center text-xs text-[#94a3b8]">
                Loading conversations...
              </p>
            ) : visibleThreads.length === 0 ? (
              <div className="space-y-2 py-8 text-center text-xs text-[#94a3b8]">
                <p>No other profiles found yet.</p>
                <Link
                  href="/explore"
                  className="inline-block font-bold text-[#06b6d4] underline"
                >
                  Explore People
                </Link>
              </div>
            ) : (
              visibleThreads.map((person) => {
                const isSelected = activeThread?.userId === person.userId;
                const presenceLabel = formatRealtimePresence(
                  person.isOnline,
                  person.lastActiveAt,
                  nowMs
                );

                return (
                  <div
                    key={person.userId}
                    className={`flex items-center justify-between gap-2 rounded-xl px-2.5 py-2.5 transition ${
                      isSelected ? "bg-[#050914]" : "hover:bg-[#050914]/60"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => selectThread(person.userId)}
                      className="flex min-w-0 flex-1 items-center gap-3 text-left"
                    >
                      <div className="relative shrink-0">
                        <AvatarCircle
                          name={person.name}
                          avatarUrl={person.avatarUrl}
                          sizeClassName="h-11 w-11"
                        />
                        <span
                          className={`absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-[#0b1628] ${
                            person.isOnline ? "bg-emerald-400" : "bg-amber-300"
                          }`}
                        />
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="truncate text-xs font-black text-white">
                            {person.name}
                          </p>
                          <span className="shrink-0 text-[10px] text-[#94a3b8]">
                            {presenceLabel}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-[11px] text-[#94a3b8]">
                          {person.previewText}
                        </p>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => toggleStar(person.userId)}
                      aria-label={`Star ${person.name}`}
                      className={`text-sm transition ${
                        person.starred
                          ? "text-amber-300"
                          : "text-slate-600 hover:text-amber-200"
                      }`}
                    >
                      ★
                    </button>
                  </div>
                );
              })
            )}
          </aside>

          <div className="space-y-4 md:col-span-7">
            <section className="min-h-[240px] space-y-3 rounded-2xl border border-slate-800 bg-[#0b1628] p-4">
              {!activeThread ? (
                <p className="py-12 text-center text-xs text-[#94a3b8]">
                  Select a person on the left or tap + for a new chat or
                  conversation.
                </p>
              ) : threadMessages.length === 0 ? (
                <p className="py-12 text-center text-xs text-[#94a3b8]">
                  New chat or conversation with {activeThread.name}. Send a
                  message, file (up to 50 MB), voice note (up to 59s), or
                  location below.
                </p>
              ) : (
                threadMessages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex ${
                      msg.sender === "me" ? "justify-end" : "justify-start"
                    }`}
                  >
                    <div
                      className={`max-w-[85%] space-y-2 rounded-2xl px-3.5 py-2.5 text-xs ${
                        msg.sender === "me"
                          ? "bg-[#06b6d4] font-semibold text-[#050914]"
                          : "bg-[#050914] text-white"
                      }`}
                    >
                      {msg.voiceNoteLabel && (
                        <div className="space-y-1.5">
                          <p className="font-black">{msg.voiceNoteLabel}</p>
                          {msg.mediaUrl ? (
                            <audio
                              controls
                              src={msg.mediaUrl}
                              className="h-8 w-56 max-w-full"
                            />
                          ) : msg.storagePath ? (
                            <button
                              type="button"
                              onClick={() => void refreshMessageSignedUrl(msg)}
                              className="text-xs font-black underline"
                            >
                              Load audio player (15m signed link)
                            </button>
                          ) : null}
                        </div>
                      )}
                      {msg.attachmentLabel && (
                        <div className="space-y-1">
                          <p className="break-all font-bold">
                            {msg.attachmentLabel}
                          </p>
                          {msg.mediaUrl ? (
                            <a
                              href={msg.mediaUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              download
                              className="inline-block text-xs font-black underline"
                            >
                              Open / Download file (15m link)
                            </a>
                          ) : msg.storagePath ? (
                            <button
                              type="button"
                              onClick={() => void refreshMessageSignedUrl(msg)}
                              className="text-xs font-black underline"
                            >
                              Refresh signed download link
                            </button>
                          ) : null}
                        </div>
                      )}
                      {msg.text && (
                        <p className="whitespace-pre-wrap text-sm">{msg.text}</p>
                      )}
                      {msg.staticMapUrl && (
                        <img
                          src={msg.staticMapUrl}
                          alt="Shared map location"
                          className="h-36 w-full rounded-xl object-cover"
                        />
                      )}
                      {msg.mapUrl && (
                        <a
                          href={msg.mapUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-block text-xs font-black underline"
                        >
                          View on Google Maps
                        </a>
                      )}
                      <div className="flex items-center justify-between gap-3 pt-1 text-[10px] opacity-80">
                        <span>{msg.timeLabel}</span>
                        <button
                          type="button"
                          onClick={() => setPendingDeleteId(msg.id)}
                          className="font-bold underline"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </section>

            <MediaCallComposer
              recipientName={activeThread?.name || "User"}
              recipientHandle={activeThread?.handle || "@user"}
              recipientAvatarUrl={activeThread?.avatarUrl || null}
              recipientCoords={activeThread?.coords ?? null}
              recipientAllowsDistance={Boolean(activeThread?.allowsDistance)}
              presenceText={
                activeThread
                  ? formatRealtimePresence(
                      activeThread.isOnline,
                      activeThread.lastActiveAt,
                      nowMs
                    )
                  : "Offline"
              }
              isOnline={Boolean(activeThread?.isOnline)}
              disabled={!activeThread}
              uploading={uploadingMedia}
              blockedReason={blockedReason}
              onSendMessage={handleSendMessage}
              onLocationCaptured={handleLocationCaptured}
            />
          </div>
        </div>

        <ConfirmDeleteModal
          open={Boolean(pendingDeleteId)}
          itemLabel="Delete this message?"
          onConfirmYes={() => void handleConfirmDeleteYes()}
          onCancelNo={() => setPendingDeleteId(null)}
        />
      </div>
    </main>
  );
}