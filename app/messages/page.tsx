"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase";
import AvatarCircle from "@/components/pojax/AvatarCircle";
import ConfirmDeleteModal from "@/components/pojax/ConfirmDeleteModal";
import MediaCallComposer, {
  ChatTopBar,
  OutgoingMessageDraft,
} from "@/components/messages/MediaCallComposer";
import PojaXCallOverlay, {
  CallSessionMode,
} from "@/components/messages/PojaXCallOverlay";
import { Coordinates } from "@/lib/pojaxLocation";
import { MessagePrivacyMode } from "@/components/settings/MessagePrivacyBar";
import { notifyCommentReplyAndMention } from "@/components/notifications/NotificationsCenter";
import {
  getUserProfileHref,
  resolveAllowedMentionUserIds,
} from "@/lib/mentions-and-profiles";
import { POJAX_SYNC_EVENT } from "@/lib/pojaxFollow";

type UserThread = {
  userId: string;
  name: string;
  handle: string;
  avatarUrl: string | null;
  isPrivate: boolean;
  messagePrivacy: MessagePrivacyMode;
  isOnline: boolean;
  lastLoginAt: number;
  lastMessageAt: number;
  unreadCount: number;
  messageCount: number;
  myReplyCount: number;
  starred: boolean;
  blocked: boolean;
  blockedByPeer: boolean;
  paused: boolean;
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
  fileName?: string;
  fileSizeLabel?: string;
  fileKind?: string;
  attachmentLabel?: string;
  voiceNoteLabel?: string;
  mediaUrl?: string | null;
  storagePath?: string | null;
  mapUrl?: string;
  staticMapUrl?: string | null;
  timeLabel: string;
  createdAtMs: number;
  isReadByMe: boolean;
  isReadByPeer: boolean;
  deletedForEveryone?: boolean;
  edited?: boolean;
  marked?: boolean;
  reported?: boolean;
};

type PersonalChatAppearance = {
  bgColor: string;
  fontSize: "sm" | "md" | "lg";
  textColor: string;
};

type FilterMode = "all" | "unread" | "starred" | "groups";

type DeleteTarget =
  | { kind: "message_me"; id: string }
  | { kind: "message_everyone"; id: string }
  | { kind: "conversation"; userId: string }
  | null;

type BlockPromptTarget = {
  userId: string;
  name: string;
} | null;

type ChatRequestState = {
  id?: string;
  senderId: string;
  recipientId: string;
  status: "pending" | "accepted" | "declined";
  initialMessage?: string;
};

type GroupMemberItem = {
  userId: string;
  name: string;
  handle: string;
  avatarUrl: string | null;
  role: "admin" | "member";
  status: "active" | "invited";
};

type ChatGroupItem = {
  id: string;
  name: string;
  description: string;
  avatarUrl: string | null;
  inviteCode: string;
  createdBy: string;
  membersCanEditInfo: boolean;
  membersCanSendMedia: boolean;
  myRole: "admin" | "member";
  myStatus: "active" | "invited";
  members: GroupMemberItem[];
  lastMessageText: string;
};

type GroupChatMessageItem = {
  id: string;
  groupId: string;
  senderId: string;
  senderName: string;
  text: string;
  timeLabel: string;
};

const STORAGE_BUCKET = "message-media";
const SIGNED_URL_TTL_SECONDS = 900;
const LONG_PRESS_MS = 350;
const ONLINE_WINDOW_MS = 3 * 60 * 1000;
const DELETE_FOR_EVERYONE_WINDOW_MS = 60 * 60 * 1000;
const DISAPPEAR_24H_MS = 24 * 60 * 60 * 1000;
const REQUIRED_REPLIES_FOR_EVERYONE_ACCESS = 3;

const DEFAULT_APPEARANCE: PersonalChatAppearance = {
  bgColor: "#050914",
  fontSize: "md",
  textColor: "#ffffff",
};

function getReadStorageKey(userId: string): string {
  return `pojax-read-timestamps-${userId}`;
}

function getLastOpenedMessagesKey(userId: string): string {
  return `pojax-last-opened-messages-${userId}`;
}

function getAppearanceStorageKey(userId: string | null): string {
  return `pojax-personal-chat-appearance-${userId || "guest"}`;
}

function getActiveStatusStorageKey(userId: string | null): string {
  return `pojax-active-status-${userId || "guest"}`;
}

function getBlockedUsersStorageKey(userId: string | null): string {
  return `pojax-blocked-users-${userId || "guest"}`;
}

function getPausedChatsStorageKey(userId: string | null): string {
  return `pojax-paused-chats-${userId || "guest"}`;
}

function getDisappearing24hStorageKey(userId: string | null): string {
  return `pojax-disappearing-24h-${userId || "guest"}`;
}

function getPinSecurityStorageKey(userId: string | null): string {
  return `pojax-messages-pin-security-${userId || "guest"}`;
}

function getLegacyPinStorageKey(userId: string | null): string {
  return `pojax-messages-pin-${userId || "guest"}`;
}

function getMessagesUnlockedSessionKey(userId: string | null): string {
  return `pojax-messages-pin-unlocked-${userId || "guest"}`;
}

function getReadReceiptsStorageKey(userId: string | null): string {
  return `pojax-read-receipts-${userId || "guest"}`;
}

async function hashPinCandidate(raw: string): Promise<string> {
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

function loadSavedPinHash(userId: string | null): string | null {
  if (typeof window === "undefined") return null;
  try {
    const secRaw = window.localStorage.getItem(getPinSecurityStorageKey(userId));
    if (secRaw) {
      const parsed = JSON.parse(secRaw) as { pinHash?: string };
      if (typeof parsed.pinHash === "string" && parsed.pinHash.length > 0) {
        return parsed.pinHash;
      }
    }
    const legacy = window.localStorage.getItem(getLegacyPinStorageKey(userId));
    if (legacy && /^\d{6}$/.test(legacy)) {
      return `legacy:${legacy}`;
    }
    return null;
  } catch {
    return null;
  }
}

function loadAppearance(userId: string | null): PersonalChatAppearance {
  if (typeof window === "undefined") return DEFAULT_APPEARANCE;
  try {
    const raw = window.localStorage.getItem(getAppearanceStorageKey(userId));
    if (!raw) return DEFAULT_APPEARANCE;
    const parsed = JSON.parse(raw) as Partial<PersonalChatAppearance>;
    const bgColor =
      typeof parsed.bgColor === "string" && parsed.bgColor.trim()
        ? parsed.bgColor.trim()
        : DEFAULT_APPEARANCE.bgColor;
    const fontSize =
      parsed.fontSize === "sm" ||
      parsed.fontSize === "md" ||
      parsed.fontSize === "lg"
        ? parsed.fontSize
        : DEFAULT_APPEARANCE.fontSize;
    const textColor =
      typeof parsed.textColor === "string" && parsed.textColor.trim()
        ? parsed.textColor.trim()
        : DEFAULT_APPEARANCE.textColor;
    return { bgColor, fontSize, textColor };
  } catch {
    return DEFAULT_APPEARANCE;
  }
}

function loadActiveStatusEnabled(userId: string | null): boolean {
  if (typeof window === "undefined") return true;
  try {
    const raw = window.localStorage.getItem(getActiveStatusStorageKey(userId));
    if (raw === null) return true;
    return raw === "true";
  } catch {
    return true;
  }
}

function loadReadReceiptsEnabled(userId: string | null): boolean {
  if (typeof window === "undefined") return true;
  try {
    const raw = window.localStorage.getItem(getReadReceiptsStorageKey(userId));
    if (raw === null) return true;
    return raw === "true";
  } catch {
    return true;
  }
}

function loadBlockedUserIds(userId: string | null): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(getBlockedUsersStorageKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? parsed.map((v) => String(v)).filter(Boolean)
      : [];
  } catch {
    return [];
  }
}

function saveBlockedUserIds(userId: string | null, ids: string[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      getBlockedUsersStorageKey(userId),
      JSON.stringify(Array.from(new Set(ids)))
    );
  } catch {
    // Ignore storage errors
  }
}

function loadPausedChatIds(userId: string | null): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(getPausedChatsStorageKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? parsed.map((v) => String(v)).filter(Boolean)
      : [];
  } catch {
    return [];
  }
}

function savePausedChatIds(userId: string | null, ids: string[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      getPausedChatsStorageKey(userId),
      JSON.stringify(Array.from(new Set(ids)))
    );
  } catch {
    // Ignore storage errors
  }
}

function loadDisappearing24hEnabled(userId: string | null): boolean {
  if (typeof window === "undefined") return false;
  try {
    return (
      window.localStorage.getItem(getDisappearing24hStorageKey(userId)) ===
      "true"
    );
  } catch {
    return false;
  }
}

function loadUnlockedForSession(userId: string | null): boolean {
  if (typeof window === "undefined") return false;
  try {
    return (
      window.sessionStorage.getItem(getMessagesUnlockedSessionKey(userId)) ===
      "true"
    );
  } catch {
    return false;
  }
}

function saveUnlockedForSession(userId: string | null, unlocked: boolean) {
  if (typeof window === "undefined") return;
  try {
    if (unlocked) {
      window.sessionStorage.setItem(
        getMessagesUnlockedSessionKey(userId),
        "true"
      );
    } else {
      window.sessionStorage.removeItem(getMessagesUnlockedSessionKey(userId));
    }
  } catch {
    // Ignore storage errors
  }
}

function loadReadMap(userId: string | null): Record<string, number> {
  if (!userId || typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(getReadStorageKey(userId));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const map: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed)) {
      const ts = typeof v === "number" && Number.isFinite(v) ? v : 0;
      if (ts > 0) map[k] = ts;
    }
    return map;
  } catch {
    return {};
  }
}

function saveReadMap(userId: string | null, map: Record<string, number>) {
  if (!userId || typeof window === "undefined") return;
  try {
    window.localStorage.setItem(getReadStorageKey(userId), JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

function parsePrivacyMode(raw: unknown): MessagePrivacyMode {
  if (raw === "everyone" || raw === "followers_or_following") {
    return raw;
  }
  return "followers_or_following";
}

function parseTimestampMs(raw: unknown): number {
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) {
    return raw;
  }
  if (typeof raw === "string" && raw.trim()) {
    const parsed = new Date(raw).getTime();
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return 0;
}

function sanitizeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_");
}

function generateInviteCode(): string {
  return `pj-${Math.random().toString(36).slice(2, 8)}-${Date.now()
    .toString(36)
    .slice(-4)}`;
}

function isAudioMedia(msg: PersistedChatMessage): boolean {
  if (msg.voiceNoteLabel) return false;
  const name = (msg.fileName || msg.attachmentLabel || "").toLowerCase();
  return (
    msg.fileKind === "Music / Audio" ||
    /\.(mp3|wav|ogg|m4a|aac|flac)$/.test(name)
  );
}

function isImageMedia(msg: PersistedChatMessage): boolean {
  if (msg.voiceNoteLabel || isAudioMedia(msg)) return false;
  const name = (msg.fileName || msg.attachmentLabel || "").toLowerCase();
  return (
    /\.(jpg|jpeg|png|webp|gif)$/.test(name) ||
    (msg.fileKind === "Image / Video" && !/\.(mp4|mov|webm)$/.test(name))
  );
}

function isVideoMedia(msg: PersistedChatMessage): boolean {
  if (msg.voiceNoteLabel || isAudioMedia(msg)) return false;
  const name = (msg.fileName || msg.attachmentLabel || "").toLowerCase();
  return /\.(mp4|mov|webm)$/.test(name);
}

function formatAudioDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "0:00";
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

function InlineAudioPlayer({
  src,
  onLoadSrc,
  loadLabel = "Play",
}: {
  src?: string | null;
  onLoadSrc?: () => void;
  loadLabel?: string;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  if (!src) {
    return onLoadSrc ? (
      <button
        type="button"
        onClick={onLoadSrc}
        className="inline-flex items-center gap-1.5 rounded-xl bg-black/25 px-3 py-1.5 text-xs font-black underline"
      >
        <span>▶</span>
        <span>{loadLabel}</span>
      </button>
    ) : null;
  }

  function togglePlay() {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      void el.play();
    } else {
      el.pause();
    }
  }

  function handleSeek(e: React.ChangeEvent<HTMLInputElement>) {
    const el = audioRef.current;
    const nextSec = Number(e.target.value);
    setCurrentTime(nextSec);
    if (el && Number.isFinite(nextSec)) {
      el.currentTime = nextSec;
    }
  }

  const maxSec = duration > 0 ? duration : Math.max(currentTime, 1);

  return (
    <div className="flex items-center gap-2 rounded-xl bg-black/25 px-2.5 py-2">
      <audio
        ref={audioRef}
        preload="metadata"
        src={src}
        onLoadedMetadata={() => setDuration(audioRef.current?.duration || 0)}
        onTimeUpdate={() => setCurrentTime(audioRef.current?.currentTime || 0)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        className="hidden"
      />

      <button
        type="button"
        onClick={togglePlay}
        aria-label={playing ? "Pause audio" : "Play audio"}
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-black/40 text-xs font-black text-white"
      >
        {playing ? "❚❚" : "▶"}
      </button>

      <input
        type="range"
        min={0}
        max={maxSec}
        step={0.1}
        value={Math.min(currentTime, maxSec)}
        onChange={handleSeek}
        aria-label="Audio progress"
        className="h-1.5 min-w-0 flex-1 cursor-pointer accent-white"
      />

      <span className="shrink-0 text-[10px] font-bold tabular-nums opacity-90">
        {formatAudioDuration(currentTime)} / {formatAudioDuration(duration)}
      </span>
    </div>
  );
}

function formatLoginPresence(
  activeStatusEnabled: boolean,
  isOnline: boolean,
  lastLoginAt: number,
  nowMs: number
): string {
  if (!activeStatusEnabled) return "Active status off";
  if (isOnline) return "Online";
  if (!nowMs || !lastLoginAt) return "Offline";
  const diffMs = Math.max(0, nowMs - lastLoginAt);
  const diffMinutes = Math.floor(diffMs / 60000);
  if (diffMinutes < 1) return "Just now";
  if (diffMinutes < 60) return `${diffMinutes}m`;
  const hours = Math.floor(diffMinutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  return `${days}d`;
}

function normalizeMessageRow(
  row: Record<string, unknown>,
  authedId: string,
  fallbackId: string,
  readMap: Record<string, number>
): PersistedChatMessage {
  const isDeletedForEveryone = Boolean(
    row.deleted_for_everyone ?? row.is_deleted_for_everyone ?? false
  );

  const senderId = String(
    row.sender_id || row.from_user_id || row.user_id || ""
  );
  const recipientId = String(
    row.recipient_id || row.receiver_id || row.to_user_id || ""
  );
  const body = isDeletedForEveryone
    ? ""
    : String(row.body || row.content || row.message || row.text || "");

  const rawFileName = isDeletedForEveryone
    ? undefined
    : typeof row.file_name === "string" && row.file_name.trim()
    ? row.file_name.trim()
    : undefined;
  const rawFileKind =
    typeof row.file_kind === "string" && row.file_kind.trim()
      ? row.file_kind.trim()
      : "File";
  const rawFileSize = isDeletedForEveryone
    ? ""
    : typeof row.file_size_label === "string" && row.file_size_label.trim()
    ? row.file_size_label.trim()
    : "";

  const attachmentLabel = rawFileName
    ? `${rawFileKind}: ${rawFileName}${rawFileSize ? ` (${rawFileSize})` : ""}`
    : undefined;

  const rawVnSeconds = isDeletedForEveryone
    ? undefined
    : typeof row.voice_note_seconds === "number"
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

  const storagePath = isDeletedForEveryone
    ? null
    : typeof row.storage_path === "string" && row.storage_path.trim()
    ? row.storage_path.trim()
    : null;

  const mapUrl = isDeletedForEveryone
    ? undefined
    : typeof row.map_url === "string" && row.map_url.trim()
    ? row.map_url.trim()
    : undefined;

  const staticMapUrl = isDeletedForEveryone
    ? null
    : typeof row.static_map_url === "string" && row.static_map_url.trim()
    ? row.static_map_url.trim()
    : null;

  const createdAtMs = parseTimestampMs(row.created_at);
  const timeLabel = createdAtMs
    ? new Date(createdAtMs).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      })
    : "Now";

  const isMe = senderId === authedId;
  const dbReadAt = parseTimestampMs(row.read_at);
  const dbIsRead = Boolean(row.is_read ?? false) || dbReadAt > 0;
  const localReadUntil = readMap[senderId] || 0;
  const isReadByMe =
    isMe ||
    dbIsRead ||
    (localReadUntil > 0 && (createdAtMs === 0 || createdAtMs <= localReadUntil));

  return {
    id: String(row.id || fallbackId),
    senderId,
    recipientId,
    sender: isMe ? "me" : "them",
    text: body,
    fileName: rawFileName,
    fileSizeLabel: rawFileSize || undefined,
    fileKind: rawFileKind,
    attachmentLabel,
    voiceNoteLabel,
    mediaUrl: null,
    storagePath,
    mapUrl,
    staticMapUrl,
    timeLabel,
    createdAtMs,
    isReadByMe,
    isReadByPeer: isMe ? dbIsRead : false,
    deletedForEveryone: isDeletedForEveryone,
  };
}

function buildPreviewFromMessage(msg: PersistedChatMessage): string {
  if (msg.deletedForEveryone) {
    return msg.sender === "me"
      ? "You: This message is deleted"
      : "This message is deleted";
  }
  const content =
    msg.voiceNoteLabel ||
    msg.attachmentLabel ||
    (msg.mapUrl ? "My location" : "") ||
    msg.text ||
    "Sent a message";
  return msg.sender === "me" ? `You: ${content}` : content;
}

export default function MessagesPage() {
  const [supabase] = useState(() => createClient());
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [currentUserName, setCurrentUserName] = useState("You");
  const [messagePrivacy, setMessagePrivacy] = useState<MessagePrivacyMode>(
    "followers_or_following"
  );
  const [followingIds, setFollowingIds] = useState<Set<string>>(() => new Set());
  const [followerIds, setFollowerIds] = useState<Set<string>>(() => new Set());
  const [requestsByPeerId, setRequestsByPeerId] = useState<
    Record<string, ChatRequestState>
  >({});
  const [requestDraftText, setRequestDraftText] = useState("");
  const [submittingRequest, setSubmittingRequest] = useState(false);

  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(
    () => new Set()
  );
  const [typingUserIds, setTypingUserIds] = useState<Set<string>>(
    () => new Set()
  );
  const [threads, setThreads] = useState<UserThread[]>([]);
  const [activeUserId, setActiveUserId] = useState<string | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [messages, setMessages] = useState<PersistedChatMessage[]>([]);
  const [unlockedMediaIds, setUnlockedMediaIds] = useState<Set<string>>(
    () => new Set()
  );
  const [unlockingMediaId, setUnlockingMediaId] = useState<string | null>(null);
  const [filterMode, setFilterMode] = useState<FilterMode>("all");
  const [nowMs, setNowMs] = useState<number>(0);

  const [appearance, setAppearance] =
    useState<PersonalChatAppearance>(DEFAULT_APPEARANCE);
  const [activeStatusEnabled, setActiveStatusEnabled] = useState(true);
  const [readReceiptsEnabled, setReadReceiptsEnabled] = useState(true);
  const [disappearing24hEnabled, setDisappearing24hEnabled] = useState(false);

  const [savedPinHash, setSavedPinHash] = useState<string | null>(null);
  const [pinUnlocked, setPinUnlocked] = useState(true);
  const [pinInput, setPinInput] = useState("");
  const [pinError, setPinError] = useState<string | null>(null);

  const [loadingUsers, setLoadingUsers] = useState(true);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<DeleteTarget>(null);
  const [blockPromptTarget, setBlockPromptTarget] =
    useState<BlockPromptTarget>(null);

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  const [groups, setGroups] = useState<ChatGroupItem[]>([]);
  const [activeGroupId, setActiveGroupId] = useState<string | null>(null);
  const [groupChatOpen, setGroupChatOpen] = useState(false);
  const [groupMessagesById, setGroupMessagesById] = useState<
    Record<string, GroupChatMessageItem[]>
  >({});
  const [groupMessageInput, setGroupMessageInput] = useState("");
  const [createGroupOpen, setCreateGroupOpen] = useState(false);
  const [newGroupName, setNewGroupName] = useState("");
  const [newGroupDesc, setNewGroupDesc] = useState("");
  const [newGroupAvatar, setNewGroupAvatar] = useState("");
  const [newGroupInviteIds, setNewGroupInviteIds] = useState<Set<string>>(
    () => new Set()
  );
  const [joinCodeInput, setJoinCodeInput] = useState("");
  const [groupPanelTab, setGroupPanelTab] = useState<
    "chat" | "members" | "invite" | "settings"
  >("chat");
  const [inviteFriendId, setInviteFriendId] = useState("");

  const [chatSettingsOpen, setChatSettingsOpen] = useState(false);
  const [chatNotice, setChatNotice] = useState<string | null>(null);

  // Voice & Video Call state
  const [callMode, setCallMode] = useState<CallSessionMode>("none");
  const [callPeerId, setCallPeerId] = useState<string | null>(null);
  const [isIncomingCall, setIsIncomingCall] = useState(false);
  const [incomingCallOffer, setIncomingCallOffer] =
    useState<RTCSessionDescriptionInit | null>(null);
  const [cameraOn, setCameraOn] = useState(true);
  const [micOn, setMicOn] = useState(true);

  const [selectedMsgId, setSelectedMsgId] = useState<string | null>(null);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editDraftText, setEditDraftText] = useState("");

  const longPressTimerRef = useRef<number | null>(null);
  const longPressTriggeredRef = useRef(false);
  const bottomOfMessagesRef = useRef<HTMLDivElement | null>(null);
  const presenceChannelRef = useRef<ReturnType<typeof supabase.channel> | null>(
    null
  );

  const fetchAvatarsMap = useCallback(
    async (userIds: string[]) => {
      const result = new Map<string, string | null>();
      if (userIds.length === 0) return result;

      const [{ data: pubRows }, { data: privRows }, { data: photoRows }] =
        await Promise.all([
          supabase
            .from("member_public_profiles")
            .select("*")
            .in("user_id", userIds),
          supabase.from("profiles").select("*").in("id", userIds),
          supabase
            .from("profile_photos")
            .select(
              "user_id,image_url,avatar_crop_url,is_current_avatar,created_at"
            )
            .in("user_id", userIds)
            .order("created_at", { ascending: false }),
        ]);

      const photoByUser = new Map<string, string>();
      for (const row of photoRows || []) {
        const r = row as Record<string, unknown>;
        const uid = String(r.user_id || "").trim();
        if (!uid) continue;
        const candidate = String(
          r.avatar_crop_url || r.image_url || ""
        ).trim();
        if (!candidate) continue;
        if (Boolean(r.is_current_avatar) || !photoByUser.has(uid)) {
          photoByUser.set(uid, candidate);
        }
      }

      const privAvatarByUser = new Map<string, string>();
      for (const row of privRows || []) {
        const r = row as Record<string, unknown>;
        const uid = String(r.id || r.user_id || "").trim();
        if (!uid) continue;
        const av =
          typeof r.avatar_url === "string" && r.avatar_url.trim()
            ? r.avatar_url.trim()
            : "";
        if (av && !privAvatarByUser.has(uid)) {
          privAvatarByUser.set(uid, av);
        }
      }

      const pubAvatarByUser = new Map<string, string>();
      for (const row of pubRows || []) {
        const r = row as Record<string, unknown>;
        const uid = String(r.user_id || r.id || "").trim();
        if (!uid) continue;
        const av =
          typeof r.avatar_url === "string" && r.avatar_url.trim()
            ? r.avatar_url.trim()
            : "";
        if (av && !pubAvatarByUser.has(uid)) {
          pubAvatarByUser.set(uid, av);
        }
      }

      for (const uid of userIds) {
        const resolved =
          pubAvatarByUser.get(uid) ||
          privAvatarByUser.get(uid) ||
          photoByUser.get(uid) ||
          null;
        result.set(uid, resolved);
      }

      return result;
    },
    [supabase]
  );

  const purgeExpired24hMessages = useCallback(
    async (items: PersistedChatMessage[], authedId: string | null) => {
      if (!authedId) return items;
      const cutoff = Date.now() - DISAPPEAR_24H_MS;
      const expired = items.filter(
        (m) => m.createdAtMs > 0 && m.createdAtMs < cutoff
      );
      if (expired.length === 0) return items;

      const expiredIds = expired.map((m) => m.id);
      const expiredPaths = expired
        .map((m) => m.storagePath)
        .filter((p): p is string => Boolean(p && p.trim()));

      if (expiredPaths.length > 0) {
        await supabase.storage.from(STORAGE_BUCKET).remove(expiredPaths);
      }

      const dbIds = expiredIds.filter((id) => !id.startsWith("msg-"));
      if (dbIds.length > 0) {
        await supabase.from("messages").delete().in("id", dbIds);
      }

      return items.filter((m) => !expiredIds.includes(m.id));
    },
    [supabase]
  );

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
        !m.deletedForEveryone && m.storagePath && urlMap.has(m.storagePath)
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
    if (!disappearing24hEnabled || !currentUserId) return;

    let cancelled = false;
    async function runPurge() {
      const cleaned = await purgeExpired24hMessages(messages, currentUserId);
      if (!cancelled && cleaned.length !== messages.length) {
        setMessages(cleaned);
      }
    }

    void runPurge();
    const timer = window.setInterval(() => {
      void runPurge();
    }, 60000);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [disappearing24hEnabled, currentUserId, messages, purgeExpired24hMessages]);

  useEffect(() => {
    return () => {
      if (longPressTimerRef.current !== null) {
        window.clearTimeout(longPressTimerRef.current);
      }
    };
  }, []);

  // Global Incoming Call Listener for this user
  useEffect(() => {
    if (!currentUserId) return;

    const ringChannel = supabase.channel(`pojax-ring-${currentUserId}`);

    ringChannel
      .on("broadcast", { event: "incoming-call" }, ({ payload }) => {
        const msg = payload as {
          fromUserId?: string;
          toUserId?: string;
          mode?: "voice" | "video";
          sdp?: RTCSessionDescriptionInit;
        };
        if (
          !msg ||
          msg.toUserId !== currentUserId ||
          !msg.fromUserId ||
          !msg.mode ||
          !msg.sdp
        ) {
          return;
        }

        const senderThread = threads.find((t) => t.userId === msg.fromUserId);
        if (senderThread?.blocked || senderThread?.blockedByPeer) return;

        setCallPeerId(msg.fromUserId);
        setActiveUserId(msg.fromUserId);
        setChatOpen(true);
        setIsIncomingCall(true);
        setIncomingCallOffer(msg.sdp);
        setCallMode(msg.mode);
      })
      .subscribe();

    return () => {
      void supabase.removeChannel(ringChannel);
    };
  }, [supabase, currentUserId, threads]);

  useEffect(() => {
    if (!currentUserId || !activeStatusEnabled) {
      setOnlineUserIds(new Set());
      setTypingUserIds(new Set());
      return;
    }

    const presenceChannel = supabase.channel("pojax-online-presence", {
      config: { presence: { key: currentUserId } },
    });
    presenceChannelRef.current = presenceChannel;

    const syncPresenceAndTyping = () => {
      const state = presenceChannel.presenceState() as Record<
        string,
        Array<{
          user_id?: string;
          online_at?: string;
          typing?: boolean;
          typing_to?: string | null;
        }>
      >;
      const activeIds = new Set<string>();
      const activeTypers = new Set<string>();
      const loginUpdates = new Map<string, number>();

      for (const [key, metas] of Object.entries(state)) {
        const meta = metas?.[0];
        const uid = String(meta?.user_id || key || "").trim();
        if (!uid) continue;
        activeIds.add(uid);
        const loginTs = parseTimestampMs(meta?.online_at);
        if (loginTs > 0) loginUpdates.set(uid, loginTs);
        if (meta?.typing) {
          activeTypers.add(uid);
        }
      }

      setOnlineUserIds(activeIds);
      setTypingUserIds(activeTypers);

      if (loginUpdates.size > 0) {
        setThreads((prev) =>
          prev.map((t) => {
            const seenTs = loginUpdates.get(t.userId);
            if (!seenTs) return t;
            return {
              ...t,
              isOnline: true,
              lastLoginAt: Math.max(t.lastLoginAt, seenTs),
            };
          })
        );
      }
    };

    presenceChannel
      .on("presence", { event: "sync" }, syncPresenceAndTyping)
      .on("presence", { event: "join" }, syncPresenceAndTyping)
      .on("presence", { event: "leave" }, syncPresenceAndTyping)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "member_public_profiles",
        },
        (payload) => {
          const row = payload.new as Record<string, unknown>;
          const uid = String(row.user_id || row.id || "").trim();
          if (!uid) return;

          if (uid === currentUserId && "message_privacy" in row) {
            setMessagePrivacy(parsePrivacyMode(row.message_privacy));
            return;
          }

          const dbOnline = Boolean(row.is_online ?? row.online ?? false);
          const seenAt =
            parseTimestampMs(row.last_seen_at) ||
            parseTimestampMs(row.last_active_at) ||
            parseTimestampMs(row.updated_at) ||
            Date.now();
          const freshEnough = Date.now() - seenAt <= ONLINE_WINDOW_MS;
          const nextAvatar =
            typeof row.avatar_url === "string" && row.avatar_url.trim()
              ? row.avatar_url.trim()
              : undefined;

          setThreads((prev) =>
            prev.map((t) =>
              t.userId === uid
                ? {
                    ...t,
                    avatarUrl:
                      nextAvatar !== undefined && !t.blocked && !t.blockedByPeer
                        ? nextAvatar
                        : t.avatarUrl,
                    isOnline: dbOnline && freshEnough,
                    lastLoginAt: Math.max(t.lastLoginAt, seenAt),
                  }
                : t
            )
          );
        }
      )
      .subscribe(async (status) => {
        if (status === "SUBSCRIBED") {
          await presenceChannel.track({
            user_id: currentUserId,
            online_at: new Date().toISOString(),
            typing: false,
            typing_to: null,
          });
          await supabase
            .from("member_public_profiles")
            .update({
              is_online: true,
              last_seen_at: new Date().toISOString(),
            })
            .eq("user_id", currentUserId);
        }
      });

    return () => {
      presenceChannelRef.current = null;
      void supabase.removeChannel(presenceChannel);
    };
  }, [supabase, currentUserId, activeStatusEnabled]);

  useEffect(() => {
    if (threads.length === 0) return;

    const refreshAvatars = async (targetIds?: string[]) => {
      const ids =
        targetIds && targetIds.length > 0
          ? targetIds
          : threads.map((t) => t.userId);
      const avatarMap = await fetchAvatarsMap(ids);

      setThreads((prev) =>
        prev.map((t) => {
          if (t.blocked || t.blockedByPeer) return t;
          if (!avatarMap.has(t.userId)) return t;
          const freshAvatar = avatarMap.get(t.userId) ?? t.avatarUrl;
          return { ...t, avatarUrl: freshAvatar };
        })
      );
    };

    const handleSync = (event: Event) => {
      const detail = (
        event as CustomEvent<{ actorId?: string; targetUserId?: string }>
      ).detail;
      const changed = [detail?.actorId, detail?.targetUserId].filter(
        (id): id is string => Boolean(id)
      );
      void refreshAvatars(changed);
    };

    window.addEventListener(POJAX_SYNC_EVENT, handleSync);

    const photoChannel = supabase
      .channel("pojax-messages-avatar-sync")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "profile_photos" },
        (payload) => {
          const row = (payload.new || payload.old) as { user_id?: string };
          if (row?.user_id) {
            void refreshAvatars([row.user_id]);
          }
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "profiles" },
        (payload) => {
          const row = (payload.new || payload.old) as { id?: string };
          if (row?.id) {
            void refreshAvatars([row.id]);
          }
        }
      )
      .subscribe();

    return () => {
      window.removeEventListener(POJAX_SYNC_EVENT, handleSync);
      void supabase.removeChannel(photoChannel);
    };
  }, [threads, fetchAvatarsMap, supabase]);

  const loadGroupsData = useCallback(
    async (
      authedId: string,
      profileMap: Map<
        string,
        { name: string; handle: string; avatarUrl: string | null }
      >
    ) => {
      const { data: groupRows } = await supabase
        .from("chat_groups")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(100);

      const { data: memberRows } = await supabase
        .from("chat_group_members")
        .select("*");

      const { data: gMsgRows } = await supabase
        .from("chat_group_messages")
        .select("*")
        .order("created_at", { ascending: true })
        .limit(200);

      const membersByGroup = new Map<
        string,
        Array<{
          userId: string;
          role: "admin" | "member";
          status: "active" | "invited";
        }>
      >();

      for (const m of memberRows || []) {
        const mr = m as Record<string, unknown>;
        const gid = String(mr.group_id || "");
        const uid = String(mr.user_id || "");
        if (!gid || !uid) continue;
        const role: "admin" | "member" =
          mr.role === "admin" ? "admin" : "member";
        const status: "active" | "invited" =
          mr.status === "invited" ? "invited" : "active";
        const list = membersByGroup.get(gid) || [];
        list.push({ userId: uid, role, status });
        membersByGroup.set(gid, list);
      }

      const msgsByGroup: Record<string, GroupChatMessageItem[]> = {};
      for (const gm of gMsgRows || []) {
        const gr = gm as Record<string, unknown>;
        const gid = String(gr.group_id || "");
        const sid = String(gr.sender_id || "");
        if (!gid) continue;
        const ts = parseTimestampMs(gr.created_at);
        const prof = profileMap.get(sid);
        const item: GroupChatMessageItem = {
          id: String(gr.id || `gmsg-${Date.now()}-${Math.random()}`),
          groupId: gid,
          senderId: sid,
          senderName:
            sid === authedId ? currentUserName : prof?.name || "Member",
          text: String(gr.body || ""),
          timeLabel: ts
            ? new Date(ts).toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
              })
            : "Now",
        };
        if (!msgsByGroup[gid]) msgsByGroup[gid] = [];
        msgsByGroup[gid].push(item);
      }
      setGroupMessagesById(msgsByGroup);

      const builtGroups: ChatGroupItem[] = [];
      for (const g of groupRows || []) {
        const gr = g as Record<string, unknown>;
        const gid = String(gr.id || "");
        if (!gid) continue;
        const rawMembers = membersByGroup.get(gid) || [];
        const myEntry = rawMembers.find((rm) => rm.userId === authedId);
        if (!myEntry) continue;

        const mappedMembers: GroupMemberItem[] = rawMembers.map((rm) => {
          const p = profileMap.get(rm.userId);
          return {
            userId: rm.userId,
            name:
              rm.userId === authedId ? currentUserName : p?.name || "Member",
            handle: p?.handle || "@user",
            avatarUrl: p?.avatarUrl || null,
            role: rm.role,
            status: rm.status,
          };
        });

        const latestGMsg =
          msgsByGroup[gid]?.[msgsByGroup[gid].length - 1]?.text || "";

        builtGroups.push({
          id: gid,
          name: String(gr.name || "Group Chat"),
          description: String(gr.description || ""),
          avatarUrl:
            typeof gr.avatar_url === "string" && gr.avatar_url.trim()
              ? gr.avatar_url.trim()
              : null,
          inviteCode: String(gr.invite_code || gid),
          createdBy: String(gr.created_by || ""),
          membersCanEditInfo: Boolean(gr.members_can_edit_info ?? false),
          membersCanSendMedia: Boolean(gr.members_can_send_media ?? true),
          myRole: myEntry.role,
          myStatus: myEntry.status,
          members: mappedMembers,
          lastMessageText:
            myEntry.status === "invited"
              ? "Invited to join group"
              : latestGMsg || "Group created",
        });
      }

      setGroups(builtGroups);
    },
    [supabase, currentUserName]
  );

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

        if (authedId && typeof window !== "undefined") {
          try {
            window.localStorage.setItem(
              getLastOpenedMessagesKey(authedId),
              String(Date.now())
            );
          } catch {
            // Ignore storage errors
          }
        }

        setAppearance(loadAppearance(authedId));
        const statusOn = loadActiveStatusEnabled(authedId);
        setActiveStatusEnabled(statusOn);
        setReadReceiptsEnabled(loadReadReceiptsEnabled(authedId));
        const disappearOn = loadDisappearing24hEnabled(authedId);
        setDisappearing24hEnabled(disappearOn);
        const localBlockedList = loadBlockedUserIds(authedId);
        const blockedByMeSet = new Set(localBlockedList);
        const blockedByPeerSet = new Set<string>();
        const pausedSet = new Set(loadPausedChatIds(authedId));

        const existingHash = loadSavedPinHash(authedId);
        setSavedPinHash(existingHash);
        if (existingHash) {
          setPinUnlocked(loadUnlockedForSession(authedId));
        } else {
          setPinUnlocked(true);
        }

        const readMap = loadReadMap(authedId);

        const nextFollowing = new Set<string>();
        const nextFollowers = new Set<string>();

        if (authedId) {
          const { data: blockRows } = await supabase
            .from("user_blocks")
            .select("blocker_id, blocked_id")
            .or(`blocker_id.eq.${authedId},blocked_id.eq.${authedId}`);

          if (Array.isArray(blockRows)) {
            for (const b of blockRows) {
              const br = b as Record<string, unknown>;
              const blocker = String(br.blocker_id || "");
              const blocked = String(br.blocked_id || "");
              if (blocker === authedId && blocked) {
                blockedByMeSet.add(blocked);
              }
              if (blocked === authedId && blocker) {
                blockedByPeerSet.add(blocker);
              }
            }
            saveBlockedUserIds(authedId, Array.from(blockedByMeSet));
          }

          const { data: myProfile } = await supabase
            .from("member_public_profiles")
            .select("message_privacy, full_name, username")
            .eq("user_id", authedId)
            .maybeSingle();

          if (active && myProfile) {
            const mp = myProfile as Record<string, unknown>;
            if ("message_privacy" in mp) {
              setMessagePrivacy(parsePrivacyMode(mp.message_privacy));
            }
            const myName = String(
              mp.full_name || mp.username || user?.email || "You"
            ).trim();
            if (myName) setCurrentUserName(myName);
          }

          const { data: followRows } = await supabase
            .from("follows")
            .select("follower_id, following_id")
            .or(`follower_id.eq.${authedId},following_id.eq.${authedId}`);

          if (active && Array.isArray(followRows)) {
            for (const f of followRows) {
              const row = f as Record<string, unknown>;
              const follower = String(row.follower_id || "");
              const following = String(row.following_id || "");
              if (
                follower === authedId &&
                following &&
                following !== authedId &&
                !blockedByMeSet.has(following) &&
                !blockedByPeerSet.has(following)
              ) {
                nextFollowing.add(following);
              }
              if (
                following === authedId &&
                follower &&
                follower !== authedId &&
                !blockedByMeSet.has(follower) &&
                !blockedByPeerSet.has(follower)
              ) {
                nextFollowers.add(follower);
              }
            }
            setFollowingIds(nextFollowing);
            setFollowerIds(nextFollowers);
          }

          const { data: reqRows } = await supabase
            .from("message_requests")
            .select("id, sender_id, recipient_id, status, initial_message")
            .or(`sender_id.eq.${authedId},recipient_id.eq.${authedId}`);

          if (active && Array.isArray(reqRows)) {
            const reqMap: Record<string, ChatRequestState> = {};
            for (const r of reqRows) {
              const item = r as Record<string, unknown>;
              const sId = String(item.sender_id || "");
              const rId = String(item.recipient_id || "");
              const peerId = sId === authedId ? rId : sId;
              const rawStatus = String(item.status || "pending");
              const status: ChatRequestState["status"] =
                rawStatus === "accepted" || rawStatus === "declined"
                  ? rawStatus
                  : "pending";
              if (peerId) {
                reqMap[peerId] = {
                  id: typeof item.id === "string" ? item.id : undefined,
                  senderId: sId,
                  recipientId: rId,
                  status,
                  initialMessage:
                    typeof item.initial_message === "string"
                      ? item.initial_message
                      : undefined,
                };
              }
            }
            setRequestsByPeerId(reqMap);
          }
        }

        const [
          { data: profileRows, error: profErr },
          { data: privateProfileRows },
          { data: profilePhotoRows },
        ] = await Promise.all([
          supabase.from("member_public_profiles").select("*").limit(100),
          supabase.from("profiles").select("*").limit(100),
          supabase
            .from("profile_photos")
            .select(
              "user_id,image_url,avatar_crop_url,is_current_avatar,created_at"
            )
            .order("created_at", { ascending: false })
            .limit(300),
        ]);

        if (!active || profErr) {
          setLoadingUsers(false);
          return;
        }

        const photoByUser = new Map<string, string>();
        for (const pRow of profilePhotoRows || []) {
          const pr = pRow as Record<string, unknown>;
          const uid = String(pr.user_id || "").trim();
          if (!uid) continue;
          const candidate = String(
            pr.avatar_crop_url || pr.image_url || ""
          ).trim();
          if (!candidate) continue;
          if (Boolean(pr.is_current_avatar) || !photoByUser.has(uid)) {
            photoByUser.set(uid, candidate);
          }
        }

        const privByUser = new Map<string, Record<string, unknown>>();
        for (const row of privateProfileRows || []) {
          const pr = row as Record<string, unknown>;
          const uid = String(pr.id || pr.user_id || "").trim();
          if (uid && !privByUser.has(uid)) {
            privByUser.set(uid, pr);
          }
        }

        const baseNow = Date.now();
        const dedupedByUserId = new Map<string, UserThread>();
        const profileLookup = new Map<
          string,
          { name: string; handle: string; avatarUrl: string | null }
        >();

        for (const row of profileRows || []) {
          const r = row as Record<string, unknown>;
          const uid = String(r.user_id || r.id || "").trim();
          if (!uid) continue;

          const priv = privByUser.get(uid) ?? {};
          const isPrivate = Boolean(r.is_private);
          const rawUsername = String(r.username || priv.username || "")
            .trim()
            .replace(/^@+/, "");
          const realName = String(
            r.full_name ||
              r.display_name ||
              r.name ||
              priv.full_name ||
              priv.display_name ||
              rawUsername ||
              "User"
          ).trim();

          const rawAvatar =
            (typeof r.avatar_url === "string" && r.avatar_url.trim()) ||
            (typeof priv.avatar_url === "string" && priv.avatar_url.trim()) ||
            photoByUser.get(uid) ||
            null;

          profileLookup.set(uid, {
            name: isPrivate ? "Private Account" : realName,
            handle: isPrivate
              ? "@private"
              : rawUsername
              ? `@${rawUsername}`
              : "@user",
            avatarUrl: rawAvatar,
          });

          if (uid === authedId) continue;

          const isBlockedByMe = blockedByMeSet.has(uid);
          const isBlockedByPeer = blockedByPeerSet.has(uid);
          const disconnected = isBlockedByMe || isBlockedByPeer;

          const lastLoginAt =
            parseTimestampMs(r.last_seen_at) ||
            parseTimestampMs(r.last_sign_in_at) ||
            parseTimestampMs(r.last_active_at) ||
            parseTimestampMs(r.updated_at) ||
            0;

          const explicitlyOnline = Boolean(r.is_online ?? r.online ?? false);
          const recentlyActive =
            lastLoginAt > 0 && baseNow - lastLoginAt <= ONLINE_WINDOW_MS;

          const nextThread: UserThread = {
            userId: uid,
            name: isPrivate ? "Private Account" : realName,
            handle: isPrivate
              ? "@private"
              : rawUsername
              ? `@${rawUsername}`
              : "@user",
            avatarUrl: disconnected ? null : rawAvatar,
            isPrivate,
            messagePrivacy: parsePrivacyMode(r.message_privacy),
            isOnline:
              !disconnected && statusOn
                ? explicitlyOnline && recentlyActive
                : false,
            lastLoginAt: disconnected ? 0 : lastLoginAt,
            lastMessageAt: 0,
            unreadCount: 0,
            messageCount: 0,
            myReplyCount: 0,
            starred: false,
            blocked: isBlockedByMe,
            blockedByPeer: isBlockedByPeer,
            paused: pausedSet.has(uid),
            restricted: false,
            allowsDistance: !disconnected && !isPrivate,
            coords: null,
            previewText: isBlockedByMe
              ? "Blocked everywhere"
              : "Start Conversation",
          };

          dedupedByUserId.set(uid, nextThread);
        }

        const mappedUsers = Array.from(dedupedByUserId.values());
        setThreads(mappedUsers);

        if (authedId) {
          await loadGroupsData(authedId, profileLookup);

          const { data: msgRows, error: msgErr } = await supabase
            .from("messages")
            .select("*")
            .order("created_at", { ascending: true })
            .limit(100);

          if (!active || msgErr || !Array.isArray(msgRows)) return;

          let parsed: PersistedChatMessage[] = msgRows
            .map((row, i) =>
              normalizeMessageRow(
                row as Record<string, unknown>,
                authedId,
                `db-msg-${i}`,
                readMap
              )
            )
            .filter(
              (m) =>
                Boolean(m.id) &&
                (m.senderId === authedId || m.recipientId === authedId)
            );

          if (disappearOn) {
            parsed = await purgeExpired24hMessages(parsed, authedId);
          }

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
              const unreadIncoming = threadMsgs.filter(
                (m) => m.sender === "them" && !m.isReadByMe
              );
              const myReplies = threadMsgs.filter(
                (m) => m.senderId === authedId && m.recipientId === t.userId
              ).length;
              const latest = threadMsgs[threadMsgs.length - 1];
              const latestTs = latest
                ? latest.createdAtMs || baseNow - threadMsgs.length * 1000
                : 0;
              return {
                ...t,
                messageCount: threadMsgs.length,
                myReplyCount: myReplies,
                unreadCount: t.blocked || t.paused ? 0 : unreadIncoming.length,
                lastMessageAt: latestTs,
                previewText: t.blocked
                  ? "Blocked everywhere"
                  : latest
                  ? buildPreviewFromMessage(latest)
                  : "Start Conversation",
              };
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
  }, [
    supabase,
    attachSignedUrlsToMessages,
    purgeExpired24hMessages,
    loadGroupsData,
  ]);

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
          const readMap = loadReadMap(currentUserId);
          const normalized = normalizeMessageRow(
            row,
            currentUserId,
            `rt-${Date.now()}`,
            readMap
          );

          if (
            !normalized.id ||
            !normalized.senderId ||
            normalized.recipientId !== currentUserId
          ) {
            return;
          }

          const senderThread = threads.find(
            (t) => t.userId === normalized.senderId
          );
          if (senderThread?.blocked || senderThread?.blockedByPeer) {
            return;
          }

          const isCurrentlyOpen =
            chatOpen && activeUserId === normalized.senderId;

          const signedUrl =
            !normalized.deletedForEveryone && normalized.storagePath
              ? await createSignedUrlForPath(normalized.storagePath)
              : null;
          const createdMs = normalized.createdAtMs || Date.now();
          const hydrated: PersistedChatMessage = {
            ...normalized,
            mediaUrl: signedUrl,
            isReadByMe: isCurrentlyOpen ? true : normalized.isReadByMe,
          };

          if (isCurrentlyOpen) {
            const nextMap = {
              ...readMap,
              [normalized.senderId]: Math.max(
                readMap[normalized.senderId] || 0,
                createdMs
              ),
            };
            saveReadMap(currentUserId, nextMap);
          }

          setMessages((prev) => {
            if (prev.some((m) => m.id === hydrated.id)) return prev;
            return [...prev, hydrated];
          });

          setThreads((prev) =>
            prev.map((t) => {
              if (t.userId !== hydrated.senderId) return t;
              return {
                ...t,
                isOnline: activeStatusEnabled ? true : false,
                lastLoginAt: Math.max(t.lastLoginAt, createdMs),
                lastMessageAt: createdMs,
                messageCount: t.messageCount + 1,
                previewText: buildPreviewFromMessage(hydrated),
                unreadCount:
                  isCurrentlyOpen || t.paused ? 0 : t.unreadCount + 1,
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

          const senderId = String(
            nextRow.sender_id || nextRow.from_user_id || nextRow.user_id || ""
          );
          const recipientId = String(
            nextRow.recipient_id || nextRow.receiver_id || nextRow.to_user_id || ""
          );
          if (senderId !== currentUserId && recipientId !== currentUserId) {
            return;
          }

          const isDeletedForEveryone = Boolean(
            nextRow.deleted_for_everyone ??
              nextRow.is_deleted_for_everyone ??
              false
          );

          if (isDeletedForEveryone) {
            setSelectedMsgId((curr) => (curr === updatedId ? null : curr));
            setMessages((prev) =>
              prev.map((m) =>
                m.id === updatedId
                  ? {
                      ...m,
                      deletedForEveryone: true,
                      text: "",
                      fileName: undefined,
                      fileSizeLabel: undefined,
                      attachmentLabel: undefined,
                      voiceNoteLabel: undefined,
                      mediaUrl: null,
                      storagePath: null,
                      mapUrl: undefined,
                      staticMapUrl: null,
                    }
                  : m
              )
            );
            return;
          }

          const nextBody =
            typeof nextRow.body === "string"
              ? nextRow.body
              : typeof nextRow.content === "string"
              ? nextRow.content
              : undefined;

          const nextIsRead = Boolean(nextRow.is_read ?? false);

          setMessages((prev) =>
            prev.map((m) => {
              if (m.id !== updatedId) return m;
              return {
                ...m,
                text: nextBody !== undefined ? nextBody : m.text,
                edited: nextBody !== undefined ? true : m.edited,
                isReadByPeer:
                  senderId === currentUserId ? nextIsRead : m.isReadByPeer,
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

          setSelectedMsgId((curr) => (curr === deletedId ? null : curr));
          setMessages((prev) => prev.filter((m) => m.id !== deletedId));
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [
    supabase,
    currentUserId,
    activeUserId,
    chatOpen,
    activeStatusEnabled,
    threads,
    createSignedUrlForPath,
  ]);

  const getFollowState = useCallback(
    (peerId: string): "friends" | "following" | "follow_back" | "none" => {
      const followsThem = followingIds.has(peerId);
      const followsMe = followerIds.has(peerId);
      if (followsThem && followsMe) return "friends";
      if (followsThem) return "following";
      if (followsMe) return "follow_back";
      return "none";
    },
    [followingIds, followerIds]
  );

  async function handleFollowToggle(peerId: string) {
    if (!currentUserId || peerId === currentUserId) return;
    const peer = threads.find((t) => t.userId === peerId);
    if (peer?.blocked || peer?.blockedByPeer) {
      setChatNotice("Unblock this person first to reconnect.");
      return;
    }

    const alreadyFollowing = followingIds.has(peerId);

    if (alreadyFollowing) {
      await Promise.all([
        supabase
          .from("follows")
          .delete()
          .eq("follower_id", currentUserId)
          .eq("following_id", peerId),
        supabase
          .from("user_follows")
          .delete()
          .eq("follower_id", currentUserId)
          .eq("following_id", peerId),
      ]);

      setFollowingIds((prev) => {
        const next = new Set(prev);
        next.delete(peerId);
        return next;
      });
    } else {
      await Promise.all([
        supabase.from("follows").upsert(
          {
            follower_id: currentUserId,
            following_id: peerId,
          },
          { onConflict: "follower_id,following_id" }
        ),
        supabase.from("user_follows").upsert(
          {
            follower_id: currentUserId,
            following_id: peerId,
          },
          { onConflict: "follower_id,following_id" }
        ),
      ]);

      setFollowingIds((prev) => {
        const next = new Set(prev);
        next.add(peerId);
        return next;
      });
    }
  }

  const canPeerSeeMyPrivateInfoAndStatus = useCallback(
    (peerId: string): boolean => {
      const peer = threads.find((t) => t.userId === peerId);
      if (peer?.blocked || peer?.blockedByPeer) return false;
      const state = getFollowState(peerId);
      if (state === "friends") return true;
      if (messagePrivacy === "followers_or_following") {
        return state === "following" || state === "follow_back";
      }
      const myRepliesToPeer = messages.filter(
        (m) => m.senderId === currentUserId && m.recipientId === peerId
      ).length;
      return myRepliesToPeer >= REQUIRED_REPLIES_FOR_EVERYONE_ACCESS;
    },
    [threads, getFollowState, messagePrivacy, messages, currentUserId]
  );

  const enrichedThreads = useMemo(() => {
    return threads.map((t) => {
      if (!activeStatusEnabled || t.blocked || t.blockedByPeer) {
        return { ...t, isOnline: false };
      }
      const inPresenceChannel = onlineUserIds.has(t.userId);
      const recentHeartbeat =
        t.isOnline &&
        t.lastLoginAt > 0 &&
        nowMs > 0 &&
        nowMs - t.lastLoginAt <= ONLINE_WINDOW_MS;
      return {
        ...t,
        isOnline: inPresenceChannel || recentHeartbeat,
      };
    });
  }, [threads, onlineUserIds, activeStatusEnabled, nowMs]);

  const friendsList = useMemo(
    () =>
      enrichedThreads.filter(
        (t) =>
          !t.blocked &&
          !t.blockedByPeer &&
          followingIds.has(t.userId) &&
          followerIds.has(t.userId)
      ),
    [enrichedThreads, followingIds, followerIds]
  );

  const activeThreads = useMemo(() => {
    return enrichedThreads
      .filter((t) => {
        const isFriend =
          followingIds.has(t.userId) && followerIds.has(t.userId);
        const hasReq = Boolean(requestsByPeerId[t.userId]);
        return t.messageCount > 0 || isFriend || hasReq || t.blocked;
      })
      .sort((a, b) => {
        const aHasMsg = a.messageCount > 0 ? 1 : 0;
        const bHasMsg = b.messageCount > 0 ? 1 : 0;
        if (aHasMsg !== bHasMsg) return bHasMsg - aHasMsg;
        if (a.lastMessageAt !== b.lastMessageAt) {
          return b.lastMessageAt - a.lastMessageAt;
        }
        return b.lastLoginAt - a.lastLoginAt;
      });
  }, [enrichedThreads, followingIds, followerIds, requestsByPeerId]);

  const visibleThreads = useMemo(() => {
    if (filterMode === "unread") {
      return activeThreads.filter((t) => t.unreadCount > 0);
    }
    if (filterMode === "starred") {
      return activeThreads.filter((t) => t.starred);
    }
    return activeThreads;
  }, [activeThreads, filterMode]);

  const suggestedPeople = useMemo(() => {
    return enrichedThreads
      .filter(
        (t) =>
          !t.blocked &&
          !t.blockedByPeer &&
          !(followingIds.has(t.userId) && followerIds.has(t.userId))
      )
      .slice(0, 6);
  }, [enrichedThreads, followingIds, followerIds]);

  const liveSearchSuggestions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase().replace(/^@+/, "");
    const pool = enrichedThreads
      .filter((t) => !t.blocked && !t.blockedByPeer)
      .sort((a, b) => {
        const aFriend =
          followingIds.has(a.userId) && followerIds.has(a.userId) ? 1 : 0;
        const bFriend =
          followingIds.has(b.userId) && followerIds.has(b.userId) ? 1 : 0;
        return bFriend - aFriend;
      });
    if (!q) return pool.slice(0, 8);
    return pool.filter((t) => {
      const parts = t.name.toLowerCase().split(/\s+/);
      return (
        parts.some((p) => p.startsWith(q)) ||
        t.name.toLowerCase().includes(q) ||
        t.handle.toLowerCase().includes(q)
      );
    });
  }, [enrichedThreads, searchQuery, followingIds, followerIds]);

  const activeThread = useMemo(
    () => enrichedThreads.find((t) => t.userId === activeUserId) || null,
    [enrichedThreads, activeUserId]
  );

  const callPeerThread = useMemo(
    () =>
      enrichedThreads.find((t) => t.userId === (callPeerId || activeUserId)) ||
      null,
    [enrichedThreads, callPeerId, activeUserId]
  );

  const activeGroup = useMemo(
    () => groups.find((g) => g.id === activeGroupId) || null,
    [groups, activeGroupId]
  );

  const totalUnread = useMemo(
    () => activeThreads.reduce((sum, t) => sum + t.unreadCount, 0),
    [activeThreads]
  );

  const favoriteMessageSendersCount = useMemo(
    () => activeThreads.filter((t) => t.starred).length,
    [activeThreads]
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

  useEffect(() => {
    if (!chatOpen || !activeThread) return;
    bottomOfMessagesRef.current?.scrollIntoView({ behavior: "auto" });
  }, [chatOpen, activeThread, threadMessages.length]);

  const activeRequest = useMemo(() => {
    if (!activeThread) return undefined;
    return requestsByPeerId[activeThread.userId];
  }, [activeThread, requestsByPeerId]);

  const requiresChatRequest = useMemo(() => {
    if (!activeThread || !currentUserId) return false;
    if (
      activeThread.blocked ||
      activeThread.blockedByPeer ||
      activeThread.restricted ||
      activeThread.paused
    ) {
      return false;
    }
    const fState = getFollowState(activeThread.userId);
    if (fState === "friends") return false;
    if (activeThread.messagePrivacy === "everyone") return false;
    return activeRequest?.status !== "accepted";
  }, [activeThread, currentUserId, getFollowState, activeRequest]);

  const canPeerSeeMyDetails = useMemo(() => {
    if (!activeThread) return false;
    return canPeerSeeMyPrivateInfoAndStatus(activeThread.userId);
  }, [activeThread, canPeerSeeMyPrivateInfoAndStatus]);

  const peerIsTypingNow = useMemo(() => {
    if (
      !activeThread ||
      !activeStatusEnabled ||
      !canPeerSeeMyDetails ||
      activeThread.blocked ||
      activeThread.blockedByPeer
    ) {
      return false;
    }
    return typingUserIds.has(activeThread.userId);
  }, [activeThread, activeStatusEnabled, canPeerSeeMyDetails, typingUserIds]);

  const blockedReason = useMemo(() => {
    if (!currentUserId) {
      return "Sign in to send messages on POJAX T-N.";
    }
    if (!activeThread) {
      return "Select a person from the list or search at the top to start a chat.";
    }
    if (activeThread.blocked) {
      return `You blocked ${activeThread.name} everywhere. Tap their name or Settings to unblock and reconnect.`;
    }
    if (activeThread.blockedByPeer) {
      return `You are disconnected from ${activeThread.name}.`;
    }
    if (activeThread.paused) {
      return `Chat with ${activeThread.name} is paused. Resume chat in Settings to send messages.`;
    }
    if (activeThread.restricted) {
      return `${activeThread.name} is restricted in this chat.`;
    }
    if (requiresChatRequest) {
      return activeRequest?.status === "pending" &&
        activeRequest.senderId === currentUserId
        ? `Chat request sent to ${activeThread.name}.`
        : `Send a chat request to ${activeThread.name} to open this conversation.`;
    }
    return null;
  }, [currentUserId, activeThread, requiresChatRequest, activeRequest]);

  const handleTypingChange = useCallback(
    (isTyping: boolean) => {
      const ch = presenceChannelRef.current;
      if (!ch || !currentUserId || !activeStatusEnabled) return;
      void ch.track({
        user_id: currentUserId,
        online_at: new Date().toISOString(),
        typing: isTyping,
        typing_to: isTyping ? activeUserId : null,
      });
    },
    [currentUserId, activeStatusEnabled, activeUserId]
  );

  const handleStartCall = useCallback(
    async (mode: "voice" | "video") => {
      if (!activeThread || !currentUserId || blockedReason) {
        if (blockedReason) setChatNotice(blockedReason);
        return;
      }

      setCallPeerId(activeThread.userId);
      setIsIncomingCall(false);
      setIncomingCallOffer(null);
      setCallMode(mode);

      const ringCh = supabase.channel(`pojax-ring-${activeThread.userId}`);
      ringCh.subscribe(async (status) => {
        if (status === "SUBSCRIBED") {
          await ringCh.send({
            type: "broadcast",
            event: "incoming-call",
            payload: {
              fromUserId: currentUserId,
              toUserId: activeThread.userId,
              mode,
              sdp: { type: "offer", sdp: "ring" },
            },
          });
          void supabase.removeChannel(ringCh);
        }
      });
    },
    [activeThread, currentUserId, blockedReason, supabase]
  );

  async function handleSendChatRequest(e: React.FormEvent) {
    e.preventDefault();
    if (!currentUserId || !activeThread || submittingRequest) return;
    if (activeThread.blocked || activeThread.blockedByPeer) return;
    setSubmittingRequest(true);
    try {
      const initialNote =
        requestDraftText.trim() || `Hi ${activeThread.name}, can we chat?`;
      const { data } = await supabase
        .from("message_requests")
        .upsert(
          {
            sender_id: currentUserId,
            recipient_id: activeThread.userId,
            status: "pending",
            initial_message: initialNote,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "sender_id,recipient_id" }
        )
        .select("id, sender_id, recipient_id, status, initial_message")
        .single();

      setRequestsByPeerId((prev) => ({
        ...prev,
        [activeThread.userId]: {
          id: typeof data?.id === "string" ? data.id : undefined,
          senderId: currentUserId,
          recipientId: activeThread.userId,
          status: "pending",
          initialMessage: initialNote,
        },
      }));
      setRequestDraftText("");
      setChatNotice(`Chat request sent to ${activeThread.name}.`);
    } finally {
      setSubmittingRequest(false);
    }
  }

  async function handleRespondToChatRequest(
    peerId: string,
    decision: "accepted" | "declined"
  ) {
    if (!currentUserId) return;
    await supabase
      .from("message_requests")
      .update({
        status: decision,
        updated_at: new Date().toISOString(),
      })
      .eq("sender_id", peerId)
      .eq("recipient_id", currentUserId);

    setRequestsByPeerId((prev) => {
      const existing = prev[peerId];
      return {
        ...prev,
        [peerId]: {
          id: existing?.id,
          senderId: peerId,
          recipientId: currentUserId,
          status: decision,
          initialMessage: existing?.initialMessage,
        },
      };
    });
    setChatNotice(
      decision === "accepted"
        ? "Chat request accepted. You can chat now."
        : "Chat request declined."
    );
  }

  const markThreadAsRead = useCallback(
    (userId: string) => {
      const readAt = Date.now();
      const currentMap = loadReadMap(currentUserId);
      const nextMap = {
        ...currentMap,
        [userId]: Math.max(currentMap[userId] || 0, readAt),
      };
      saveReadMap(currentUserId, nextMap);

      setMessages((prev) =>
        prev.map((m) =>
          m.sender === "them" && m.senderId === userId
            ? { ...m, isReadByMe: true }
            : m
        )
      );

      setThreads((prev) =>
        prev.map((t) => (t.userId === userId ? { ...t, unreadCount: 0 } : t))
      );

      if (currentUserId && readReceiptsEnabled) {
        void supabase
          .from("messages")
          .update({ read_at: new Date(readAt).toISOString(), is_read: true })
          .eq("sender_id", userId)
          .eq("recipient_id", currentUserId);
      }
    },
    [currentUserId, readReceiptsEnabled, supabase]
  );

  const openPersonChat = useCallback(
    (userId: string) => {
      setActiveUserId(userId);
      setChatOpen(true);
      setGroupChatOpen(false);
      setChatSettingsOpen(false);
      setSearchOpen(false);
      setSelectedMsgId(null);
      setEditingMsgId(null);
      setChatNotice(null);
      markThreadAsRead(userId);
    },
    [markThreadAsRead]
  );

  async function handleCreateGroup(e: React.FormEvent) {
    e.preventDefault();
    if (!currentUserId || !newGroupName.trim()) return;
    const code = generateInviteCode();

    const { data: created, error } = await supabase
      .from("chat_groups")
      .insert({
        name: newGroupName.trim(),
        description: newGroupDesc.trim(),
        avatar_url: newGroupAvatar.trim() || null,
        invite_code: code,
        created_by: currentUserId,
        members_can_edit_info: false,
        members_can_send_media: true,
      })
      .select("*")
      .single();

    if (error || !created) return;
    const gid = String((created as Record<string, unknown>).id);

    const memberInserts: Array<{
      group_id: string;
      user_id: string;
      role: "admin" | "member";
      status: "active" | "invited";
      invited_by: string | null;
    }> = [
      {
        group_id: gid,
        user_id: currentUserId,
        role: "admin",
        status: "active",
        invited_by: null,
      },
    ];

    for (const invitedUid of newGroupInviteIds) {
      if (invitedUid && invitedUid !== currentUserId) {
        memberInserts.push({
          group_id: gid,
          user_id: invitedUid,
          role: "member",
          status: "invited",
          invited_by: currentUserId,
        });
      }
    }

    await supabase.from("chat_group_members").insert(memberInserts);

    const builtMembers: GroupMemberItem[] = memberInserts.map((m) => {
      const found = enrichedThreads.find((t) => t.userId === m.user_id);
      return {
        userId: m.user_id,
        name:
          m.user_id === currentUserId
            ? currentUserName
            : found?.name || "Member",
        handle: found?.handle || "@user",
        avatarUrl: found?.avatarUrl || null,
        role: m.role,
        status: m.status,
      };
    });

    const newItem: ChatGroupItem = {
      id: gid,
      name: newGroupName.trim(),
      description: newGroupDesc.trim(),
      avatarUrl: newGroupAvatar.trim() || null,
      inviteCode: code,
      createdBy: currentUserId,
      membersCanEditInfo: false,
      membersCanSendMedia: true,
      myRole: "admin",
      myStatus: "active",
      members: builtMembers,
      lastMessageText: "Group created",
    };

    setGroups((prev) => [newItem, ...prev]);
    setNewGroupName("");
    setNewGroupDesc("");
    setNewGroupAvatar("");
    setNewGroupInviteIds(new Set());
    setCreateGroupOpen(false);
    setActiveGroupId(gid);
    setGroupPanelTab("chat");
    setGroupChatOpen(true);
  }

  async function handleJoinGroupByCode(rawCode: string) {
    if (!currentUserId) return;
    const cleanCode = rawCode.trim();
    if (!cleanCode) return;

    const { data: gRow } = await supabase
      .from("chat_groups")
      .select("*")
      .eq("invite_code", cleanCode)
      .maybeSingle();

    if (!gRow) {
      setChatNotice("No group found for that invite link or QR code.");
      return;
    }

    const gr = gRow as Record<string, unknown>;
    const gid = String(gr.id);

    await supabase.from("chat_group_members").upsert(
      {
        group_id: gid,
        user_id: currentUserId,
        role: "member",
        status: "active",
        invited_by: null,
      },
      { onConflict: "group_id,user_id" }
    );

    setGroups((prev) => {
      const exists = prev.some((x) => x.id === gid);
      if (exists) {
        return prev.map((x) =>
          x.id === gid ? { ...x, myStatus: "active" } : x
        );
      }
      return [
        {
          id: gid,
          name: String(gr.name || "Group Chat"),
          description: String(gr.description || ""),
          avatarUrl: typeof gr.avatar_url === "string" ? gr.avatar_url : null,
          inviteCode: String(gr.invite_code || cleanCode),
          createdBy: String(gr.created_by || ""),
          membersCanEditInfo: Boolean(gr.members_can_edit_info ?? false),
          membersCanSendMedia: Boolean(gr.members_can_send_media ?? true),
          myRole: "member",
          myStatus: "active",
          members: [
            {
              userId: currentUserId,
              name: currentUserName,
              handle: "@you",
              avatarUrl: null,
              role: "member",
              status: "active",
            },
          ],
          lastMessageText: "Joined via invite link / QR code",
        },
        ...prev,
      ];
    });

    setJoinCodeInput("");
    setActiveGroupId(gid);
    setGroupPanelTab("chat");
    setGroupChatOpen(true);
    setChatNotice(`Joined ${String(gr.name || "group")}.`);
  }

  async function handleRespondGroupInvite(groupId: string, accept: boolean) {
    if (!currentUserId) return;
    if (accept) {
      await supabase
        .from("chat_group_members")
        .update({ status: "active" })
        .eq("group_id", groupId)
        .eq("user_id", currentUserId);

      setGroups((prev) =>
        prev.map((g) =>
          g.id === groupId
            ? {
                ...g,
                myStatus: "active",
                lastMessageText: "Group active",
                members: g.members.map((m) =>
                  m.userId === currentUserId ? { ...m, status: "active" } : m
                ),
              }
            : g
        )
      );
      setActiveGroupId(groupId);
      setGroupChatOpen(true);
    } else {
      await supabase
        .from("chat_group_members")
        .delete()
        .eq("group_id", groupId)
        .eq("user_id", currentUserId);

      setGroups((prev) => prev.filter((g) => g.id !== groupId));
      if (activeGroupId === groupId) {
        setGroupChatOpen(false);
        setActiveGroupId(null);
      }
    }
  }

  async function handleInviteFriendToGroup(e: React.FormEvent) {
    e.preventDefault();
    if (!currentUserId || !activeGroup || !inviteFriendId) return;
    if (activeGroup.myRole !== "admin") return;

    await supabase.from("chat_group_members").upsert(
      {
        group_id: activeGroup.id,
        user_id: inviteFriendId,
        role: "member",
        status: "invited",
        invited_by: currentUserId,
      },
      { onConflict: "group_id,user_id" }
    );

    const friend = enrichedThreads.find((t) => t.userId === inviteFriendId);
    setGroups((prev) =>
      prev.map((g) => {
        if (g.id !== activeGroup.id) return g;
        const without = g.members.filter((m) => m.userId !== inviteFriendId);
        return {
          ...g,
          members: [
            ...without,
            {
              userId: inviteFriendId,
              name: friend?.name || "Member",
              handle: friend?.handle || "@user",
              avatarUrl: friend?.avatarUrl || null,
              role: "member",
              status: "invited",
            },
          ],
        };
      })
    );
    setInviteFriendId("");
    setChatNotice(`Invited ${friend?.name || "person"} to accept joining.`);
  }

  async function handlePromoteMemberToAdmin(targetUid: string) {
    if (!activeGroup || activeGroup.myRole !== "admin") return;
    await supabase
      .from("chat_group_members")
      .update({ role: "admin" })
      .eq("group_id", activeGroup.id)
      .eq("user_id", targetUid);

    setGroups((prev) =>
      prev.map((g) =>
        g.id === activeGroup.id
          ? {
              ...g,
              members: g.members.map((m) =>
                m.userId === targetUid ? { ...m, role: "admin" } : m
              ),
            }
          : g
      )
    );
  }

  async function handleRemoveMemberFromGroup(targetUid: string) {
    if (!activeGroup || activeGroup.myRole !== "admin") return;
    await supabase
      .from("chat_group_members")
      .delete()
      .eq("group_id", activeGroup.id)
      .eq("user_id", targetUid);

    setGroups((prev) =>
      prev.map((g) =>
        g.id === activeGroup.id
          ? {
              ...g,
              members: g.members.filter((m) => m.userId !== targetUid),
            }
          : g
      )
    );
  }

  async function handleLeaveGroup(groupId: string) {
    if (!currentUserId) return;
    await supabase
      .from("chat_group_members")
      .delete()
      .eq("group_id", groupId)
      .eq("user_id", currentUserId);

    setGroups((prev) => prev.filter((g) => g.id !== groupId));
    if (activeGroupId === groupId) {
      setGroupChatOpen(false);
      setActiveGroupId(null);
    }
  }

  async function handleToggleGroupAdminSetting(
    field: "members_can_edit_info" | "members_can_send_media"
  ) {
    if (!activeGroup || activeGroup.myRole !== "admin") return;
    const nextVal =
      field === "members_can_edit_info"
        ? !activeGroup.membersCanEditInfo
        : !activeGroup.membersCanSendMedia;

    await supabase
      .from("chat_groups")
      .update({ [field]: nextVal })
      .eq("id", activeGroup.id);

    setGroups((prev) =>
      prev.map((g) =>
        g.id === activeGroup.id
          ? {
              ...g,
              membersCanEditInfo:
                field === "members_can_edit_info"
                  ? nextVal
                  : g.membersCanEditInfo,
              membersCanSendMedia:
                field === "members_can_send_media"
                  ? nextVal
                  : g.membersCanSendMedia,
            }
          : g
      )
    );
  }

  async function handleSendGroupMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!currentUserId || !activeGroup || !groupMessageInput.trim()) return;
    if (activeGroup.myStatus !== "active") return;

    const text = groupMessageInput.trim();
    setGroupMessageInput("");

    const { data: inserted } = await supabase
      .from("chat_group_messages")
      .insert({
        group_id: activeGroup.id,
        sender_id: currentUserId,
        body: text,
      })
      .select("*")
      .single();

    const newMsg: GroupChatMessageItem = {
      id: String(
        (inserted as Record<string, unknown> | null)?.id || `g-${Date.now()}`
      ),
      groupId: activeGroup.id,
      senderId: currentUserId,
      senderName: currentUserName,
      text,
      timeLabel: new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      }),
    };

    setGroupMessagesById((prev) => ({
      ...prev,
      [activeGroup.id]: [...(prev[activeGroup.id] || []), newMsg],
    }));

    setGroups((prev) =>
      prev.map((g) =>
        g.id === activeGroup.id ? { ...g, lastMessageText: text } : g
      )
    );

    const allowedMentionIds = await resolveAllowedMentionUserIds(supabase, {
      text,
      actorId: currentUserId,
      followerIds,
    });

    if (allowedMentionIds.length > 0) {
      await notifyCommentReplyAndMention(supabase, {
        actorId: currentUserId,
        actorName: currentUserName,
        commentAuthorId: currentUserId,
        mentionedUserIds: allowedMentionIds,
        targetUrl: "/messages",
        contentId: activeGroup.id,
      });
    }
  }

  function toggleStar(userId: string) {
    setThreads((prev) =>
      prev.map((t) => {
        if (t.userId !== userId) return t;
        const nextStarred = !t.starred;
        setChatNotice(
          nextStarred
            ? `Marked ${t.name} as a favorite.`
            : `Removed ${t.name} from favorites.`
        );
        return { ...t, starred: nextStarred };
      })
    );
  }

  function handleTogglePauseChat(userId: string) {
    setThreads((prev) => {
      const updated = prev.map((t) => {
        if (t.userId !== userId) return t;
        const nextPaused = !t.paused;
        setChatNotice(
          nextPaused
            ? `Paused chat with ${t.name}. Notifications and sending are paused.`
            : `Resumed chat with ${t.name}.`
        );
        return { ...t, paused: nextPaused };
      });
      savePausedChatIds(
        currentUserId,
        updated.filter((t) => t.paused).map((t) => t.userId)
      );
      return updated;
    });
    setChatSettingsOpen(false);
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

  async function handleDownloadMessageMedia(
    msg: PersistedChatMessage,
    unlockBlur = false
  ) {
    if (msg.deletedForEveryone) return;
    setSelectedMsgId(null);
    setUnlockingMediaId(msg.id);

    try {
      const url =
        msg.mediaUrl ||
        (msg.storagePath ? await createSignedUrlForPath(msg.storagePath) : null);
      if (!url) return;

      if (msg.storagePath && !msg.mediaUrl) {
        setMessages((prev) =>
          prev.map((m) => (m.id === msg.id ? { ...m, mediaUrl: url } : m))
        );
      }

      const fallbackName = msg.fileName || "attachment";
      try {
        const response = await fetch(url);
        const blob = await response.blob();
        const objectUrl = window.URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = objectUrl;
        link.download = fallbackName;
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => window.URL.revokeObjectURL(objectUrl), 1500);
      } catch {
        const link = document.createElement("a");
        link.href = url;
        link.download = fallbackName;
        document.body.appendChild(link);
        link.click();
        link.remove();
      }

      if (unlockBlur) {
        setUnlockedMediaIds((prev) => {
          const next = new Set(prev);
          next.add(msg.id);
          return next;
        });
      }
    } finally {
      setUnlockingMediaId(null);
    }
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
    const localObjectUrl = draft.fileBlob
      ? window.URL.createObjectURL(draft.fileBlob)
      : draft.voiceNoteBlob
      ? window.URL.createObjectURL(draft.voiceNoteBlob)
      : null;

    const voiceNoteLabel =
      draft.voiceNoteSeconds !== undefined
        ? `Voice Note (${draft.voiceNoteSeconds}s / 59s max)`
        : undefined;
    const attachmentLabel = draft.fileName
      ? `${draft.fileKind || "File"}: ${draft.fileName}${
          draft.fileSizeLabel ? ` (${draft.fileSizeLabel})` : ""
        }`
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
      fileName: draft.fileName,
      fileSizeLabel: draft.fileSizeLabel,
      fileKind: draft.fileKind,
      attachmentLabel,
      voiceNoteLabel,
      mediaUrl: uploaded.mediaUrl || localObjectUrl,
      storagePath: uploaded.storagePath,
      mapUrl: draft.mapUrl,
      staticMapUrl: draft.staticMapUrl,
      timeLabel,
      createdAtMs: sentAt,
      isReadByMe: true,
      isReadByPeer: false,
    };

    setMessages((prev) => [...prev, newMsg]);
    setThreads((prev) =>
      prev.map((t) =>
        t.userId === activeThread.userId
          ? {
              ...t,
              lastLoginAt: Math.max(t.lastLoginAt, sentAt),
              lastMessageAt: sentAt,
              messageCount: t.messageCount + 1,
              myReplyCount: t.myReplyCount + 1,
              unreadCount: 0,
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
          disappearing_24h: disappearing24hEnabled,
        })
        .select("id")
        .single();

      if (inserted && typeof inserted.id === "string") {
        setMessages((prev) =>
          prev.map((m) => (m.id === localId ? { ...m, id: inserted.id } : m))
        );
      }

      if (draft.text.trim()) {
        const allowedMentionIds = await resolveAllowedMentionUserIds(supabase, {
          text: draft.text,
          actorId: currentUserId,
          followerIds,
        });

        if (allowedMentionIds.length > 0) {
          await notifyCommentReplyAndMention(supabase, {
            actorId: currentUserId,
            actorName: currentUserName,
            commentAuthorId: activeThread.userId,
            mentionedUserIds: allowedMentionIds,
            targetUrl: "/messages",
            contentId:
              inserted && typeof inserted.id === "string"
                ? inserted.id
                : localId,
          });
        }
      }
    }
  }

  function startMessageLongPress(msg: PersistedChatMessage) {
    if (editingMsgId === msg.id) return;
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

  async function permanentlyDeleteConversation(peerId: string) {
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
          ? {
              ...t,
              messageCount: 0,
              unreadCount: 0,
              lastMessageAt: 0,
              previewText: t.blocked
                ? "Blocked everywhere"
                : "Start Conversation",
            }
          : t
      )
    );
  }

  async function handleConfirmDeleteYes() {
    if (!pendingDelete) return;
    const target = pendingDelete;
    setPendingDelete(null);
    setSelectedMsgId(null);

    if (target.kind === "message_me") {
      const targetMsg = messages.find((m) => m.id === target.id);
      setMessages((prev) => prev.filter((m) => m.id !== target.id));

      if (targetMsg) {
        const peerId =
          targetMsg.sender === "me"
            ? targetMsg.recipientId
            : targetMsg.senderId;
        setThreads((prev) =>
          prev.map((t) =>
            t.userId === peerId
              ? {
                  ...t,
                  messageCount: Math.max(0, t.messageCount - 1),
                  unreadCount:
                    targetMsg.sender === "them" && !targetMsg.isReadByMe
                      ? Math.max(0, t.unreadCount - 1)
                      : t.unreadCount,
                }
              : t
          )
        );
      }

      if (targetMsg?.storagePath && targetMsg.sender === "me") {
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
      const refTime = nowMs || Date.now();
      if (
        targetMsg &&
        targetMsg.createdAtMs > 0 &&
        refTime - targetMsg.createdAtMs > DELETE_FOR_EVERYONE_WINDOW_MS
      ) {
        setChatNotice(
          "Delete for everyone is only available within 1 hour of sending."
        );
        return;
      }

      setMessages((prev) =>
        prev.map((m) =>
          m.id === target.id
            ? {
                ...m,
                deletedForEveryone: true,
                text: "",
                fileName: undefined,
                fileSizeLabel: undefined,
                attachmentLabel: undefined,
                voiceNoteLabel: undefined,
                mediaUrl: null,
                storagePath: null,
                mapUrl: undefined,
                staticMapUrl: null,
              }
            : m
        )
      );

      if (targetMsg) {
        const peerId =
          targetMsg.sender === "me"
            ? targetMsg.recipientId
            : targetMsg.senderId;
        setThreads((prev) =>
          prev.map((t) =>
            t.userId === peerId
              ? {
                  ...t,
                  previewText:
                    t.lastMessageAt === targetMsg.createdAtMs
                      ? targetMsg.sender === "me"
                        ? "You: This message is deleted"
                        : "This message is deleted"
                      : t.previewText,
                }
              : t
          )
        );
      }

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
            file_name: null,
            file_size_label: null,
            file_kind: null,
            voice_note_seconds: null,
            storage_path: null,
            media_url: null,
            map_url: null,
            static_map_url: null,
            deleted_for_everyone: true,
          })
          .eq("id", target.id);
      }
      return;
    }

    if (target.kind === "conversation") {
      await permanentlyDeleteConversation(target.userId);
      setChatSettingsOpen(false);
      setChatNotice(
        "Conversation, messages, and attached files permanently deleted."
      );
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
    setChatNotice("Message reported to POJAX T-N safety.");
  }

  async function handleApplyBlockDecision(alsoDeleteConversation: boolean) {
    if (!blockPromptTarget || !currentUserId) return;
    const { userId: targetPeerId, name: targetName } = blockPromptTarget;
    setBlockPromptTarget(null);
    setChatSettingsOpen(false);
    setCallMode("none");

    await supabase.from("user_blocks").upsert(
      {
        blocker_id: currentUserId,
        blocked_id: targetPeerId,
      },
      { onConflict: "blocker_id,blocked_id" }
    );

    await Promise.all([
      supabase
        .from("follows")
        .delete()
        .or(
          `and(follower_id.eq.${currentUserId},following_id.eq.${targetPeerId}),and(follower_id.eq.${targetPeerId},following_id.eq.${currentUserId})`
        ),
      supabase
        .from("user_follows")
        .delete()
        .or(
          `and(follower_id.eq.${currentUserId},following_id.eq.${targetPeerId}),and(follower_id.eq.${targetPeerId},following_id.eq.${currentUserId})`
        ),
    ]);

    setFollowingIds((prev) => {
      const next = new Set(prev);
      next.delete(targetPeerId);
      return next;
    });
    setFollowerIds((prev) => {
      const next = new Set(prev);
      next.delete(targetPeerId);
      return next;
    });

    setThreads((prev) => {
      const updated = prev.map((t) =>
        t.userId === targetPeerId
          ? {
              ...t,
              blocked: true,
              isOnline: false,
              lastLoginAt: 0,
              allowsDistance: false,
              previewText: "Blocked everywhere",
            }
          : t
      );
      saveBlockedUserIds(
        currentUserId,
        updated.filter((t) => t.blocked).map((t) => t.userId)
      );
      return updated;
    });

    if (alsoDeleteConversation) {
      await permanentlyDeleteConversation(targetPeerId);
      setChatNotice(
        `Blocked ${targetName} everywhere, disconnected your connection, and deleted the conversation.`
      );
    } else {
      setChatNotice(
        `Blocked ${targetName} everywhere and disconnected your connection until you unblock.`
      );
    }
  }

  async function handleToggleBlockPeer() {
    if (!activeThread || !currentUserId) return;
    if (activeThread.blocked) {
      await supabase
        .from("user_blocks")
        .delete()
        .eq("blocker_id", currentUserId)
        .eq("blocked_id", activeThread.userId);

      setThreads((prev) => {
        const updated = prev.map((t) =>
          t.userId === activeThread.userId
            ? {
                ...t,
                blocked: false,
                allowsDistance: !t.isPrivate,
                previewText: "Start Conversation",
              }
            : t
        );
        saveBlockedUserIds(
          currentUserId,
          updated.filter((t) => t.blocked).map((t) => t.userId)
        );
        return updated;
      });
      setChatSettingsOpen(false);
      setChatNotice(
        `Unblocked ${activeThread.name} everywhere. You can follow and connect again.`
      );
      return;
    }

    setBlockPromptTarget({
      userId: activeThread.userId,
      name: activeThread.name,
    });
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

  async function handleUnlockWithPin(e: React.FormEvent) {
    e.preventDefault();
    if (!savedPinHash) {
      setPinUnlocked(true);
      return;
    }

    const clean = pinInput.trim();
    if (!/^\d{6}$/.test(clean)) {
      setPinError("Enter your 6-digit PIN.");
      return;
    }

    if (savedPinHash.startsWith("legacy:")) {
      const legacyCode = savedPinHash.slice("legacy:".length);
      if (clean === legacyCode) {
        setPinUnlocked(true);
        setPinError(null);
        setPinInput("");
        saveUnlockedForSession(currentUserId, true);
        return;
      }
    } else {
      const hashed = await hashPinCandidate(clean);
      if (hashed === savedPinHash) {
        setPinUnlocked(true);
        setPinError(null);
        setPinInput("");
        saveUnlockedForSession(currentUserId, true);
        return;
      }
    }

    setPinError("Incorrect 6-digit PIN.");
  }

  const selectedMessage = useMemo(
    () => messages.find((m) => m.id === selectedMsgId) || null,
    [messages, selectedMsgId]
  );

  const canDeleteSelectedForEveryone = useMemo(() => {
    if (!selectedMessage || selectedMessage.sender !== "me") return false;
    if (selectedMessage.deletedForEveryone) return false;
    if (!selectedMessage.createdAtMs) return true;
    const refTime = nowMs || Date.now();
    return refTime - selectedMessage.createdAtMs <= DELETE_FOR_EVERYONE_WINDOW_MS;
  }, [selectedMessage, nowMs]);

  const deleteModalLabel = useMemo(() => {
    if (!pendingDelete) return "Delete this message?";
    if (pendingDelete.kind === "message_everyone") {
      return "Delete this message for everyone? It will show 'This message is deleted'.";
    }
    if (pendingDelete.kind === "conversation") {
      return "Permanently delete this entire conversation and all attached files?";
    }
    return "Delete this message for you?";
  }, [pendingDelete]);

  const messageFontSizeClass =
    appearance.fontSize === "sm"
      ? "text-xs"
      : appearance.fontSize === "lg"
      ? "text-base"
      : "text-sm";

  if (savedPinHash && !pinUnlocked) {
    return (
      <main
        style={{ backgroundColor: appearance.bgColor }}
        className="flex min-h-screen items-center justify-center px-4 text-white"
      >
        <form
          onSubmit={(e) => void handleUnlockWithPin(e)}
          className="w-full max-w-xs space-y-3 rounded-2xl border border-slate-800 bg-[#0b1628] p-5 text-center shadow-2xl"
        >
          <h1 className="text-sm font-black text-white">Messages Locked</h1>
          <p className="text-xs text-[#94a3b8]">
            Enter your 6-digit messages PIN to open your chats.
          </p>
          <input
            type="password"
            inputMode="numeric"
            maxLength={6}
            value={pinInput}
            onChange={(e) => {
              setPinInput(e.target.value.replace(/\D/g, "").slice(0, 6));
              setPinError(null);
            }}
            placeholder="6-digit PIN"
            className="w-full rounded-xl border border-slate-700 bg-[#050914] px-3 py-2.5 text-center text-sm font-bold tracking-[0.35em] text-white outline-none focus:border-[#06b6d4]"
          />
          {pinError && (
            <p className="text-xs font-semibold text-rose-400">{pinError}</p>
          )}
          <button
            type="submit"
            className="w-full rounded-xl bg-[#06b6d4] py-2 text-xs font-black text-[#050914] hover:bg-[#67e8f9]"
          >
            Unlock Messages
          </button>
          <Link
            href="/settings"
            className="block pt-1 text-xs font-semibold text-[#94a3b8] hover:text-white"
          >
            Reset PIN in Settings
          </Link>
        </form>
      </main>
    );
  }

  const currentGroup: ChatGroupItem | null = activeGroup;
  const currentThread: UserThread | null = activeThread;
  const currentRequest: ChatRequestState | undefined = activeRequest;
  const currentBlockTarget: BlockPromptTarget = blockPromptTarget;

  return (
    <main
      style={{ backgroundColor: appearance.bgColor }}
      className="min-h-screen text-white transition-colors"
    >
      <PojaXCallOverlay
        supabase={supabase}
        currentUserId={currentUserId}
        currentUserName={currentUserName}
        peerId={callPeerThread ? callPeerThread.userId : null}
        peerName={callPeerThread ? callPeerThread.name : "User"}
        peerAvatarUrl={
          callPeerThread &&
          !callPeerThread.blocked &&
          !callPeerThread.blockedByPeer
            ? callPeerThread.avatarUrl
            : null
        }
        callMode={callMode}
        isIncoming={isIncomingCall}
        incomingOffer={incomingCallOffer}
        onCloseCall={(summaryNote) => {
          setCallMode("none");
          setIsIncomingCall(false);
          setIncomingCallOffer(null);
          if (summaryNote) {
            setChatNotice(summaryNote);
          }
        }}
      />

      {groupChatOpen && currentGroup ? (
        <div className="fixed inset-0 mx-auto flex max-w-2xl flex-col overflow-hidden">
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-800 bg-[#0b1628] px-3 py-2.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setGroupChatOpen(false);
                  setGroupPanelTab("chat");
                }}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-slate-700 bg-[#050914] text-xs font-black text-white"
              >
                &lt;
              </button>
              <AvatarCircle
                name={currentGroup.name}
                avatarUrl={currentGroup.avatarUrl}
                sizeClassName="h-9 w-9"
              />
              <div className="min-w-0">
                <p className="truncate text-xs font-black text-white">
                  {currentGroup.name}
                </p>
                <p className="truncate text-[10px] text-[#94a3b8]">
                  {
                    currentGroup.members.filter((m) => m.status === "active")
                      .length
                  }{" "}
                  members •{" "}
                  {currentGroup.myRole === "admin" ? "Admin" : "Member"}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1">
              {(["chat", "members", "invite", "settings"] as const).map(
                (tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setGroupPanelTab(tab)}
                    className={`rounded-full px-2.5 py-1 text-[10px] font-bold capitalize ${
                      groupPanelTab === tab
                        ? "bg-[#06b6d4] text-[#050914]"
                        : "border border-slate-700 bg-[#050914] text-slate-300"
                    }`}
                  >
                    {tab}
                  </button>
                )
              )}
            </div>
          </div>

          {currentGroup.myStatus === "invited" ? (
            <div className="m-4 space-y-3 rounded-2xl border border-[#06b6d4]/40 bg-[#0b1628] p-4 text-xs">
              <p className="text-sm font-black text-white">
                Group Invite: {currentGroup.name}
              </p>
              {currentGroup.description && (
                <p className="text-[#94a3b8]">{currentGroup.description}</p>
              )}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() =>
                    void handleRespondGroupInvite(currentGroup.id, true)
                  }
                  className="rounded-xl bg-[#06b6d4] px-4 py-2 text-xs font-black text-[#050914]"
                >
                  Accept &amp; Join Group
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void handleRespondGroupInvite(currentGroup.id, false)
                  }
                  className="rounded-xl border border-slate-700 bg-[#050914] px-4 py-2 text-xs font-bold text-slate-300"
                >
                  Decline
                </button>
              </div>
            </div>
          ) : groupPanelTab === "members" ? (
            <div className="flex-1 space-y-2 overflow-y-auto p-4 text-xs">
              <p className="font-black text-white">
                Group Members (Visible to Everyone)
              </p>
              {currentGroup.members.map((m) => (
                <div
                  key={m.userId}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-[#0b1628] px-3 py-2"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Link
                      href={getUserProfileHref(m.userId)}
                      aria-label={`View ${m.name}'s profile`}
                      className="shrink-0"
                    >
                      <AvatarCircle
                        name={m.name}
                        avatarUrl={m.avatarUrl}
                        sizeClassName="h-8 w-8"
                      />
                    </Link>
                    <div className="min-w-0">
                      <Link
                        href={getUserProfileHref(m.userId)}
                        className="block truncate font-bold text-white hover:text-[#67e8f9]"
                      >
                        {m.name}
                      </Link>
                      <p className="truncate text-[10px] text-[#67e8f9]">
                        {m.role === "admin" ? "Admin" : "Member"}
                        {m.status === "invited" ? " • Invited" : ""}
                      </p>
                    </div>
                  </div>

                  {currentGroup.myRole === "admin" &&
                    m.userId !== currentUserId && (
                      <div className="flex items-center gap-1.5">
                        {m.role !== "admin" && (
                          <button
                            type="button"
                            onClick={() =>
                              void handlePromoteMemberToAdmin(m.userId)
                            }
                            className="rounded-lg border border-[#06b6d4]/50 bg-[#050914] px-2 py-1 text-[10px] font-bold text-[#67e8f9]"
                          >
                            Make Admin
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            void handleRemoveMemberFromGroup(m.userId)
                          }
                          className="rounded-lg border border-rose-500/40 bg-[#050914] px-2 py-1 text-[10px] font-bold text-rose-300"
                        >
                          Remove
                        </button>
                      </div>
                    )}
                </div>
              ))}
            </div>
          ) : groupPanelTab === "invite" ? (
            <div className="flex-1 space-y-4 overflow-y-auto p-4 text-xs">
              <div className="space-y-2 rounded-2xl border border-slate-800 bg-[#0b1628] p-3.5">
                <p className="font-black text-white">
                  Invite Link &amp; QR Code (Instant Join)
                </p>
                <p className="text-[11px] text-[#94a3b8]">
                  Anyone who opens this link or scans this QR code joins
                  immediately with no admin approval needed.
                </p>
                <p className="break-all rounded-xl border border-slate-700 bg-[#050914] px-3 py-2 font-mono text-[11px] text-[#67e8f9]">
                  {typeof window !== "undefined"
                    ? `${window.location.origin}/messages?join=${currentGroup.inviteCode}`
                    : `/messages?join=${currentGroup.inviteCode}`}
                </p>
                <div className="flex items-center gap-3 pt-1">
                  <img
                    src={`https://api.qrserver.com/v1/create-qr-code/?size=140x140&data=${encodeURIComponent(
                      typeof window !== "undefined"
                        ? `${window.location.origin}/messages?join=${currentGroup.inviteCode}`
                        : currentGroup.inviteCode
                    )}`}
                    alt="Group QR code"
                    className="h-28 w-28 rounded-xl border border-slate-700 bg-white p-1"
                  />
                  <div className="space-y-1.5 text-[11px] text-[#94a3b8]">
                    <p className="font-bold text-white">
                      Code: {currentGroup.inviteCode}
                    </p>
                    <p>Scan with camera or share link to join right away.</p>
                  </div>
                </div>
              </div>

              {currentGroup.myRole === "admin" && (
                <form
                  onSubmit={(e) => void handleInviteFriendToGroup(e)}
                  className="space-y-2 rounded-2xl border border-slate-800 bg-[#0b1628] p-3.5"
                >
                  <p className="font-black text-white">
                    Invite Friend (Person Accepts to Join)
                  </p>
                  <div className="flex gap-2">
                    <select
                      value={inviteFriendId}
                      onChange={(e) => setInviteFriendId(e.target.value)}
                      className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-[#050914] px-3 py-2 text-xs text-white"
                    >
                      <option value="">Select friend to invite...</option>
                      {friendsList.map((fr) => (
                        <option key={fr.userId} value={fr.userId}>
                          {fr.name} ({fr.handle})
                        </option>
                      ))}
                    </select>
                    <button
                      type="submit"
                      className="rounded-xl bg-[#06b6d4] px-3.5 py-2 text-[11px] font-black text-[#050914]"
                    >
                      Invite
                    </button>
                  </div>
                </form>
              )}
            </div>
          ) : groupPanelTab === "settings" ? (
            <div className="flex-1 space-y-3 overflow-y-auto p-4 text-xs">
              <div className="space-y-2 rounded-2xl border border-slate-800 bg-[#0b1628] p-3.5">
                <p className="font-black text-white">
                  {currentGroup.name} — Group Details
                </p>
                <p className="text-[#94a3b8]">
                  {currentGroup.description || "No group description."}
                </p>
              </div>

              {currentGroup.myRole === "admin" ? (
                <div className="space-y-2.5 rounded-2xl border border-slate-800 bg-[#0b1628] p-3.5">
                  <p className="font-black text-[#67e8f9]">
                    Admin-Only Settings
                  </p>
                  <div className="flex items-center justify-between">
                    <span>Allow members to edit group info</span>
                    <button
                      type="button"
                      onClick={() =>
                        void handleToggleGroupAdminSetting(
                          "members_can_edit_info"
                        )
                      }
                      className="rounded-full bg-[#050914] px-3 py-1 text-[11px] font-bold text-[#67e8f9]"
                    >
                      {currentGroup.membersCanEditInfo ? "On" : "Admin Only"}
                    </button>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Allow members to share media</span>
                    <button
                      type="button"
                      onClick={() =>
                        void handleToggleGroupAdminSetting(
                          "members_can_send_media"
                        )
                      }
                      className="rounded-full bg-[#050914] px-3 py-1 text-[11px] font-bold text-[#67e8f9]"
                    >
                      {currentGroup.membersCanSendMedia ? "On" : "Off"}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-2 rounded-2xl border border-slate-800 bg-[#0b1628] p-3.5">
                  <p className="font-black text-white">Member Settings</p>
                  <p className="text-[11px] text-[#94a3b8]">
                    Member media sharing:{" "}
                    {currentGroup.membersCanSendMedia ? "Enabled" : "Disabled"}
                  </p>
                </div>
              )}

              <button
                type="button"
                onClick={() => void handleLeaveGroup(currentGroup.id)}
                className="w-full rounded-xl border border-rose-500/50 bg-rose-950/30 py-2.5 text-xs font-black text-rose-200 hover:bg-rose-950/60"
              >
                Leave Group
              </button>
            </div>
          ) : (
            <>
              <div className="flex-1 space-y-2.5 overflow-y-auto p-4 text-xs">
                {(groupMessagesById[currentGroup.id] || []).length === 0 ? (
                  <p className="py-10 text-center text-[#94a3b8]">
                    No group messages yet in {currentGroup.name}.
                  </p>
                ) : (
                  (groupMessagesById[currentGroup.id] || []).map((gm) => {
                    const mine = gm.senderId === currentUserId;
                    return (
                      <div
                        key={gm.id}
                        className={`flex flex-col ${
                          mine ? "items-end" : "items-start"
                        }`}
                      >
                        <div
                          className={`max-w-[85%] space-y-1 rounded-2xl px-3.5 py-2 ${
                            mine
                              ? "bg-[#0e4f63] font-semibold text-white"
                              : "bg-[#0b1628] text-white"
                          }`}
                        >
                          {!mine && (
                            <Link
                              href={getUserProfileHref(gm.senderId)}
                              className="block text-[10px] font-black text-[#67e8f9] hover:underline"
                            >
                              {gm.senderName}
                            </Link>
                          )}
                          <p>{gm.text}</p>
                          <p className="text-right text-[10px] opacity-75">
                            {gm.timeLabel}
                          </p>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <form
                onSubmit={(e) => void handleSendGroupMessage(e)}
                className="flex shrink-0 gap-2 border-t border-slate-800 bg-[#0b1628] px-3 py-2.5"
              >
                <input
                  type="text"
                  value={groupMessageInput}
                  onChange={(e) => setGroupMessageInput(e.target.value)}
                  placeholder={`Message ${currentGroup.name} or @mention...`}
                  className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-[#050914] px-3 py-2 text-xs text-white placeholder-[#94a3b8] outline-none focus:border-[#06b6d4]"
                />
                <button
                  type="submit"
                  className="rounded-xl bg-[#06b6d4] px-4 py-2 text-xs font-black text-[#050914]"
                >
                  Send
                </button>
              </form>
            </>
          )}
        </div>
      ) : !chatOpen ? (
        <div className="mx-auto max-w-2xl pb-24">
          <div
            style={{ backgroundColor: appearance.bgColor }}
            className="sticky top-0 z-20 border-b border-slate-800/90"
          >
            <div className="flex items-center justify-between px-4 py-3">
              <Link
                href="/dashboard"
                className="flex h-9 items-center gap-1.5 rounded-full border border-slate-700 bg-[#0b1628] px-3.5 text-xs font-black text-white transition hover:border-[#06b6d4] hover:text-[#67e8f9]"
              >
                <span>&lt;</span>
                <span>Messages</span>
              </Link>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSearchOpen((prev) => !prev)}
                  aria-label="Search"
                  title="Search"
                  className={`flex h-10 w-10 items-center justify-center rounded-full border transition ${
                    searchOpen
                      ? "border-[#06b6d4] bg-[#06b6d4] text-[#050914]"
                      : "border-slate-700 bg-[#0b1628] text-slate-200 hover:border-[#06b6d4] hover:text-[#67e8f9]"
                  }`}
                >
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    className="h-4 w-4"
                    aria-hidden="true"
                  >
                    <circle cx="11" cy="11" r="7" />
                    <path d="m20 20-3.5-3.5" />
                  </svg>
                </button>

                <Link
                  href="/settings"
                  title="Settings"
                  aria-label="Settings"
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
                All{totalUnread >= 1 ? ` (${totalUnread})` : ""}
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
                Unread{totalUnread >= 1 ? ` (${totalUnread})` : ""}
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
                Favorite
                {favoriteMessageSendersCount >= 1
                  ? ` (${favoriteMessageSendersCount})`
                  : ""}
              </button>
              <button
                type="button"
                onClick={() => setFilterMode("groups")}
                className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                  filterMode === "groups"
                    ? "bg-[#06b6d4] text-[#050914]"
                    : "border border-slate-700 bg-[#0b1628] text-slate-200 hover:border-[#06b6d4]"
                }`}
              >
                Groups{groups.length >= 1 ? ` (${groups.length})` : ""}
              </button>
            </div>
          </div>

          {searchOpen && (
            <section className="space-y-3 border-b border-slate-800 bg-[#0b1628] px-4 py-3.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-white">
                  Live People Suggestions
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSearchOpen(false);
                    setSearchQuery("");
                  }}
                  className="rounded-full border border-slate-700 bg-[#050914] px-3 py-1 text-[11px] font-bold text-slate-300"
                >
                  Close
                </button>
              </div>

              <input
                type="text"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Type name or @username for live suggestions..."
                className="w-full rounded-xl border border-slate-700 bg-[#050914] px-3.5 py-2 text-xs text-white placeholder-[#94a3b8] outline-none focus:border-[#06b6d4]"
              />

              <div className="max-h-64 space-y-1.5 overflow-y-auto">
                {liveSearchSuggestions.length === 0 ? (
                  <p className="py-3 text-xs text-[#94a3b8]">
                    No POJAX T-N users matched &ldquo;{searchQuery}&rdquo;.
                  </p>
                ) : (
                  liveSearchSuggestions.map((person) => {
                    const fState = getFollowState(person.userId);
                    const profileHref = getUserProfileHref(person.userId);
                    return (
                      <div
                        key={person.userId}
                        className="flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 transition hover:bg-[#050914]"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-2.5">
                          <Link
                            href={profileHref}
                            aria-label={`View ${person.name}'s profile`}
                            className="shrink-0"
                          >
                            <AvatarCircle
                              name={person.name}
                              avatarUrl={person.avatarUrl}
                              sizeClassName="h-8 w-8"
                            />
                          </Link>
                          <div className="min-w-0">
                            <Link
                              href={profileHref}
                              className="block truncate text-xs font-bold text-white hover:text-[#67e8f9]"
                            >
                              {person.name}
                            </Link>
                            <Link
                              href={profileHref}
                              className="block truncate text-[10px] text-[#06b6d4] hover:underline"
                            >
                              {person.handle}
                              {fState === "friends" ? " • Friends" : ""}
                            </Link>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleFollowToggle(person.userId)}
                            className={`rounded-lg px-2.5 py-1 text-[10px] font-black ${
                              fState === "friends"
                                ? "border border-[#06b6d4]/50 bg-[#050914] text-[#67e8f9]"
                                : fState === "following"
                                ? "border border-slate-700 bg-[#050914] text-slate-300"
                                : "bg-[#06b6d4] text-[#050914]"
                            }`}
                          >
                            {fState === "friends"
                              ? "Friends"
                              : fState === "following"
                              ? "Following"
                              : fState === "follow_back"
                              ? "Follow Back"
                              : "Follow"}
                          </button>

                          <button
                            type="button"
                            onClick={() => openPersonChat(person.userId)}
                            className="rounded-lg border border-slate-700 bg-[#050914] px-2.5 py-1 text-[10px] font-bold text-white hover:border-[#06b6d4]"
                          >
                            Chat
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </section>
          )}

          {chatNotice && (
            <div className="mx-4 mt-3 flex items-center justify-between rounded-xl border border-slate-700 bg-[#0b1628] px-3 py-2 text-[11px] text-[#67e8f9]">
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

          {filterMode === "groups" ? (
            <div className="space-y-4 px-4 pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-black text-white">Group Chats</h2>
                <button
                  type="button"
                  onClick={() => setCreateGroupOpen((prev) => !prev)}
                  className="rounded-xl bg-[#06b6d4] px-3.5 py-1.5 text-xs font-black text-[#050914] hover:bg-[#67e8f9]"
                >
                  {createGroupOpen ? "Close" : "Create Group"}
                </button>
              </div>

              {createGroupOpen && (
                <form
                  onSubmit={(e) => void handleCreateGroup(e)}
                  className="space-y-2.5 rounded-2xl border border-slate-800 bg-[#0b1628] p-4 text-xs"
                >
                  <p className="font-black text-white">New Group Details</p>
                  <input
                    type="text"
                    required
                    value={newGroupName}
                    onChange={(e) => setNewGroupName(e.target.value)}
                    placeholder="Group name..."
                    className="w-full rounded-xl border border-slate-700 bg-[#050914] px-3 py-2 text-xs text-white placeholder-[#94a3b8] outline-none focus:border-[#06b6d4]"
                  />
                  <input
                    type="text"
                    value={newGroupDesc}
                    onChange={(e) => setNewGroupDesc(e.target.value)}
                    placeholder="Group description / details..."
                    className="w-full rounded-xl border border-slate-700 bg-[#050914] px-3 py-2 text-xs text-white placeholder-[#94a3b8] outline-none focus:border-[#06b6d4]"
                  />
                  <input
                    type="text"
                    value={newGroupAvatar}
                    onChange={(e) => setNewGroupAvatar(e.target.value)}
                    placeholder="Group image URL (optional)..."
                    className="w-full rounded-xl border border-slate-700 bg-[#050914] px-3 py-2 text-xs text-white placeholder-[#94a3b8] outline-none focus:border-[#06b6d4]"
                  />

                  {friendsList.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      <p className="text-[11px] font-bold text-slate-300">
                        Invite Friends (they accept to join)
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {friendsList.map((fr) => {
                          const selected = newGroupInviteIds.has(fr.userId);
                          return (
                            <button
                              key={fr.userId}
                              type="button"
                              onClick={() => {
                                setNewGroupInviteIds((prev) => {
                                  const next = new Set(prev);
                                  if (next.has(fr.userId)) {
                                    next.delete(fr.userId);
                                  } else {
                                    next.add(fr.userId);
                                  }
                                  return next;
                                });
                              }}
                              className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${
                                selected
                                  ? "bg-[#06b6d4] text-[#050914]"
                                  : "border border-slate-700 bg-[#050914] text-slate-300"
                              }`}
                            >
                              {fr.name}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <button
                    type="submit"
                    className="rounded-xl bg-[#06b6d4] px-4 py-2 text-xs font-black text-[#050914]"
                  >
                    Create Group &amp; Get Link / QR
                  </button>
                </form>
              )}

              <div className="flex gap-2 rounded-2xl border border-slate-800 bg-[#0b1628] p-3 text-xs">
                <input
                  type="text"
                  value={joinCodeInput}
                  onChange={(e) => setJoinCodeInput(e.target.value)}
                  placeholder="Enter group code from link or QR..."
                  className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-[#050914] px-3 py-1.5 text-xs text-white placeholder-[#94a3b8] outline-none focus:border-[#06b6d4]"
                />
                <button
                  type="button"
                  onClick={() => void handleJoinGroupByCode(joinCodeInput)}
                  className="shrink-0 rounded-xl border border-[#06b6d4]/50 bg-[#050914] px-3 py-1.5 text-[11px] font-black text-[#67e8f9]"
                >
                  Join Now
                </button>
              </div>

              {groups.length === 0 ? (
                <p className="rounded-2xl border border-slate-800 bg-[#0b1628] p-6 text-center text-xs text-[#94a3b8]">
                  You have not joined or created any groups yet. Create a group
                  above or join with an invite link or QR code.
                </p>
              ) : (
                <div className="space-y-2">
                  {groups.map((grp) => (
                    <div
                      key={grp.id}
                      onClick={() => {
                        setActiveGroupId(grp.id);
                        setGroupPanelTab("chat");
                        setGroupChatOpen(true);
                      }}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setActiveGroupId(grp.id);
                          setGroupPanelTab("chat");
                          setGroupChatOpen(true);
                        }
                      }}
                      className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-[#0b1628] p-3.5 transition hover:border-[#06b6d4]/60"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <AvatarCircle
                          name={grp.name}
                          avatarUrl={grp.avatarUrl}
                          sizeClassName="h-11 w-11"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-black text-white">
                            {grp.name}
                          </p>
                          <p className="truncate text-[11px] text-[#94a3b8]">
                            {grp.lastMessageText}
                          </p>
                        </div>
                      </div>
                      <span className="shrink-0 rounded-full bg-[#050914] px-2.5 py-1 text-[10px] font-bold text-[#67e8f9]">
                        {grp.myStatus === "invited"
                          ? "Invited"
                          : grp.myRole === "admin"
                          ? "Admin"
                          : "Member"}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="divide-y divide-slate-800/80">
              {loadingUsers ? (
                <p className="py-10 text-center text-xs text-[#94a3b8]">
                  Loading...
                </p>
              ) : visibleThreads.length === 0 ? (
                <div className="space-y-4 px-4 py-6 text-xs">
                  <div className="space-y-1 text-center text-[#94a3b8]">
                    <p className="font-bold text-white">
                      Your messages list is empty
                    </p>
                    <p>
                      Follow people you may know—once they follow back you become
                      friends. You can also message anyone directly and unlock
                      extra details after 3 replies.
                    </p>
                  </div>

                  {suggestedPeople.length > 0 && (
                    <div className="space-y-2 rounded-2xl border border-slate-800 bg-[#0b1628] p-3.5">
                      <p className="text-xs font-black text-white">
                        People You May Know
                      </p>
                      <div className="divide-y divide-slate-800/70">
                        {suggestedPeople.map((person) => {
                          const fState = getFollowState(person.userId);
                          const profileHref = getUserProfileHref(person.userId);
                          return (
                            <div
                              key={person.userId}
                              className="flex items-center justify-between gap-2 py-2.5"
                            >
                              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                                <Link
                                  href={profileHref}
                                  aria-label={`View ${person.name}'s profile`}
                                  className="shrink-0"
                                >
                                  <AvatarCircle
                                    name={person.name}
                                    avatarUrl={person.avatarUrl}
                                    sizeClassName="h-9 w-9"
                                  />
                                </Link>
                                <div className="min-w-0">
                                  <Link
                                    href={profileHref}
                                    className="block truncate text-xs font-bold text-white hover:text-[#67e8f9]"
                                  >
                                    {person.name}
                                  </Link>
                                  <Link
                                    href={profileHref}
                                    className="block truncate text-[10px] text-[#06b6d4] hover:underline"
                                  >
                                    {person.handle}
                                  </Link>
                                </div>
                              </div>

                              <div className="flex shrink-0 items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleFollowToggle(person.userId)
                                  }
                                  className={`rounded-lg px-2.5 py-1 text-[10px] font-black ${
                                    fState === "following"
                                      ? "border border-slate-700 bg-[#050914] text-slate-300"
                                      : "bg-[#06b6d4] text-[#050914]"
                                  }`}
                                >
                                  {fState === "following"
                                    ? "Following"
                                    : fState === "follow_back"
                                    ? "Follow Back"
                                    : "Follow"}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openPersonChat(person.userId)}
                                  className="rounded-lg border border-slate-700 bg-[#050914] px-2.5 py-1 text-[10px] font-bold text-white"
                                >
                                  Message
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                visibleThreads.map((person) => {
                  const hasUnread = person.unreadCount >= 1;
                  const canSeePeerDetails = canPeerSeeMyPrivateInfoAndStatus(
                    person.userId
                  );
                  const fState = getFollowState(person.userId);
                  const incomingReq = requestsByPeerId[person.userId];
                  const hasPendingIncomingReq =
                    incomingReq?.status === "pending" &&
                    incomingReq.senderId === person.userId;
                  const profileHref = getUserProfileHref(person.userId);
                  const visibleAvatar =
                    person.blocked || person.blockedByPeer
                      ? null
                      : person.avatarUrl;

                  return (
                    <div
                      key={person.userId}
                      className="flex items-center justify-between gap-2 px-4 py-3 transition hover:bg-[#0b1628]/70"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        <div className="relative shrink-0">
                          <Link
                            href={profileHref}
                            aria-label={`View ${person.name}'s profile`}
                            className="block"
                          >
                            <AvatarCircle
                              name={person.name}
                              avatarUrl={visibleAvatar}
                              sizeClassName="h-11 w-11"
                            />
                          </Link>
                          {activeStatusEnabled &&
                            canSeePeerDetails &&
                            !person.blocked && (
                              <span
                                title={person.isOnline ? "Online" : "Offline"}
                                className={`absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-[#050914] ${
                                  person.isOnline
                                    ? "bg-emerald-400"
                                    : "bg-amber-300"
                                }`}
                              />
                            )}
                        </div>

                        <button
                          type="button"
                          onClick={() => openPersonChat(person.userId)}
                          className="min-w-0 flex-1 text-left"
                        >
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-xs font-black text-white">
                              {person.name}
                            </span>
                            {person.blocked ? (
                              <span className="shrink-0 rounded-full bg-rose-500/20 px-2 py-0.5 text-[9px] font-bold text-rose-300">
                                Blocked
                              </span>
                            ) : (
                              fState === "friends" && (
                                <span className="shrink-0 rounded-full bg-[#06b6d4]/15 px-2 py-0.5 text-[9px] font-bold text-[#67e8f9]">
                                  Friends
                                </span>
                              )
                            )}
                            {person.paused && !person.blocked && (
                              <span className="shrink-0 rounded-full bg-amber-500/20 px-2 py-0.5 text-[9px] font-bold text-amber-300">
                                Paused
                              </span>
                            )}
                            {hasPendingIncomingReq && !person.blocked && (
                              <span className="shrink-0 rounded-full bg-[#06b6d4]/20 px-2 py-0.5 text-[9px] font-bold text-[#67e8f9]">
                                Request
                              </span>
                            )}
                          </div>
                          <p
                            className={`mt-0.5 truncate text-[11px] ${
                              hasUnread
                                ? "font-bold text-white"
                                : "font-normal text-[#94a3b8]"
                            }`}
                          >
                            {hasPendingIncomingReq &&
                            incomingReq.initialMessage &&
                            !person.blocked
                              ? `Request: ${incomingReq.initialMessage}`
                              : person.previewText}
                          </p>
                        </button>
                      </div>

                      {hasUnread && (
                        <span className="min-w-6 shrink-0 rounded-full bg-[#06b6d4] px-2 py-0.5 text-center text-[10px] font-black text-[#050914]">
                          {person.unreadCount}
                        </span>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="fixed inset-0 mx-auto flex max-w-2xl flex-col overflow-hidden">
          <div className="shrink-0">
            <ChatTopBar
              recipientName={currentThread ? currentThread.name : "User"}
              recipientHandle={
                canPeerSeeMyDetails && currentThread
                  ? currentThread.handle
                  : "@user"
              }
              recipientAvatarUrl={
                currentThread &&
                !currentThread.blocked &&
                !currentThread.blockedByPeer
                  ? currentThread.avatarUrl || null
                  : null
              }
              presenceText={
                currentThread?.blocked
                  ? "Blocked"
                  : currentThread
                  ? formatLoginPresence(
                      activeStatusEnabled,
                      currentThread.isOnline,
                      currentThread.lastLoginAt,
                      nowMs
                    )
                  : "Offline"
              }
              isOnline={Boolean(
                activeStatusEnabled &&
                  currentThread?.isOnline &&
                  !currentThread?.blocked
              )}
              showPresenceBadge={Boolean(
                activeStatusEnabled &&
                  canPeerSeeMyDetails &&
                  !currentThread?.blocked
              )}
              starred={Boolean(currentThread?.starred)}
              callMode={callMode}
              cameraOn={cameraOn}
              micOn={micOn}
              disabled={!currentThread || Boolean(blockedReason)}
              onBack={() => {
                handleTypingChange(false);
                setChatOpen(false);
                setChatSettingsOpen(false);
                setSelectedMsgId(null);
                setEditingMsgId(null);
                setCallMode("none");
              }}
              onStartVoiceCall={() => void handleStartCall("voice")}
              onStartVideoCall={() => void handleStartCall("video")}
              onEndCall={() => setCallMode("none")}
              onToggleCamera={() => setCameraOn((prev) => !prev)}
              onToggleMic={() => setMicOn((prev) => !prev)}
              onToggleStar={
                currentThread
                  ? () => toggleStar(currentThread.userId)
                  : undefined
              }
              onToggleSettings={
                currentThread
                  ? () => setChatSettingsOpen((prev) => !prev)
                  : undefined
              }
            />
          </div>

          {chatSettingsOpen && currentThread && (
            <div className="mx-4 mt-2 shrink-0 space-y-1.5 rounded-2xl border border-slate-700 bg-[#0b1628] p-3 text-xs shadow-2xl">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <div className="flex items-center gap-2.5">
                  <AvatarCircle
                    name={currentThread.name}
                    avatarUrl={
                      !currentThread.blocked && !currentThread.blockedByPeer
                        ? currentThread.avatarUrl
                        : null
                    }
                    sizeClassName="h-9 w-9"
                  />
                  <div>
                    <p className="font-black text-white">
                      {currentThread.name}
                    </p>
                    <p className="text-[10px] text-[#67e8f9]">
                      {currentThread.blocked
                        ? "Blocked everywhere • Disconnected"
                        : getFollowState(currentThread.userId) === "friends"
                        ? "Friends"
                        : getFollowState(currentThread.userId) === "following"
                        ? "Following"
                        : getFollowState(currentThread.userId) ===
                          "follow_back"
                        ? "Follows you"
                        : "Not connected"}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setChatSettingsOpen(false)}
                  className="rounded-lg bg-[#050914] px-2.5 py-1 text-[11px] font-bold text-slate-300 hover:text-white"
                >
                  Close
                </button>
              </div>

              {!currentThread.blocked && !currentThread.blockedByPeer && (
                <>
                  <Link
                    href={getUserProfileHref(currentThread.userId)}
                    className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left font-semibold text-slate-200 hover:bg-[#050914]"
                  >
                    <span>View {currentThread.name}&apos;s Profile</span>
                    <span className="text-[11px] text-[#67e8f9]">&gt;</span>
                  </Link>

                  <button
                    type="button"
                    onClick={() =>
                      void handleFollowToggle(currentThread.userId)
                    }
                    className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left font-semibold text-slate-200 hover:bg-[#050914]"
                  >
                    <span>Friendship / Follow Connection</span>
                    <span className="text-[11px] font-bold text-[#67e8f9]">
                      {getFollowState(currentThread.userId) === "friends"
                        ? "Friends (Unfollow)"
                        : getFollowState(currentThread.userId) === "following"
                        ? "Following (Unfollow)"
                        : getFollowState(currentThread.userId) ===
                          "follow_back"
                        ? "Follow Back"
                        : "Follow"}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleTogglePauseChat(currentThread.userId)}
                    className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left font-semibold text-slate-200 hover:bg-[#050914]"
                  >
                    <span>
                      {currentThread.paused ? "Resume chat" : "Pause chat"}
                    </span>
                    <span className="text-[11px] text-amber-300">
                      {currentThread.paused ? "Paused" : "Active"}
                    </span>
                  </button>
                </>
              )}

              <Link
                href="/settings"
                className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left font-semibold text-slate-200 hover:bg-[#050914]"
              >
                <span>
                  Open Message Settings (Text, Background, PIN &amp; Privacy)
                </span>
                <span className="text-[11px] text-[#67e8f9]">&gt;</span>
              </Link>

              <button
                type="button"
                onClick={handleReportConversationPeer}
                className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left font-semibold text-slate-200 hover:bg-[#050914]"
              >
                <span>Report {currentThread.name}</span>
                <span className="text-[11px] text-amber-300">Report</span>
              </button>

              {!currentThread.blocked && (
                <button
                  type="button"
                  onClick={handleToggleRestrictPeer}
                  className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left font-semibold text-slate-200 hover:bg-[#050914]"
                >
                  <span>
                    {currentThread.restricted
                      ? "Unrestrict messages"
                      : "Restrict messages from this person"}
                  </span>
                  <span className="text-[11px] text-[#67e8f9]">
                    {currentThread.restricted ? "Restricted" : "Off"}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() => void handleToggleBlockPeer()}
                className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left font-bold text-rose-300 hover:bg-[#050914]"
              >
                <span>
                  {currentThread.blocked
                    ? "Unblock person everywhere"
                    : "Block person everywhere & disconnect"}
                </span>
                <span className="text-[11px]">
                  {currentThread.blocked ? "Unblock" : "Block"}
                </span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setPendingDelete({
                    kind: "conversation",
                    userId: currentThread.userId,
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

          {currentThread &&
            !currentThread.blocked &&
            !currentThread.blockedByPeer &&
            currentRequest?.status === "pending" &&
            currentRequest.senderId === currentThread.userId && (
              <div className="mx-4 mt-2 shrink-0 space-y-2 rounded-2xl border border-[#06b6d4]/40 bg-[#0b1628] p-3 text-xs">
                <p className="font-bold text-white">
                  Chat Request from{" "}
                  <Link
                    href={getUserProfileHref(currentThread.userId)}
                    className="text-[#67e8f9] hover:underline"
                  >
                    {currentThread.name}
                  </Link>
                </p>
                {currentRequest.initialMessage && (
                  <p className="text-[11px] text-[#94a3b8]">
                    &ldquo;{currentRequest.initialMessage}&rdquo;
                  </p>
                )}
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      void handleRespondToChatRequest(
                        currentThread.userId,
                        "accepted"
                      )
                    }
                    className="rounded-xl bg-[#06b6d4] px-3 py-1.5 text-[11px] font-black text-[#050914]"
                  >
                    Accept Request
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void handleRespondToChatRequest(
                        currentThread.userId,
                        "declined"
                      )
                    }
                    className="rounded-xl border border-slate-700 bg-[#050914] px-3 py-1.5 text-[11px] font-bold text-slate-300"
                  >
                    Decline
                  </button>
                </div>
              </div>
            )}

          {currentThread &&
            requiresChatRequest &&
            !(
              currentRequest?.status === "pending" &&
              currentRequest.senderId === currentThread.userId
            ) && (
              <form
                onSubmit={(e) => void handleSendChatRequest(e)}
                className="mx-4 mt-2 shrink-0 space-y-2 rounded-2xl border border-slate-700 bg-[#0b1628] p-3 text-xs"
              >
                <p className="font-bold text-white">
                  Request to Open Chat with{" "}
                  <Link
                    href={getUserProfileHref(currentThread.userId)}
                    className="text-[#67e8f9] hover:underline"
                  >
                    {currentThread.name}
                  </Link>
                </p>
                <p className="text-[11px] text-[#94a3b8]">
                  Send a chat request or follow back to become friends.
                </p>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={requestDraftText}
                    onChange={(e) => setRequestDraftText(e.target.value)}
                    placeholder={`Write a chat request to ${currentThread.name}...`}
                    className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-[#050914] px-3 py-2 text-xs text-white placeholder-[#94a3b8] outline-none focus:border-[#06b6d4]"
                  />
                  <button
                    type="submit"
                    disabled={submittingRequest}
                    className="shrink-0 rounded-xl bg-[#06b6d4] px-3.5 py-2 text-[11px] font-black text-[#050914] disabled:opacity-50"
                  >
                    {submittingRequest ? "Sending..." : "Send Request"}
                  </button>
                </div>
              </form>
            )}

          <section className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
            {!currentThread ? (
              <p className="py-12 text-center text-xs text-[#94a3b8]">
                Tap &lt; to pick someone to chat with.
              </p>
            ) : threadMessages.length === 0 ? (
              <p className="py-12 text-center text-xs text-[#94a3b8]">
                Start Conversation with {currentThread.name}. Send a message,
                attach files or location with 📎, or record a VN below.
              </p>
            ) : (
              threadMessages.map((msg) => {
                const isMe = msg.sender === "me";
                const isSelected = selectedMsgId === msg.id;
                const isEditing = editingMsgId === msg.id;

                if (msg.deletedForEveryone) {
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
                        className={`max-w-[85%] select-none space-y-1 rounded-2xl border border-rose-500/70 bg-rose-950/75 px-3.5 py-2.5 text-rose-100 ${messageFontSizeClass} ${
                          isSelected ? "ring-2 ring-rose-400" : ""
                        }`}
                      >
                        <p className="font-bold">This message is deleted</p>
                        <div className="flex items-center justify-end gap-2 pt-0.5 text-[10px] text-rose-200/80">
                          <span>{msg.timeLabel}</span>
                        </div>
                      </div>

                      {isSelected && (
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
                }

                const audioItem = isAudioMedia(msg);
                const imageItem = isImageMedia(msg);
                const videoItem = isVideoMedia(msg);
                const visualMediaItem = imageItem || videoItem;
                const isBlurredForReceiver =
                  !isMe && visualMediaItem && !unlockedMediaIds.has(msg.id);
                const hasDownloadableMedia = Boolean(
                  msg.storagePath || msg.mediaUrl
                );
                const fileTitle = msg.fileName
                  ? `${msg.fileName}${
                      msg.fileSizeLabel ? ` (${msg.fileSizeLabel})` : ""
                    }`
                  : msg.attachmentLabel;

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
                      style={{ color: appearance.textColor }}
                      className={`max-w-[85%] select-none space-y-2 rounded-2xl px-3.5 py-2.5 transition ${messageFontSizeClass} ${
                        isMe ? "bg-[#0e4f63] font-semibold" : "bg-[#0b1628]"
                      } ${isSelected ? "ring-2 ring-[#67e8f9]" : ""}`}
                    >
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
                          <p className="font-black">🎙 {msg.voiceNoteLabel}</p>
                          <InlineAudioPlayer
                            src={msg.mediaUrl}
                            onLoadSrc={() => void refreshMessageSignedUrl(msg)}
                            loadLabel="Play voice note"
                          />
                        </div>
                      )}

                      {!msg.voiceNoteLabel && msg.attachmentLabel && (
                        <div className="space-y-1.5">
                          <div className="flex items-start justify-between gap-2">
                            <p className="break-all font-bold">
                              {audioItem ? `🎵 ${fileTitle}` : fileTitle}
                            </p>
                            {hasDownloadableMedia && !visualMediaItem && (
                              <button
                                type="button"
                                onClick={() =>
                                  void handleDownloadMessageMedia(msg, false)
                                }
                                title={`Download ${msg.fileName || "file"}`}
                                aria-label={`Download ${msg.fileName || "file"}`}
                                className="shrink-0 rounded-lg bg-black/25 px-2 py-0.5 text-[10px] font-black"
                              >
                                ↓ Download
                              </button>
                            )}
                          </div>

                          {audioItem && (
                            <InlineAudioPlayer
                              src={msg.mediaUrl}
                              onLoadSrc={() =>
                                void refreshMessageSignedUrl(msg)
                              }
                              loadLabel="Play music"
                            />
                          )}

                          {imageItem && (
                            <div className="relative overflow-hidden rounded-xl bg-black/40">
                              {msg.mediaUrl ? (
                                <img
                                  src={msg.mediaUrl}
                                  alt={msg.fileName || "Attached photo"}
                                  className={`max-h-52 w-full rounded-xl object-cover transition ${
                                    isBlurredForReceiver
                                      ? "scale-105 blur-xl"
                                      : ""
                                  }`}
                                />
                              ) : (
                                <div className="flex h-36 w-full items-center justify-center text-[11px] font-bold opacity-80">
                                  Photo ready to download
                                </div>
                              )}

                              {isBlurredForReceiver && (
                                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/45 p-3 text-center">
                                  <button
                                    type="button"
                                    disabled={unlockingMediaId === msg.id}
                                    onClick={() =>
                                      void handleDownloadMessageMedia(msg, true)
                                    }
                                    className="rounded-xl bg-[#06b6d4] px-3 py-1.5 text-[11px] font-black text-[#050914] shadow-md hover:bg-[#67e8f9] disabled:opacity-50"
                                  >
                                    {unlockingMediaId === msg.id
                                      ? "Downloading..."
                                      : "↓ Download & View"}
                                  </button>
                                </div>
                              )}
                            </div>
                          )}

                          {videoItem && (
                            <div className="relative overflow-hidden rounded-xl bg-black/40">
                              {msg.mediaUrl && !isBlurredForReceiver ? (
                                <video
                                  controls
                                  preload="metadata"
                                  src={msg.mediaUrl}
                                  className="max-h-52 w-full rounded-xl bg-black"
                                />
                              ) : (
                                <div className="flex h-36 w-full flex-col items-center justify-center gap-2 bg-slate-900/90 p-3 text-center">
                                  <span className="text-xs font-bold blur-[2px]">
                                    🎬 {fileTitle}
                                  </span>
                                  <button
                                    type="button"
                                    disabled={unlockingMediaId === msg.id}
                                    onClick={() =>
                                      void handleDownloadMessageMedia(msg, true)
                                    }
                                    className="rounded-xl bg-[#06b6d4] px-3 py-1.5 text-[11px] font-black text-[#050914] shadow-md hover:bg-[#67e8f9] disabled:opacity-50"
                                  >
                                    {unlockingMediaId === msg.id
                                      ? "Downloading..."
                                      : "↓ Download & Watch"}
                                  </button>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      )}

                      {isEditing ? (
                        <div className="space-y-2">
                          <input
                            type="text"
                            value={editDraftText}
                            onChange={(e) => setEditDraftText(e.target.value)}
                            className="w-full rounded-lg border border-slate-600 bg-[#050914] px-2.5 py-1.5 text-xs text-white outline-none focus:border-[#06b6d4]"
                          />
                          <div className="flex items-center gap-2 text-[11px]">
                            <button
                              type="button"
                              onClick={() => void handleSaveEditedMessage(msg.id)}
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
                      ) : msg.mapUrl ? (
                        <a
                          href={msg.mapUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 font-black underline"
                        >
                          <span aria-hidden="true">📍</span>
                          <span>My location</span>
                        </a>
                      ) : (
                        !visualMediaItem &&
                        msg.text && (
                          <p className="whitespace-pre-wrap">{msg.text}</p>
                        )
                      )}

                      <div className="flex items-center justify-end gap-1.5 pt-0.5 text-[10px] opacity-80">
                        {msg.edited && <span>Edited</span>}
                        <span>{msg.timeLabel}</span>
                        {isMe && readReceiptsEnabled && (
                          <span
                            title={msg.isReadByPeer ? "Opened" : "Delivered"}
                            className={`text-[9px] leading-none ${
                              msg.isReadByPeer
                                ? "font-bold text-[#67e8f9]"
                                : "text-slate-300/80"
                            }`}
                          >
                            {msg.isReadByPeer ? "✓✓" : "✓"}
                          </span>
                        )}
                      </div>
                    </div>

                    {isSelected && (
                      <div className="mt-1.5 flex flex-wrap gap-1.5 rounded-2xl border border-slate-700 bg-[#0b1628] p-2 text-[11px] shadow-xl">
                        {hasDownloadableMedia && !msg.voiceNoteLabel && (
                          <button
                            type="button"
                            onClick={() =>
                              void handleDownloadMessageMedia(msg, true)
                            }
                            className="rounded-lg bg-[#050914] px-2.5 py-1 font-bold text-[#67e8f9] hover:bg-slate-900"
                          >
                            Download
                          </button>
                        )}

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

                        {canDeleteSelectedForEveryone && (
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

                        {isMe &&
                          msg.text &&
                          !msg.mapUrl &&
                          !visualMediaItem && (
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

          <div
            style={{ backgroundColor: appearance.bgColor }}
            className="shrink-0 border-t border-slate-800 px-3 py-2.5"
          >
            <MediaCallComposer
              recipientName={currentThread ? currentThread.name : "User"}
              recipientCoords={currentThread ? currentThread.coords : null}
              recipientAllowsDistance={Boolean(
                currentThread?.allowsDistance &&
                  canPeerSeeMyDetails &&
                  !currentThread?.blocked
              )}
              disappearing24h={disappearing24hEnabled}
              peerTyping={peerIsTypingNow}
              disabled={!currentThread}
              uploading={uploadingMedia}
              blockedReason={blockedReason}
              onSendMessage={handleSendMessage}
              onLocationCaptured={handleLocationCaptured}
              onTypingChange={handleTypingChange}
            />
          </div>
        </div>
      )}

      {currentBlockTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-4">
          <div className="w-full max-w-sm space-y-3 rounded-2xl border border-slate-700 bg-[#0b1628] p-4 text-xs shadow-2xl">
            <h3 className="text-sm font-black text-white">
              Block {currentBlockTarget.name} Everywhere?
            </h3>
            <p className="text-[11px] text-[#94a3b8]">
              Blocking will disconnect your follow/friend relationship, disable
              calls and messages, and hide your activity from each other across
              POJAX T-N until you unblock {currentBlockTarget.name}.
            </p>
            <div className="flex flex-col gap-2 pt-1">
              <button
                type="button"
                onClick={() => void handleApplyBlockDecision(false)}
                className="w-full rounded-xl border border-slate-700 bg-[#050914] py-2 font-bold text-white hover:border-[#06b6d4]"
              >
                Block Everywhere &amp; Disconnect
              </button>
              <button
                type="button"
                onClick={() => void handleApplyBlockDecision(true)}
                className="w-full rounded-xl bg-rose-600 py-2 font-black text-white hover:bg-rose-500"
              >
                Block Everywhere &amp; Delete Conversation Forever
              </button>
              <button
                type="button"
                onClick={() => setBlockPromptTarget(null)}
                className="w-full rounded-xl py-1.5 font-semibold text-slate-400 hover:text-white"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDeleteModal
        open={Boolean(pendingDelete)}
        itemLabel={deleteModalLabel}
        onConfirmYes={() => void handleConfirmDeleteYes()}
        onCancelNo={() => setPendingDelete(null)}
      />
    </main>
  );
}