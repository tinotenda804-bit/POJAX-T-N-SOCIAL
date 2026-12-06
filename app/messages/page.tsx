"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase";
import AvatarCircle from "@/components/pojax/AvatarCircle";
import ConfirmDeleteModal from "@/components/pojax/ConfirmDeleteModal";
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
  blocked: boolean;
  restricted: boolean;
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
  deletedForEveryone?: boolean;
  edited?: boolean;
  marked?: boolean;
  reported?: boolean;
};

type FilterMode = "all" | "unread" | "starred";

type DeleteTarget =
  | { kind: "message_me"; id: string }
  | { kind: "message_everyone"; id: string }
  | { kind: "conversation"; userId: string }
  | null;

const STORAGE_BUCKET = "message-media";
const SIGNED_URL_TTL_SECONDS = 900;
const LONG_PRESS_MS = 450;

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

  const isDeletedForEveryone = Boolean(
    row.deleted_for_everyone ?? row.is_deleted_for_everyone ?? false
  );

  return {
    id: String(row.id || fallbackId),
    senderId,
    recipientId,
    sender: senderId === authedId ? "me" : "them",
    text: isDeletedForEveryone ? "" : body,
    attachmentLabel: isDeletedForEveryone ? undefined : attachmentLabel,
    voiceNoteLabel: isDeletedForEveryone ? undefined : voiceNoteLabel,
    mediaUrl: null,
    storagePath: isDeletedForEveryone ? null : storagePath,
    mapUrl: isDeletedForEveryone ? undefined : mapUrl,
    staticMapUrl: isDeletedForEveryone ? null : staticMapUrl,
    timeLabel,
    deletedForEveryone: isDeletedForEveryone,
  };
}

function buildPreviewFromMessage(msg: PersistedChatMessage): string {
  if (msg.deletedForEveryone) return "Message deleted";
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
  const [chatOpen, setChatOpen] = useState(false);
  const [messages, setMessages] = useState<PersistedChatMessage[]>([]);
  const [filterMode, setFilterMode] = useState<FilterMode>("all");
  const [nowMs, setNowMs] = useState<number>(0);

  const [loadingUsers, setLoadingUsers] = useState(true);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<DeleteTarget>(null);

  const [newMsgOpen, setNewMsgOpen] = useState(false);
  const [newMsgQuery, setNewMsgQuery] = useState("");

  // Chat-specific settings menu state
  const [chatSettingsOpen, setChatSettingsOpen] = useState(false);
  const [chatNotice, setChatNotice] = useState<string | null>(null);

  // Long-press message menu & inline edit state
  const [selectedMsgId, setSelectedMsgId] = useState<string | null>(null);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editDraftText, setEditDraftText] = useState("");

  const longPressTimerRef = useRef<number | null>(null);
  const longPressTriggeredRef = useRef(false);
  const bottomOfMessagesRef = useRef<HTMLDivElement | null>(null);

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
            .filter((m) => !m.deletedForEveryone)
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
    return () => {
      if (longPressTimerRef.current !== null) {
        window.clearTimeout(longPressTimerRef.current);
      }
    };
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
              blocked: false,
              restricted: false,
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
              const isCurrentlyOpen =
                chatOpen && activeUserId === hydrated.senderId;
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
          event: "UPDATE",
          schema: "public",
          table: "messages",
        },
        (payload) => {
          const nextRow = payload.new as Record<string, unknown>;
          const updatedId = String(nextRow.id || "");
          if (!updatedId) return;

          const isDeletedForEveryone = Boolean(
            nextRow.deleted_for_everyone ??
              nextRow.is_deleted_for_everyone ??
              false
          );
          const nextBody =
            typeof nextRow.body === "string"
              ? nextRow.body
              : typeof nextRow.content === "string"
              ? nextRow.content
              : undefined;

          setMessages((prev) =>
            prev.map((m) => {
              if (m.id !== updatedId) return m;
              if (isDeletedForEveryone) {
                return {
                  ...m,
                  text: "",
                  attachmentLabel: undefined,
                  voiceNoteLabel: undefined,
                  mediaUrl: null,
                  storagePath: null,
                  mapUrl: undefined,
                  staticMapUrl: null,
                  deletedForEveryone: true,
                };
              }
              return {
                ...m,
                text: nextBody !== undefined ? nextBody : m.text,
                edited: nextBody !== undefined ? true : m.edited,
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
  }, [supabase, currentUserId, activeUserId, chatOpen, createSignedUrlForPath]);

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

  // Start at the last (latest) message when visiting or receiving new messages in an open chat
  useEffect(() => {
    if (!chatOpen || !activeThread) return;
    bottomOfMessagesRef.current?.scrollIntoView({ behavior: "auto" });
  }, [chatOpen, activeThread, threadMessages.length]);

  const receivedStatusText = useMemo(() => {
    if (!activeThread) return "Received";
    const incomingFromThem = threadMessages.filter((m) => m.sender === "them");
    if (incomingFromThem.length > 0) {
      const last = incomingFromThem[incomingFromThem.length - 1];
      return `Received · ${last.timeLabel}`;
    }
    return activeThread.isOnline ? "Received" : "Delivered";
  }, [activeThread, threadMessages]);

  const blockedReason = useMemo(() => {
    if (!currentUserId) {
      return "Sign in to send messages on POJAX.";
    }
    if (!activeThread) {
      return "Select a person from the list or use + to start a new chat.";
    }
    if (activeThread.blocked) {
      return `You blocked ${activeThread.name}. Unblock in chat settings to message.`;
    }
    if (activeThread.restricted) {
      return `${activeThread.name} is restricted in this chat.`;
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

  function openPersonChat(userId: string) {
    setActiveUserId(userId);
    setChatOpen(true);
    setChatSettingsOpen(false);
    setSelectedMsgId(null);
    setEditingMsgId(null);
    setChatNotice(null);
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
    if (!msg.storagePath || msg.deletedForEveryone) return;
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

  function startMessageLongPress(msg: PersistedChatMessage) {
    if (msg.deletedForEveryone || editingMsgId === msg.id) return;
    longPressTriggeredRef.current = false;
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
    }
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTriggeredRef.current = true;
      setSelectedMsgId(msg.id);
    }, LONG_PRESS_MS);
  }

  function cancelMessageLongPress() {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  }

  function handleMessageClickCapture(e: React.MouseEvent<HTMLDivElement>) {
    if (longPressTriggeredRef.current) {
      e.preventDefault();
      e.stopPropagation();
      longPressTriggeredRef.current = false;
    }
  }

  async function handleConfirmDeleteYes() {
    if (!pendingDelete) return;
    const target = pendingDelete;
    setPendingDelete(null);
    setSelectedMsgId(null);

    if (target.kind === "message_me") {
      const targetMsg = messages.find((m) => m.id === target.id);
      setMessages((prev) => prev.filter((m) => m.id !== target.id));

      if (targetMsg?.storagePath) {
        await supabase.storage
          .from(STORAGE_BUCKET)
          .remove([targetMsg.storagePath]);
      }

      if (!target.id.startsWith("msg-")) {
        await supabase.from("messages").delete().eq("id", target.id);
      }
      return;
    }

    if (target.kind === "message_everyone") {
      const targetMsg = messages.find((m) => m.id === target.id);
      setMessages((prev) =>
        prev.map((m) =>
          m.id === target.id
            ? {
                ...m,
                text: "",
                attachmentLabel: undefined,
                voiceNoteLabel: undefined,
                mediaUrl: null,
                storagePath: null,
                mapUrl: undefined,
                staticMapUrl: null,
                deletedForEveryone: true,
              }
            : m
        )
      );

      if (targetMsg?.storagePath) {
        await supabase.storage
          .from(STORAGE_BUCKET)
          .remove([targetMsg.storagePath]);
      }

      if (!target.id.startsWith("msg-")) {
        await supabase
          .from("messages")
          .update({
            body: "",
            deleted_for_everyone: true,
            storage_path: null,
            media_url: null,
          })
          .eq("id", target.id);
      }
      return;
    }

    if (target.kind === "conversation") {
      const peerId = target.userId;
      const toRemove = messages.filter(
        (m) =>
          (m.senderId === currentUserId && m.recipientId === peerId) ||
          (m.senderId === peerId && m.recipientId === currentUserId) ||
          (m.sender === "me" && m.recipientId === peerId)
      );

      setMessages((prev) =>
        prev.filter(
          (m) =>
            !(
              (m.senderId === currentUserId && m.recipientId === peerId) ||
              (m.senderId === peerId && m.recipientId === currentUserId) ||
              (m.sender === "me" && m.recipientId === peerId)
            )
        )
      );

      const storagePaths = toRemove
        .map((m) => m.storagePath)
        .filter((p): p is string => Boolean(p));
      if (storagePaths.length > 0) {
        await supabase.storage.from(STORAGE_BUCKET).remove(storagePaths);
      }

      if (currentUserId) {
        await supabase
          .from("messages")
          .delete()
          .or(
            `and(sender_id.eq.${currentUserId},recipient_id.eq.${peerId}),and(sender_id.eq.${peerId},recipient_id.eq.${currentUserId})`
          );
      }

      setThreads((prev) =>
        prev.map((t) =>
          t.userId === peerId
            ? { ...t, previewText: "New chat or conversation" }
            : t
        )
      );
      setChatSettingsOpen(false);
      setChatNotice("Conversation deleted.");
    }
  }

  async function handleSaveEditedMessage(msgId: string) {
    const clean = editDraftText.trim();
    if (!clean) return;

    setMessages((prev) =>
      prev.map((m) => (m.id === msgId ? { ...m, text: clean, edited: true } : m))
    );
    setEditingMsgId(null);
    setEditDraftText("");

    if (!msgId.startsWith("msg-")) {
      await supabase.from("messages").update({ body: clean }).eq("id", msgId);
    }
  }

  function handleToggleMarkMessage(msgId: string) {
    setMessages((prev) =>
      prev.map((m) => (m.id === msgId ? { ...m, marked: !m.marked } : m))
    );
    setSelectedMsgId(null);
    setChatNotice("Message mark updated.");
  }

  function handleReportMessage(msgId: string) {
    setMessages((prev) =>
      prev.map((m) => (m.id === msgId ? { ...m, reported: true } : m))
    );
    setSelectedMsgId(null);
    setChatNotice("Message reported to POJAX safety.");
  }

  function handleToggleBlockPeer() {
    if (!activeThread) return;
    const nextBlocked = !activeThread.blocked;
    setThreads((prev) =>
      prev.map((t) =>
        t.userId === activeThread.userId ? { ...t, blocked: nextBlocked } : t
      )
    );
    setChatSettingsOpen(false);
    setChatNotice(
      nextBlocked
        ? `Blocked ${activeThread.name} in this chat.`
        : `Unblocked ${activeThread.name}.`
    );
  }

  function handleToggleRestrictPeer() {
    if (!activeThread) return;
    const nextRestricted = !activeThread.restricted;
    setThreads((prev) =>
      prev.map((t) =>
        t.userId === activeThread.userId
          ? { ...t, restricted: nextRestricted }
          : t
      )
    );
    setChatSettingsOpen(false);
    setChatNotice(
      nextRestricted
        ? `Restricted ${activeThread.name} from messaging you here.`
        : `Removed message restriction for ${activeThread.name}.`
    );
  }

  function handleReportConversationPeer() {
    if (!activeThread) return;
    setChatSettingsOpen(false);
    setChatNotice(`Reported conversation with ${activeThread.name}.`);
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

  const selectedMessage = useMemo(
    () => messages.find((m) => m.id === selectedMsgId) || null,
    [messages, selectedMsgId]
  );

  const deleteModalLabel = useMemo(() => {
    if (!pendingDelete) return "Delete this message?";
    if (pendingDelete.kind === "message_everyone") {
      return "Delete this message for everyone? Both sides will see an official deleted notice.";
    }
    if (pendingDelete.kind === "conversation") {
      return "Delete this entire conversation?";
    }
    return "Delete this message for you?";
  }, [pendingDelete]);

  return (
    <main className="min-h-screen bg-[#050914] text-white">
      {!chatOpen ? (
        /* VIEW 1: PEOPLE LIST (Picture 1) */
        <div className="mx-auto max-w-2xl pb-24">
          <div className="sticky top-0 z-20 bg-[#050914]/95 backdrop-blur-md">
            <div className="flex items-center justify-between px-4 py-3">
              <Link
                href="/dashboard"
                className="flex h-9 items-center gap-1.5 rounded-full border border-slate-700 bg-[#0b1628] px-3.5 text-xs font-black text-white transition hover:border-[#06b6d4] hover:text-[#67e8f9]"
              >
                <span>&lt;</span>
                <span>Messages</span>
              </Link>

              <Link
                href="/settings"
                title="Message & Account Settings"
                aria-label="Open Settings"
                className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-700 bg-[#0b1628] text-slate-200 transition hover:border-[#06b6d4] hover:text-[#67e8f9]"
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
            </div>

            <div className="flex flex-wrap gap-2 px-4 pb-3">
              <button
                type="button"
                onClick={() => setFilterMode("all")}
                className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                  filterMode === "all"
                    ? "bg-[#06b6d4] text-[#050914]"
                    : "border border-slate-700 bg-[#0b1628] text-slate-200 hover:border-[#06b6d4]"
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
                    : "border border-slate-700 bg-[#0b1628] text-slate-200 hover:border-[#06b6d4]"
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
                    : "border border-slate-700 bg-[#0b1628] text-slate-200 hover:border-[#06b6d4]"
                }`}
              >
                Favorite ({starredCount})
              </button>
            </div>

            {/* Single Line Separating Filters From People */}
            <div className="border-b border-slate-800" />
          </div>

          {newMsgOpen && (
            <section className="space-y-3 border-b border-slate-800 bg-[#0b1628] px-4 py-3.5">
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
                        openPersonChat(person.userId);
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
                        Chat
                      </span>
                    </button>
                  ))
                )}
              </div>
            </section>
          )}

          <div className="divide-y divide-slate-800/80">
            {loadingUsers ? (
              <p className="py-10 text-center text-xs text-[#94a3b8]">
                Loading people...
              </p>
            ) : visibleThreads.length === 0 ? (
              <div className="space-y-2 py-10 text-center text-xs text-[#94a3b8]">
                <p>No people found in this filter yet.</p>
                <Link
                  href="/explore"
                  className="inline-block font-bold text-[#06b6d4] underline"
                >
                  Explore People
                </Link>
              </div>
            ) : (
              visibleThreads.map((person) => {
                const presenceLabel = formatRealtimePresence(
                  person.isOnline,
                  person.lastActiveAt,
                  nowMs
                );

                return (
                  <div
                    key={person.userId}
                    className="flex items-center justify-between gap-2 px-4 py-3 transition hover:bg-[#0b1628]/70"
                  >
                    <button
                      type="button"
                      onClick={() => openPersonChat(person.userId)}
                      className="flex min-w-0 flex-1 items-center gap-3 text-left"
                    >
                      <div className="relative shrink-0">
                        <AvatarCircle
                          name={person.name}
                          avatarUrl={person.avatarUrl}
                          sizeClassName="h-11 w-11"
                        />
                        <span
                          className={`absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-[#050914] ${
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
                      aria-label={`Favorite ${person.name}`}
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
          </div>

          {/* Fixed Bottom-Left Plus Button */}
          <button
            type="button"
            onClick={() => setNewMsgOpen((prev) => !prev)}
            aria-label="New chat or conversation"
            title="New chat or conversation"
            className="fixed bottom-5 left-5 z-30 flex h-12 w-12 items-center justify-center rounded-full bg-[#06b6d4] text-2xl font-black text-[#050914] shadow-lg transition hover:bg-[#67e8f9]"
          >
            +
          </button>
        </div>
      ) : (
        /* VIEW 2: OPEN CHAT THREAD WITH STICKY TOP BAR & PINNED COMPOSER */
        <div className="mx-auto flex h-screen max-w-2xl flex-col overflow-hidden">
          {/* Sticky Top Bar: < [Person Name] on Left, Chat Settings Gear on Right, Short Line Below */}
          <div className="sticky top-0 z-20 shrink-0 bg-[#050914]/95 backdrop-blur-md">
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <button
                type="button"
                onClick={() => {
                  setChatOpen(false);
                  setChatSettingsOpen(false);
                  setSelectedMsgId(null);
                  setEditingMsgId(null);
                }}
                className="flex min-w-0 items-center gap-2 rounded-full border border-slate-700 bg-[#0b1628] px-3.5 py-1.5 text-xs font-black text-white transition hover:border-[#06b6d4] hover:text-[#67e8f9]"
              >
                <span>&lt;</span>
                <span className="truncate">
                  {activeThread?.name || "People"}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setChatSettingsOpen((prev) => !prev)}
                title="Chat Settings"
                aria-label="Open Chat Settings"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-slate-700 bg-[#0b1628] text-slate-200 transition hover:border-[#06b6d4] hover:text-[#67e8f9]"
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
              </button>
            </div>

            {/* Small Divider Line Under Top Chat Header */}
            <div className="mx-auto w-40 border-b border-slate-800" />
          </div>

          {/* Chat-Specific Settings Dropdown for This Conversation */}
          {chatSettingsOpen && activeThread && (
            <div className="mx-4 mt-2 shrink-0 space-y-1.5 rounded-2xl border border-slate-700 bg-[#0b1628] p-3 text-xs shadow-xl">
              <div className="flex items-center justify-between pb-1">
                <span className="font-black text-white">
                  Chat with {activeThread.name}
                </span>
                <button
                  type="button"
                  onClick={() => setChatSettingsOpen(false)}
                  className="text-[11px] font-bold text-slate-400 hover:text-white"
                >
                  Close
                </button>
              </div>

              <button
                type="button"
                onClick={handleReportConversationPeer}
                className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left font-semibold text-slate-200 hover:bg-[#050914]"
              >
                <span>Report {activeThread.name}</span>
                <span className="text-[11px] text-amber-300">Report</span>
              </button>

              <button
                type="button"
                onClick={handleToggleRestrictPeer}
                className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left font-semibold text-slate-200 hover:bg-[#050914]"
              >
                <span>
                  {activeThread.restricted
                    ? "Unrestrict messages"
                    : "Restrict messages from this person"}
                </span>
                <span className="text-[11px] text-[#67e8f9]">
                  {activeThread.restricted ? "Restricted" : "Off"}
                </span>
              </button>

              <button
                type="button"
                onClick={handleToggleBlockPeer}
                className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left font-semibold text-rose-300 hover:bg-[#050914]"
              >
                <span>
                  {activeThread.blocked ? "Unblock person" : "Block person"}
                </span>
                <span className="text-[11px]">
                  {activeThread.blocked ? "Blocked" : "Block"}
                </span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setPendingDelete({
                    kind: "conversation",
                    userId: activeThread.userId,
                  })
                }
                className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left font-bold text-rose-400 hover:bg-[#050914]"
              >
                <span>Delete conversation</span>
                <span className="text-[11px]">Delete</span>
              </button>
            </div>
          )}

          {chatNotice && (
            <div className="mx-4 mt-2 flex shrink-0 items-center justify-between rounded-xl border border-slate-700 bg-[#0b1628] px-3 py-1.5 text-[11px] text-[#67e8f9]">
              <span>{chatNotice}</span>
              <button
                type="button"
                onClick={() => setChatNotice(null)}
                className="font-bold text-slate-300 hover:text-white"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Scrollable Messages Area */}
          <section className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
            {!activeThread ? (
              <p className="py-12 text-center text-xs text-[#94a3b8]">
                Tap &lt; People to pick someone to chat with.
              </p>
            ) : threadMessages.length === 0 ? (
              <p className="py-12 text-center text-xs text-[#94a3b8]">
                New chat or conversation with {activeThread.name}. Send a
                message, file (up to 50 MB), voice note (up to 59s), or
                location below.
              </p>
            ) : (
              threadMessages.map((msg) => {
                const isMe = msg.sender === "me";
                const isSelected = selectedMsgId === msg.id;
                const isEditing = editingMsgId === msg.id;

                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${
                      isMe ? "items-end" : "items-start"
                    }`}
                  >
                    <div
                      onPointerDown={() => startMessageLongPress(msg)}
                      onPointerUp={cancelMessageLongPress}
                      onPointerLeave={cancelMessageLongPress}
                      onPointerCancel={cancelMessageLongPress}
                      onClickCapture={handleMessageClickCapture}
                      className={`max-w-[85%] select-none space-y-2 rounded-2xl px-3.5 py-2.5 text-xs transition ${
                        msg.deletedForEveryone
                          ? "rounded-xl border border-rose-500/40 bg-[#0b1628] text-rose-400"
                          : isMe
                          ? "bg-[#06b6d4] font-semibold text-[#050914]"
                          : "bg-[#0b1628] text-white"
                      } ${isSelected ? "ring-2 ring-[#67e8f9]" : ""}`}
                    >
                      {msg.deletedForEveryone ? (
                        <div className="flex items-center gap-2 py-0.5">
                          <span className="rounded border border-rose-500/50 bg-rose-950/60 px-1.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-rose-400">
                            Official Notice
                          </span>
                          <span className="font-bold text-rose-400">
                            This message was deleted
                          </span>
                        </div>
                      ) : (
                        <>
                          {msg.marked && (
                            <p className="text-[10px] font-black uppercase tracking-wider text-amber-300">
                              Marked
                            </p>
                          )}
                          {msg.reported && (
                            <p className="text-[10px] font-black uppercase tracking-wider text-rose-300">
                              Reported
                            </p>
                          )}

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
                                  onClick={() =>
                                    void refreshMessageSignedUrl(msg)
                                  }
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
                                  onClick={() =>
                                    void refreshMessageSignedUrl(msg)
                                  }
                                  className="text-xs font-black underline"
                                >
                                  Refresh signed download link
                                </button>
                              ) : null}
                            </div>
                          )}

                          {isEditing ? (
                            <div className="space-y-2">
                              <input
                                type="text"
                                value={editDraftText}
                                onChange={(e) =>
                                  setEditDraftText(e.target.value)
                                }
                                className="w-full rounded-lg border border-slate-600 bg-[#050914] px-2.5 py-1.5 text-xs text-white outline-none focus:border-[#06b6d4]"
                              />
                              <div className="flex items-center gap-2 text-[11px]">
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleSaveEditedMessage(msg.id)
                                  }
                                  className="rounded-lg bg-[#050914] px-2.5 py-1 font-bold text-[#67e8f9]"
                                >
                                  Save
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingMsgId(null);
                                    setEditDraftText("");
                                  }}
                                  className="rounded-lg bg-[#050914] px-2.5 py-1 font-bold text-slate-300"
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          ) : (
                            msg.text && (
                              <p className="whitespace-pre-wrap text-sm">
                                {msg.text}
                              </p>
                            )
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
                        </>
                      )}

                      <div className="flex items-center justify-end gap-2 pt-0.5 text-[10px] opacity-80">
                        {msg.edited && !msg.deletedForEveryone && (
                          <span>Edited</span>
                        )}
                        <span>{msg.timeLabel}</span>
                      </div>
                    </div>

                    {/* Long-Press Action Menu for This Message */}
                    {isSelected && !msg.deletedForEveryone && (
                      <div className="mt-1.5 flex flex-wrap gap-1.5 rounded-2xl border border-slate-700 bg-[#0b1628] p-2 text-[11px] shadow-xl">
                        <button
                          type="button"
                          onClick={() =>
                            setPendingDelete({
                              kind: "message_me",
                              id: msg.id,
                            })
                          }
                          className="rounded-lg bg-[#050914] px-2.5 py-1 font-bold text-rose-300 hover:bg-rose-950/50"
                        >
                          Delete for me
                        </button>

                        {isMe && (
                          <button
                            type="button"
                            onClick={() =>
                              setPendingDelete({
                                kind: "message_everyone",
                                id: msg.id,
                              })
                            }
                            className="rounded-lg bg-[#050914] px-2.5 py-1 font-bold text-rose-400 hover:bg-rose-950/50"
                          >
                            Delete for everyone
                          </button>
                        )}

                        {isMe && msg.text && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingMsgId(msg.id);
                              setEditDraftText(msg.text);
                              setSelectedMsgId(null);
                            }}
                            className="rounded-lg bg-[#050914] px-2.5 py-1 font-bold text-[#67e8f9] hover:bg-slate-900"
                          >
                            Edit
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => handleToggleMarkMessage(msg.id)}
                          className="rounded-lg bg-[#050914] px-2.5 py-1 font-bold text-amber-300 hover:bg-slate-900"
                        >
                          {msg.marked ? "Unmark" : "Mark"}
                        </button>

                        {!isMe && (
                          <button
                            type="button"
                            onClick={() => handleReportMessage(msg.id)}
                            className="rounded-lg bg-[#050914] px-2.5 py-1 font-bold text-slate-200 hover:bg-slate-900"
                          >
                            Report
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => setSelectedMsgId(null)}
                          className="rounded-lg bg-[#050914] px-2.5 py-1 font-bold text-slate-400 hover:text-white"
                        >
                          Close
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
            <div ref={bottomOfMessagesRef} />
          </section>

          {/* Pinned Bottom Recipient Bar + Composer */}
          <div className="shrink-0 border-t border-slate-800/80 bg-[#050914] px-4 py-2.5">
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
              receivedStatusText={receivedStatusText}
              disabled={!activeThread}
              uploading={uploadingMedia}
              blockedReason={blockedReason}
              onSendMessage={handleSendMessage}
              onLocationCaptured={handleLocationCaptured}
            />
          </div>
        </div>
      )}

      {selectedMessage && !selectedMessage.deletedForEveryone ? null : null}

      <ConfirmDeleteModal
        open={Boolean(pendingDelete)}
        itemLabel={deleteModalLabel}
        onConfirmYes={() => void handleConfirmDeleteYes()}
        onCancelNo={() => setPendingDelete(null)}
      />
    </main>
  );
}