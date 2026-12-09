"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase";

export type SeeMiPrivacyMode =
  | "everyone"
  | "mutual_friends"
  | "followers"
  | "selected_people"
  | "hide_from_people";

export type SeeMiMediaType = "text" | "photo" | "video";
export type CropPreset = "original" | "square" | "portrait";
export type FilterPresetId =
  | "none"
  | "iphone_vivid"
  | "iphone_natural"
  | "iphone_noir"
  | "iphone_silvertone"
  | "warm"
  | "cool"
  | "dramatic";

export type SeeMiStatusItem = {
  id: string;
  user_id: string;
  content: string;
  bg_color: string | null;
  media_url: string | null;
  media_path: string | null;
  media_bucket: string | null;
  media_type: SeeMiMediaType;
  privacy_mode: SeeMiPrivacyMode;
  allowed_user_ids: string[];
  hidden_user_ids: string[];
  allow_sharing: boolean;
  allow_download: boolean;
  music_url: string | null;
  music_path: string | null;
  music_name: string | null;
  voice_over_url: string | null;
  video_trim_start: number;
  video_trim_end: number | null;
  video_muted: boolean;
  music_trim_start: number;
  music_trim_end: number | null;
  created_at: string;
  expires_at: string;
  author_name: string;
  author_avatar: string | null;
  is_private_account: boolean;
  viewed_by_me: boolean;
  view_count: number;
  viewer_ids: string[];
  my_reaction: string | null;
};

type ConnectionUser = {
  userId: string;
  name: string;
  avatar: string | null;
  isPrivate: boolean;
};

type SeeMiBoardProps = {
  userId: string;
  myName: string;
  myAvatar?: string | null;
};

const MAX_DURATION_SECONDS = 60;
const PHOTO_MUSIC_DEFAULT_SEC = 15;
const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;
const QUICK_REACTIONS = ["❤️", "😂", "🔥", "😮", "👏", "😢"];
const TEXT_BACKGROUNDS = [
  "#0f172a",
  "#1e3a8a",
  "#065f46",
  "#7c2d12",
  "#4c1d95",
  "#111827",
];

const FILTERS: { id: FilterPresetId; label: string; cssFilter: string }[] = [
  { id: "none", label: "Normal", cssFilter: "none" },
  {
    id: "iphone_vivid",
    label: "iPhone Vivid",
    cssFilter: "saturate(1.35) contrast(1.1) brightness(1.04)",
  },
  {
    id: "iphone_natural",
    label: "iPhone Natural",
    cssFilter: "contrast(1.04) brightness(1.02) saturate(1.05)",
  },
  {
    id: "iphone_noir",
    label: "iPhone Noir",
    cssFilter: "grayscale(1) contrast(1.38) brightness(0.95)",
  },
  {
    id: "iphone_silvertone",
    label: "iPhone Silvertone",
    cssFilter: "grayscale(1) contrast(1.08) brightness(1.06)",
  },
  {
    id: "warm",
    label: "Warm Glow",
    cssFilter: "sepia(0.28) saturate(1.22) brightness(1.03)",
  },
  {
    id: "cool",
    label: "Cool Tone",
    cssFilter: "hue-rotate(12deg) saturate(1.12) contrast(1.05)",
  },
  {
    id: "dramatic",
    label: "Dramatic",
    cssFilter: "contrast(1.3) saturate(1.18) brightness(0.92)",
  },
];

const CROP_PRESETS: { id: CropPreset; label: string }[] = [
  { id: "original", label: "Original" },
  { id: "square", label: "1:1 Crop" },
  { id: "portrait", label: "4:5 Crop" },
];

const PRIVACY_LABELS: Record<
  SeeMiPrivacyMode,
  { title: string; subtitle: string }
> = {
  everyone: {
    title: "Everyone",
    subtitle: "All POJAX T-N users can view",
  },
  mutual_friends: {
    title: "Mutual Friends",
    subtitle: "People who follow you and you follow back",
  },
  followers: {
    title: "Followers",
    subtitle: "Everyone following your account",
  },
  selected_people: {
    title: "Selected People",
    subtitle: "Only connections you pick below",
  },
  hide_from_people: {
    title: "Hide From Specific People",
    subtitle: "Connected people except those you hide",
  },
};

function formatSec(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}:${rem.toString().padStart(2, "0")}`;
}

function isExpired24h(isoCreated: string, isoExpires?: string): boolean {
  const now = Date.now();
  if (isoExpires) {
    const expMs = new Date(isoExpires).getTime();
    if (!Number.isNaN(expMs) && expMs <= now) return true;
  }
  const createdMs = new Date(isoCreated).getTime();
  if (Number.isNaN(createdMs)) return true;
  return now - createdMs >= TWENTY_FOUR_HOURS_MS;
}

function formatTimeRemaining(isoCreated: string, isoExpires?: string): string {
  const now = Date.now();
  const expiresMs =
    isoExpires && !Number.isNaN(new Date(isoExpires).getTime())
      ? new Date(isoExpires).getTime()
      : new Date(isoCreated).getTime() + TWENTY_FOUR_HOURS_MS;
  const remMs = Math.max(0, expiresMs - now);
  const hours = Math.floor(remMs / (60 * 60 * 1000));
  const mins = Math.floor((remMs % (60 * 60 * 1000)) / (60 * 1000));
  if (hours <= 0 && mins <= 0) return "Expiring";
  if (hours <= 0) return `${mins}m left`;
  return `${hours}h ${mins}m left`;
}

function cleanDisplayName(raw: string | null | undefined, uid: string): string {
  if (!raw) return `User ${uid.slice(0, 6)}`;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.toLowerCase() === "member") {
    return `User ${uid.slice(0, 6)}`;
  }
  return trimmed;
}

function isMp3File(file: File): boolean {
  const nameLower = file.name.toLowerCase();
  const typeLower = (file.type || "").toLowerCase();
  return (
    nameLower.endsWith(".mp3") ||
    typeLower === "audio/mpeg" ||
    typeLower === "audio/mp3"
  );
}

function probeMediaDurationSeconds(
  url: string,
  tag: "video" | "audio"
): Promise<number> {
  return new Promise((resolve) => {
    const el = document.createElement(tag);
    el.preload = "metadata";
    el.onloadedmetadata = () => {
      const dur = Number.isFinite(el.duration) ? el.duration : 0;
      resolve(dur);
    };
    el.onerror = () => resolve(0);
    el.src = url;
  });
}

async function renderEditedPhotoBlob(params: {
  file: File;
  rotationDeg: number;
  crop: CropPreset;
  filterId: FilterPresetId;
}): Promise<Blob> {
  const { file, rotationDeg, crop, filterId } = params;
  const cssFilter =
    FILTERS.find((f) => f.id === filterId)?.cssFilter ?? "none";

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = objectUrl;
    });

    const normRot = ((rotationDeg % 360) + 360) % 360;
    const swapDims = normRot === 90 || normRot === 270;
    const baseW = swapDims ? img.naturalHeight : img.naturalWidth;
    const baseH = swapDims ? img.naturalWidth : img.naturalHeight;

    let cropW = baseW;
    let cropH = baseH;
    if (crop === "square") {
      const side = Math.min(baseW, baseH);
      cropW = side;
      cropH = side;
    } else if (crop === "portrait") {
      const targetRatio = 4 / 5;
      if (baseW / baseH > targetRatio) {
        cropH = baseH;
        cropW = Math.round(baseH * targetRatio);
      } else {
        cropW = baseW;
        cropH = Math.round(baseW / targetRatio);
      }
    }

    const offsetX = Math.floor((baseW - cropW) / 2);
    const offsetY = Math.floor((baseH - cropH) / 2);

    const canvas = document.createElement("canvas");
    canvas.width = cropW;
    canvas.height = cropH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;

    ctx.filter = cssFilter === "none" ? "none" : cssFilter;
    ctx.translate(-offsetX, -offsetY);
    ctx.translate(baseW / 2, baseH / 2);
    ctx.rotate((normRot * Math.PI) / 180);

    const drawW = swapDims ? baseH : baseW;
    const drawH = swapDims ? baseW : baseH;
    ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);

    return await new Promise<Blob>((resolve) => {
      canvas.toBlob((blob) => resolve(blob || file), "image/jpeg", 0.92);
    });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function WhatsAppRangeTrimmer(props: {
  label: string;
  totalDuration: number;
  trimStart: number;
  trimEnd: number;
  currentSec: number;
  onChangeStart: (val: number) => void;
  onChangeEnd: (val: number) => void;
}) {
  const {
    label,
    totalDuration,
    trimStart,
    trimEnd,
    currentSec,
    onChangeStart,
    onChangeEnd,
  } = props;

  const safeTotal = Math.max(totalDuration, 1);
  const clampedEnd = Math.min(
    trimEnd,
    trimStart + MAX_DURATION_SECONDS,
    safeTotal
  );
  const activeLength = Math.max(1, clampedEnd - trimStart);

  const startPct = Math.max(0, Math.min(100, (trimStart / safeTotal) * 100));
  const widthPct = Math.max(
    2,
    Math.min(100 - startPct, (activeLength / safeTotal) * 100)
  );
  const playheadPct = Math.max(
    startPct,
    Math.min(startPct + widthPct, (currentSec / safeTotal) * 100)
  );

  return (
    <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-900/90 p-2.5">
      <div className="flex items-center justify-between text-[11px]">
        <span className="font-bold text-emerald-300">{label}</span>
        <span className="font-semibold text-slate-300">
          {formatSec(trimStart)} – {formatSec(clampedEnd)} (
          {activeLength.toFixed(0)}s / 60s max)
        </span>
      </div>

      <div className="relative h-8 w-full overflow-hidden rounded-lg bg-slate-950 ring-1 ring-slate-700">
        <div
          style={{ left: `${startPct}%`, width: `${widthPct}%` }}
          className="absolute inset-y-0 border-y-2 border-emerald-400 bg-emerald-400/20"
        />
        <div
          style={{ left: `${playheadPct}%` }}
          className="absolute inset-y-0 w-0.5 bg-white shadow-[0_0_6px_#fff]"
        />
      </div>

      <div className="grid grid-cols-2 gap-2 text-[11px]">
        <label className="space-y-1">
          <span className="text-slate-300">
            Cut Start: {trimStart.toFixed(0)}s
          </span>
          <input
            type="range"
            min={0}
            max={Math.max(0, safeTotal - 1)}
            step={1}
            value={trimStart}
            onChange={(e) => onChangeStart(Number(e.target.value))}
            className="w-full accent-emerald-400"
          />
        </label>
        <label className="space-y-1">
          <span className="text-slate-300">
            Cut End: {clampedEnd.toFixed(0)}s
          </span>
          <input
            type="range"
            min={1}
            max={Math.min(safeTotal, trimStart + MAX_DURATION_SECONDS)}
            step={1}
            value={clampedEnd}
            onChange={(e) => onChangeEnd(Number(e.target.value))}
            className="w-full accent-emerald-400"
          />
        </label>
      </div>
    </div>
  );
}

export default function SeeMiBoard({
  userId,
  myName,
  myAvatar = null,
}: SeeMiBoardProps) {
  const supabase = useMemo(() => createClient(), []);

  const [statuses, setStatuses] = useState<SeeMiStatusItem[]>([]);
  const [connections, setConnections] = useState<ConnectionUser[]>([]);
  const [mutualIds, setMutualIds] = useState<Set<string>>(() => new Set());
  const [followerIds, setFollowerIds] = useState<Set<string>>(() => new Set());
  const [loading, setLoading] = useState(true);

  const [localViewedIds, setLocalViewedIds] = useState<Set<string>>(
    () => new Set()
  );
  const recordedThisSessionRef = useRef<Set<string>>(new Set());

  // Viewer state
  const [viewerAuthorId, setViewerAuthorId] = useState<string | null>(null);
  const [viewerIndex, setViewerIndex] = useState(0);
  const [holdingToPause, setHoldingToPause] = useState(false);
  const [viewerMutedOverride, setViewerMutedOverride] = useState<boolean | null>(
    null
  );
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmDeleteItem, setConfirmDeleteItem] =
    useState<SeeMiStatusItem | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  const [actionBanner, setActionBanner] = useState("");

  // Viewer media & audio elements
  const viewerVideoRef = useRef<HTMLVideoElement | null>(null);
  const musicAudioRef = useRef<HTMLAudioElement | null>(null);
  const voiceAudioRef = useRef<HTMLAudioElement | null>(null);
  const photoMusicTimerRef = useRef<number | null>(null);

  // Composer preview elements & playhead positions
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const previewMp3Ref = useRef<HTMLAudioElement | null>(null);
  const [previewVideoSec, setPreviewVideoSec] = useState(0);
  const [previewMp3Sec, setPreviewMp3Sec] = useState(0);

  // Create SEE MI state
  const [createOpen, setCreateOpen] = useState(false);
  const [mediaType, setMediaType] = useState<SeeMiMediaType>("text");
  const [textContent, setTextContent] = useState("");
  const [bgColor, setBgColor] = useState(TEXT_BACKGROUNDS[0]);
  const [file, setFile] = useState<File | null>(null);
  const [mediaPreviewUrl, setMediaPreviewUrl] = useState<string | null>(null);

  // Photo & Video editing controls + 60s max trim + mute
  const [rotationDeg, setRotationDeg] = useState<number>(0);
  const [cropPreset, setCropPreset] = useState<CropPreset>("original");
  const [filterId, setFilterId] = useState<FilterPresetId>("none");
  const [videoDurationSec, setVideoDurationSec] = useState<number>(0);
  const [videoTrimStart, setVideoTrimStart] = useState<number>(0);
  const [videoTrimEnd, setVideoTrimEnd] = useState<number>(MAX_DURATION_SECONDS);
  const [muteVideoSound, setMuteVideoSound] = useState<boolean>(false);

  // Local MP3 music (MP3 only, max 60s + WhatsApp trim)
  const [mp3File, setMp3File] = useState<File | null>(null);
  const [mp3PreviewUrl, setMp3PreviewUrl] = useState<string | null>(null);
  const [mp3DurationSec, setMp3DurationSec] = useState<number>(0);
  const [mp3TrimStart, setMp3TrimStart] = useState<number>(0);
  const [mp3TrimEnd, setMp3TrimEnd] = useState<number>(MAX_DURATION_SECONDS);

  // Voice over recording
  const [recordingVoice, setRecordingVoice] = useState(false);
  const [voiceBlob, setVoiceBlob] = useState<Blob | null>(null);
  const [voicePreviewUrl, setVoicePreviewUrl] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const voiceChunksRef = useRef<Blob[]>([]);

  // Privacy, share & download permissions
  const [privacyMode, setPrivacyMode] =
    useState<SeeMiPrivacyMode>("everyone");
  const [allowSharing, setAllowSharing] = useState<boolean>(true);
  const [allowDownload, setAllowDownload] = useState<boolean>(false);
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [hiddenUserIds, setHiddenUserIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    if (!userId || typeof window === "undefined") return;
    try {
      const saved: string[] = JSON.parse(
        window.localStorage.getItem(`pojax_seemi_viewed_${userId}`) || "[]"
      );
      setLocalViewedIds(new Set(saved));
    } catch {
      setLocalViewedIds(new Set());
    }
  }, [userId]);

  useEffect(() => {
    if (!file) {
      setMediaPreviewUrl(null);
      setVideoDurationSec(0);
      setVideoTrimStart(0);
      setVideoTrimEnd(MAX_DURATION_SECONDS);
      setPreviewVideoSec(0);
      return;
    }
    const url = URL.createObjectURL(file);
    setMediaPreviewUrl(url);

    if (mediaType === "video") {
      void probeMediaDurationSeconds(url, "video").then((dur) => {
        const safeDur = dur > 0 ? dur : MAX_DURATION_SECONDS;
        setVideoDurationSec(safeDur);
        setVideoTrimStart(0);
        setVideoTrimEnd(Math.min(safeDur, MAX_DURATION_SECONDS));
        setPreviewVideoSec(0);
      });
    }

    return () => URL.revokeObjectURL(url);
  }, [file, mediaType]);

  useEffect(() => {
    if (!mp3File) {
      setMp3PreviewUrl(null);
      setMp3DurationSec(0);
      setMp3TrimStart(0);
      setMp3TrimEnd(MAX_DURATION_SECONDS);
      setPreviewMp3Sec(0);
      return;
    }
    const url = URL.createObjectURL(mp3File);
    setMp3PreviewUrl(url);

    void probeMediaDurationSeconds(url, "audio").then((dur) => {
      const safeDur = dur > 0 ? dur : MAX_DURATION_SECONDS;
      setMp3DurationSec(safeDur);
      setMp3TrimStart(0);
      setMp3TrimEnd(Math.min(safeDur, MAX_DURATION_SECONDS));
      setPreviewMp3Sec(0);
    });

    return () => URL.revokeObjectURL(url);
  }, [mp3File]);

  useEffect(() => {
    if (!voiceBlob) {
      setVoicePreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(voiceBlob);
    setVoicePreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [voiceBlob]);

  function handleVideoTrimStartChange(nextStartRaw: number) {
    const maxStart = Math.max(0, (videoDurationSec || MAX_DURATION_SECONDS) - 1);
    const start = Math.max(0, Math.min(nextStartRaw, maxStart));
    setVideoTrimStart(start);
    const maxAllowedEnd = Math.min(
      videoDurationSec || MAX_DURATION_SECONDS,
      start + MAX_DURATION_SECONDS
    );
    if (videoTrimEnd <= start) {
      setVideoTrimEnd(maxAllowedEnd);
    } else if (videoTrimEnd > maxAllowedEnd) {
      setVideoTrimEnd(maxAllowedEnd);
    }
    const vid = previewVideoRef.current;
    if (vid && vid.readyState >= 1) {
      vid.currentTime = start;
    }
    setPreviewVideoSec(start);
  }

  function handleVideoTrimEndChange(nextEndRaw: number) {
    const minEnd = Math.min(
      videoDurationSec || MAX_DURATION_SECONDS,
      videoTrimStart + 1
    );
    const maxAllowedEnd = Math.min(
      videoDurationSec || MAX_DURATION_SECONDS,
      videoTrimStart + MAX_DURATION_SECONDS
    );
    const end = Math.max(minEnd, Math.min(nextEndRaw, maxAllowedEnd));
    setVideoTrimEnd(end);
  }

  function handleMp3TrimStartChange(nextStartRaw: number) {
    const maxStart = Math.max(0, (mp3DurationSec || MAX_DURATION_SECONDS) - 1);
    const start = Math.max(0, Math.min(nextStartRaw, maxStart));
    setMp3TrimStart(start);
    const maxAllowedEnd = Math.min(
      mp3DurationSec || MAX_DURATION_SECONDS,
      start + MAX_DURATION_SECONDS
    );
    if (mp3TrimEnd <= start) {
      setMp3TrimEnd(maxAllowedEnd);
    } else if (mp3TrimEnd > maxAllowedEnd) {
      setMp3TrimEnd(maxAllowedEnd);
    }
    const aud = previewMp3Ref.current;
    if (aud && aud.readyState >= 1) {
      aud.currentTime = start;
    }
    setPreviewMp3Sec(start);
  }

  function handleMp3TrimEndChange(nextEndRaw: number) {
    const minEnd = Math.min(
      mp3DurationSec || MAX_DURATION_SECONDS,
      mp3TrimStart + 1
    );
    const maxAllowedEnd = Math.min(
      mp3DurationSec || MAX_DURATION_SECONDS,
      mp3TrimStart + MAX_DURATION_SECONDS
    );
    const end = Math.max(minEnd, Math.min(nextEndRaw, maxAllowedEnd));
    setMp3TrimEnd(end);
  }

  useEffect(() => {
    const vid = previewVideoRef.current;
    if (!vid || mediaType !== "video") return;
    vid.muted = muteVideoSound;

    const handleTimeUpdate = () => {
      const limitEnd = Math.min(
        videoTrimEnd || MAX_DURATION_SECONDS,
        videoTrimStart + MAX_DURATION_SECONDS
      );
      setPreviewVideoSec(vid.currentTime);
      if (vid.currentTime < videoTrimStart) {
        vid.currentTime = videoTrimStart;
      } else if (vid.currentTime >= limitEnd) {
        vid.currentTime = videoTrimStart;
        if (!vid.paused) {
          vid.play().catch(() => {});
        }
      }
    };

    vid.addEventListener("timeupdate", handleTimeUpdate);
    return () => vid.removeEventListener("timeupdate", handleTimeUpdate);
  }, [mediaType, muteVideoSound, videoTrimStart, videoTrimEnd]);

  useEffect(() => {
    const aud = previewMp3Ref.current;
    if (!aud || !mp3PreviewUrl) return;

    const handleAudioTimeUpdate = () => {
      const limitEnd = Math.min(
        mp3TrimEnd || MAX_DURATION_SECONDS,
        mp3TrimStart + MAX_DURATION_SECONDS
      );
      setPreviewMp3Sec(aud.currentTime);
      if (aud.currentTime < mp3TrimStart) {
        aud.currentTime = mp3TrimStart;
      } else if (aud.currentTime >= limitEnd) {
        aud.currentTime = mp3TrimStart;
        if (!aud.paused) {
          aud.play().catch(() => {});
        }
      }
    };

    aud.addEventListener("timeupdate", handleAudioTimeUpdate);
    return () => aud.removeEventListener("timeupdate", handleAudioTimeUpdate);
  }, [mp3PreviewUrl, mp3TrimStart, mp3TrimEnd]);

  const purgeExpiredRemote = useCallback(
    async (expiredItems: SeeMiStatusItem[]) => {
      if (expiredItems.length === 0) return;
      try {
        await supabase.rpc("delete_expired_seemi_statuses");
      } catch {
        for (const item of expiredItems) {
          const paths = [item.media_path, item.music_path].filter(
            (p): p is string => Boolean(p)
          );
          if (paths.length > 0 && item.media_bucket) {
            await supabase.storage.from(item.media_bucket).remove(paths);
          }
          await supabase.from("seemi_statuses").delete().eq("id", item.id);
        }
      }
    },
    [supabase]
  );

  const loadSeeMi = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    setErrorMsg("");

    try {
      const [
        rawStatusRes,
        followsOutRes,
        followsInRes,
        memberFollowsOutRes,
        memberFollowsInRes,
        viewsRes,
        reactionsRes,
      ] = await Promise.all([
        supabase
          .from("seemi_statuses")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(60),
        supabase
          .from("user_follows")
          .select("following_id")
          .eq("follower_id", userId),
        supabase
          .from("user_follows")
          .select("follower_id")
          .eq("following_id", userId),
        supabase
          .from("member_follows")
          .select("followed_id")
          .eq("follower_id", userId),
        supabase
          .from("member_follows")
          .select("follower_id")
          .eq("following_id", userId),
        supabase.from("seemi_views").select("status_id,viewer_id"),
        supabase
          .from("seemi_reactions")
          .select("status_id,user_id,emoji")
          .eq("user_id", userId),
      ]);

      const followingSet = new Set<string>([
        ...(followsOutRes.data ?? []).map((r) => String(r.following_id)),
        ...(memberFollowsOutRes.data ?? []).map((r) => String(r.followed_id)),
      ]);

      const followersSet = new Set<string>([
        ...(followsInRes.data ?? []).map((r) => String(r.follower_id)),
        ...(memberFollowsInRes.data ?? []).map((r) => String(r.follower_id)),
      ]);

      const mutualSet = new Set<string>(
        Array.from(followingSet).filter((id) => followersSet.has(id))
      );

      setFollowerIds(followersSet);
      setMutualIds(mutualSet);

      let cachedLocalViewed = new Set<string>();
      try {
        const stored: string[] = JSON.parse(
          localStorage.getItem(`pojax_seemi_viewed_${userId}`) || "[]"
        );
        cachedLocalViewed = new Set(stored);
      } catch {
        cachedLocalViewed = new Set();
      }

      const allRaw = (rawStatusRes.data ?? []) as Record<string, unknown>[];
      const activeRaw: Record<string, unknown>[] = [];
      const expiredParsed: SeeMiStatusItem[] = [];

      for (const row of allRaw) {
        const createdAt = String(row.created_at || new Date().toISOString());
        const expiresAt = String(
          row.expires_at ||
            new Date(
              new Date(createdAt).getTime() + TWENTY_FOUR_HOURS_MS
            ).toISOString()
        );

        const rawMediaType =
          (row.media_type as SeeMiMediaType | null) ||
          (row.media_url ? "photo" : "text");
        const hasMusic = Boolean(row.music_url);
        const effectiveType: SeeMiMediaType =
          rawMediaType === "photo" && hasMusic ? "video" : rawMediaType;

        const mappedItem: SeeMiStatusItem = {
          id: String(row.id),
          user_id: String(row.user_id),
          content: String(row.content || ""),
          bg_color: (row.bg_color as string | null) ?? null,
          media_url: (row.media_url as string | null) ?? null,
          media_path: (row.media_path as string | null) ?? null,
          media_bucket: (row.media_bucket as string | null) ?? null,
          media_type: effectiveType,
          privacy_mode:
            (row.privacy_mode as SeeMiPrivacyMode | null) || "everyone",
          allowed_user_ids: Array.isArray(row.allowed_user_ids)
            ? row.allowed_user_ids.map(String)
            : [],
          hidden_user_ids: Array.isArray(row.hidden_user_ids)
            ? row.hidden_user_ids.map(String)
            : [],
          allow_sharing:
            typeof row.allow_sharing === "boolean" ? row.allow_sharing : true,
          allow_download:
            typeof row.allow_download === "boolean"
              ? row.allow_download
              : false,
          music_url: (row.music_url as string | null) ?? null,
          music_path: (row.music_path as string | null) ?? null,
          music_name: (row.music_name as string | null) ?? null,
          voice_over_url: (row.voice_over_url as string | null) ?? null,
          video_trim_start: Number(row.video_trim_start ?? 0) || 0,
          video_trim_end:
            typeof row.video_trim_end === "number"
              ? Math.min(row.video_trim_end, MAX_DURATION_SECONDS)
              : MAX_DURATION_SECONDS,
          video_muted: Boolean(row.video_muted ?? false),
          music_trim_start: Number(row.music_trim_start ?? 0) || 0,
          music_trim_end:
            typeof row.music_trim_end === "number"
              ? Math.min(row.music_trim_end, MAX_DURATION_SECONDS)
              : MAX_DURATION_SECONDS,
          created_at: createdAt,
          expires_at: expiresAt,
          author_name: "",
          author_avatar: null,
          is_private_account: false,
          viewed_by_me: false,
          view_count: 0,
          viewer_ids: [],
          my_reaction: null,
        };

        if (isExpired24h(createdAt, expiresAt)) {
          expiredParsed.push(mappedItem);
        } else {
          activeRaw.push(row);
        }
      }

      if (expiredParsed.length > 0) {
        await purgeExpiredRemote(expiredParsed);
      }

      const connectionIdSet = new Set<string>([
        ...Array.from(followingSet),
        ...Array.from(followersSet),
      ]);
      const allProfileIds = Array.from(
        new Set<string>([
          userId,
          ...activeRaw.map((r) => String(r.user_id)),
          ...Array.from(connectionIdSet),
        ])
      );

      const [privRes, pubRes] = await Promise.all([
        allProfileIds.length > 0
          ? supabase.from("profiles").select("*").in("id", allProfileIds)
          : Promise.resolve({ data: [] }),
        allProfileIds.length > 0
          ? supabase
              .from("member_public_profiles")
              .select("*")
              .in("user_id", allProfileIds)
          : Promise.resolve({ data: [] }),
      ]);

      const profileLookup = new Map<
        string,
        { name: string; avatar: string | null; isPrivate: boolean }
      >();

      for (const row of (pubRes.data ?? []) as Record<string, unknown>[]) {
        const id = String(row.user_id || row.id || "");
        if (!id) continue;
        profileLookup.set(id, {
          name: cleanDisplayName(
            (row.display_name || row.full_name || row.name) as
              | string
              | undefined,
            id
          ),
          avatar: (row.avatar_url as string | null) ?? null,
          isPrivate: Boolean(row.is_private ?? row.private_account ?? false),
        });
      }

      for (const row of (privRes.data ?? []) as Record<string, unknown>[]) {
        const id = String(row.id || row.user_id || "");
        if (!id) continue;
        const existing = profileLookup.get(id);
        profileLookup.set(id, {
          name: cleanDisplayName(
            (row.full_name || row.display_name || row.name) as
              | string
              | undefined,
            id
          ),
          avatar: (row.avatar_url as string | null) ?? existing?.avatar ?? null,
          isPrivate: Boolean(
            row.is_private ?? row.private_account ?? existing?.isPrivate ?? false
          ),
        });
      }

      setConnections(
        Array.from(connectionIdSet)
          .filter((id) => id !== userId)
          .map((id) => {
            const info = profileLookup.get(id);
            return {
              userId: id,
              name: info?.name || cleanDisplayName(null, id),
              avatar: info?.avatar || null,
              isPrivate: Boolean(info?.isPrivate),
            };
          })
      );

      const otherViewersByStatus = new Map<string, Set<string>>();
      for (const v of viewsRes.data ?? []) {
        const sid = String(v.status_id);
        const vid = String(v.viewer_id);
        const set = otherViewersByStatus.get(sid) ?? new Set<string>();
        set.add(vid);
        otherViewersByStatus.set(sid, set);
      }

      const reactionByStatus = new Map<string, string>();
      for (const rx of reactionsRes.data ?? []) {
        reactionByStatus.set(String(rx.status_id), String(rx.emoji));
      }

      const visibleList: SeeMiStatusItem[] = [];

      for (const row of activeRaw) {
        const ownerId = String(row.user_id);
        const mode =
          (row.privacy_mode as SeeMiPrivacyMode | null) || "everyone";
        const allowed = Array.isArray(row.allowed_user_ids)
          ? row.allowed_user_ids.map(String)
          : [];
        const hidden = Array.isArray(row.hidden_user_ids)
          ? row.hidden_user_ids.map(String)
          : [];

        if (ownerId !== userId) {
          if (hidden.includes(userId)) continue;
          if (mode === "mutual_friends" && !mutualSet.has(ownerId)) continue;
          if (mode === "followers" && !followersSet.has(ownerId)) continue;
          if (mode === "selected_people" && !allowed.includes(userId)) continue;
          if (
            mode === "hide_from_people" &&
            !mutualSet.has(ownerId) &&
            !followersSet.has(ownerId)
          ) {
            continue;
          }
        }

        let resolvedUrl = (row.media_url as string | null) ?? null;
        const bucket = (row.media_bucket as string | null) ?? null;
        const path = (row.media_path as string | null) ?? null;
        if (!resolvedUrl && bucket && path) {
          const { data: signed } = await supabase.storage
            .from(bucket)
            .createSignedUrl(path, 3600);
          resolvedUrl = signed?.signedUrl || null;
        }

        const sid = String(row.id);
        const rawViewers = Array.from(otherViewersByStatus.get(sid) ?? []);
        const distinctNonOwnerViewers = new Set<string>(
          rawViewers.filter((vid) => vid !== ownerId)
        );
        if (ownerId !== userId && cachedLocalViewed.has(sid)) {
          distinctNonOwnerViewers.add(userId);
        }

        const rawMediaType =
          (row.media_type as SeeMiMediaType | null) ||
          (resolvedUrl ? "photo" : "text");
        const hasMusic = Boolean(row.music_url);
        const effectiveType: SeeMiMediaType =
          rawMediaType === "photo" && hasMusic ? "video" : rawMediaType;

        const pInfo = profileLookup.get(ownerId);

        visibleList.push({
          id: sid,
          user_id: ownerId,
          content: String(row.content || ""),
          bg_color: (row.bg_color as string | null) ?? TEXT_BACKGROUNDS[0],
          media_url: resolvedUrl,
          media_path: path,
          media_bucket: bucket,
          media_type: effectiveType,
          privacy_mode: mode,
          allowed_user_ids: allowed,
          hidden_user_ids: hidden,
          allow_sharing:
            typeof row.allow_sharing === "boolean" ? row.allow_sharing : true,
          allow_download:
            typeof row.allow_download === "boolean"
              ? row.allow_download
              : false,
          music_url: (row.music_url as string | null) ?? null,
          music_path: (row.music_path as string | null) ?? null,
          music_name: (row.music_name as string | null) ?? null,
          voice_over_url: (row.voice_over_url as string | null) ?? null,
          video_trim_start: Number(row.video_trim_start ?? 0) || 0,
          video_trim_end:
            typeof row.video_trim_end === "number"
              ? Math.min(row.video_trim_end, MAX_DURATION_SECONDS)
              : MAX_DURATION_SECONDS,
          video_muted: Boolean(row.video_muted ?? false),
          music_trim_start: Number(row.music_trim_start ?? 0) || 0,
          music_trim_end:
            typeof row.music_trim_end === "number"
              ? Math.min(row.music_trim_end, MAX_DURATION_SECONDS)
              : MAX_DURATION_SECONDS,
          created_at: String(row.created_at),
          expires_at: String(row.expires_at),
          author_name:
            ownerId === userId
              ? myName || pInfo?.name || "You"
              : pInfo?.name || cleanDisplayName(null, ownerId),
          author_avatar:
            ownerId === userId
              ? myAvatar || pInfo?.avatar || null
              : pInfo?.avatar || null,
          is_private_account: Boolean(pInfo?.isPrivate),
          viewed_by_me:
            ownerId === userId
              ? true
              : distinctNonOwnerViewers.has(userId) ||
                cachedLocalViewed.has(sid),
          view_count: distinctNonOwnerViewers.size,
          viewer_ids: Array.from(distinctNonOwnerViewers),
          my_reaction: reactionByStatus.get(sid) ?? null,
        });
      }

      setStatuses(visibleList);
    } finally {
      setLoading(false);
    }
  }, [userId, myName, myAvatar, supabase, purgeExpiredRemote]);

  useEffect(() => {
    loadSeeMi();
  }, [loadSeeMi]);

  const groupedAuthors = useMemo(() => {
    const map = new Map<
      string,
      {
        userId: string;
        name: string;
        avatar: string | null;
        isPrivate: boolean;
        items: SeeMiStatusItem[];
        hasUnseen: boolean;
      }
    >();

    for (const item of statuses) {
      const existing = map.get(item.user_id);
      if (!existing) {
        map.set(item.user_id, {
          userId: item.user_id,
          name: item.author_name,
          avatar: item.author_avatar,
          isPrivate: item.is_private_account,
          items: [item],
          hasUnseen: item.user_id !== userId && !item.viewed_by_me,
        });
      } else {
        existing.items.push(item);
        if (item.user_id !== userId && !item.viewed_by_me) {
          existing.hasUnseen = true;
        }
      }
    }

    const mine = map.get(userId);
    const others = Array.from(map.values()).filter((g) => g.userId !== userId);
    return { mine, others };
  }, [statuses, userId]);

  const activeAuthorGroup = useMemo(() => {
    if (!viewerAuthorId) return null;
    if (viewerAuthorId === userId) return groupedAuthors.mine ?? null;
    return (
      groupedAuthors.others.find((g) => g.userId === viewerAuthorId) ?? null
    );
  }, [viewerAuthorId, userId, groupedAuthors]);

  const currentSlide: SeeMiStatusItem | null = useMemo(() => {
    if (!activeAuthorGroup || activeAuthorGroup.items.length === 0) return null;
    const safeIdx = Math.min(viewerIndex, activeAuthorGroup.items.length - 1);
    return activeAuthorGroup.items[safeIdx] ?? null;
  }, [activeAuthorGroup, viewerIndex]);

  const recordSingleViewOnce = useCallback(
    async (statusItem: SeeMiStatusItem) => {
      if (!userId || !statusItem?.id) return;
      if (statusItem.user_id === userId) return;

      const statusId = statusItem.id;
      if (
        recordedThisSessionRef.current.has(statusId) ||
        localViewedIds.has(statusId)
      ) {
        return;
      }

      recordedThisSessionRef.current.add(statusId);
      setLocalViewedIds((prev) => {
        const next = new Set(prev);
        next.add(statusId);
        try {
          localStorage.setItem(
            `pojax_seemi_viewed_${userId}`,
            JSON.stringify(Array.from(next))
          );
        } catch {
          // Ignore storage errors
        }
        return next;
      });

      setStatuses((prev) =>
        prev.map((s) => {
          if (s.id !== statusId || s.viewer_ids.includes(userId)) return s;
          return {
            ...s,
            viewed_by_me: true,
            view_count: s.view_count + 1,
            viewer_ids: [...s.viewer_ids, userId],
          };
        })
      );

      await supabase.from("seemi_views").upsert(
        { status_id: statusId, viewer_id: userId },
        { onConflict: "status_id,viewer_id" }
      );
    },
    [userId, localViewedIds, supabase]
  );

  const activeSlideId = currentSlide?.id ?? null;

  // Play video, photo+music as video story, MP3 music, and voice over reliably
  useEffect(() => {
    const vid = viewerVideoRef.current;
    const musicEl = musicAudioRef.current;
    const voiceEl = voiceAudioRef.current;

    if (photoMusicTimerRef.current) {
      window.clearTimeout(photoMusicTimerRef.current);
      photoMusicTimerRef.current = null;
    }

    if (!currentSlide || !activeSlideId) {
      musicEl?.pause();
      voiceEl?.pause();
      return;
    }

    setHoldingToPause(false);
    setViewerMutedOverride(null);

    const vStart = Math.max(0, currentSlide.video_trim_start || 0);
    const vEnd = Math.min(
      currentSlide.video_trim_end ?? MAX_DURATION_SECONDS,
      vStart + MAX_DURATION_SECONDS
    );

    const isPhotoWithMusicStory =
      Boolean(currentSlide.music_url) &&
      Boolean(currentSlide.media_url) &&
      !currentSlide.media_url?.match(/\.(mp4|webm|mov|m4v)(\?|$)/i);

    let onVidLoaded: (() => void) | null = null;
    let onVidTime: (() => void) | null = null;

    if (vid && currentSlide.media_type === "video" && !isPhotoWithMusicStory) {
      vid.muted = Boolean(currentSlide.video_muted);
      onVidLoaded = () => {
        if (!vid) return;
        if (vid.readyState >= 1 && vStart > 0) {
          try {
            vid.currentTime = vStart;
          } catch {
            // Ignore seek before ready
          }
        }
        vid.play().catch(() => {});
      };
      onVidTime = () => {
        if (!vid) return;
        if (vid.currentTime >= vEnd) {
          try {
            vid.currentTime = vStart;
          } catch {
            // Ignore seek
          }
          vid.play().catch(() => {});
        }
      };
      vid.addEventListener("loadedmetadata", onVidLoaded);
      vid.addEventListener("timeupdate", onVidTime);
      if (vid.readyState >= 1) {
        onVidLoaded();
      }
    }

    const mStart = Math.max(0, currentSlide.music_trim_start || 0);
    const mEnd = Math.min(
      currentSlide.music_trim_end ?? MAX_DURATION_SECONDS,
      mStart + MAX_DURATION_SECONDS
    );

    let onMusicLoaded: (() => void) | null = null;
    let onMusicTime: (() => void) | null = null;

    if (musicEl) {
      if (currentSlide.music_url) {
        onMusicLoaded = () => {
          if (!musicEl) return;
          if (musicEl.readyState >= 1 && mStart > 0) {
            try {
              musicEl.currentTime = mStart;
            } catch {
              // Ignore seek before ready
            }
          }
          musicEl.play().catch(() => {});
        };
        onMusicTime = () => {
          if (!musicEl) return;
          if (musicEl.currentTime >= mEnd) {
            try {
              musicEl.currentTime = mStart;
            } catch {
              // Ignore seek
            }
            musicEl.play().catch(() => {});
          }
        };
        musicEl.addEventListener("loadedmetadata", onMusicLoaded);
        musicEl.addEventListener("timeupdate", onMusicTime);
        musicEl.src = currentSlide.music_url;
        musicEl.load();
        musicEl.play().catch(() => {});
      } else {
        musicEl.pause();
        musicEl.removeAttribute("src");
      }
    }

    if (voiceEl) {
      if (currentSlide.voice_over_url) {
        voiceEl.src = currentSlide.voice_over_url;
        voiceEl.load();
        voiceEl.play().catch(() => {});
      } else {
        voiceEl.pause();
        voiceEl.removeAttribute("src");
      }
    }

    if (isPhotoWithMusicStory) {
      const spanSec = Math.max(
        5,
        Math.min(
          MAX_DURATION_SECONDS,
          currentSlide.music_url ? mEnd - mStart : PHOTO_MUSIC_DEFAULT_SEC
        )
      );
      photoMusicTimerRef.current = window.setTimeout(() => {
        if (!activeAuthorGroup) return;
        if (viewerIndex < activeAuthorGroup.items.length - 1) {
          const nextIdx = viewerIndex + 1;
          setViewerIndex(nextIdx);
          const nextItem = activeAuthorGroup.items[nextIdx];
          if (nextItem) void recordSingleViewOnce(nextItem);
        }
      }, spanSec * 1000);
    }

    return () => {
      if (photoMusicTimerRef.current) {
        window.clearTimeout(photoMusicTimerRef.current);
        photoMusicTimerRef.current = null;
      }
      if (vid) {
        if (onVidLoaded) vid.removeEventListener("loadedmetadata", onVidLoaded);
        if (onVidTime) vid.removeEventListener("timeupdate", onVidTime);
        vid.pause();
      }
      if (musicEl) {
        if (onMusicLoaded)
          musicEl.removeEventListener("loadedmetadata", onMusicLoaded);
        if (onMusicTime) musicEl.removeEventListener("timeupdate", onMusicTime);
        musicEl.pause();
      }
      voiceEl?.pause();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSlideId, viewerIndex]);

  // Hold to pause, release to continue playing
  function handleHoldStart() {
    setHoldingToPause(true);
    viewerVideoRef.current?.pause();
    musicAudioRef.current?.pause();
    voiceAudioRef.current?.pause();
  }

  function handleHoldEnd() {
    if (!holdingToPause) return;
    setHoldingToPause(false);
    if (currentSlide?.media_type === "video") {
      viewerVideoRef.current?.play().catch(() => {});
    }
    if (currentSlide?.music_url) {
      musicAudioRef.current?.play().catch(() => {});
    }
    if (currentSlide?.voice_over_url) {
      voiceAudioRef.current?.play().catch(() => {});
    }
  }

  function toggleViewerSound() {
    const nextMuted = !(
      viewerMutedOverride ?? Boolean(currentSlide?.video_muted)
    );
    setViewerMutedOverride(nextMuted);
    if (viewerVideoRef.current) {
      viewerVideoRef.current.muted = nextMuted;
    }
    if (musicAudioRef.current) {
      musicAudioRef.current.muted = nextMuted;
    }
    if (voiceAudioRef.current) {
      voiceAudioRef.current.muted = nextMuted;
    }
  }

  function openAuthorViewer(authorId: string) {
    const group =
      authorId === userId
        ? groupedAuthors.mine
        : groupedAuthors.others.find((g) => g.userId === authorId);
    if (!group || group.items.length === 0) {
      setCreateOpen(true);
      return;
    }

    const firstUnseenIdx = group.items.findIndex((i) => !i.viewed_by_me);
    const startIdx = firstUnseenIdx >= 0 ? firstUnseenIdx : 0;

    setViewerAuthorId(authorId);
    setViewerIndex(startIdx);
    setMenuOpen(false);
    setConfirmDeleteItem(null);
    setReplyText("");
    setActionBanner("");

    const targetItem = group.items[startIdx];
    if (targetItem) {
      void recordSingleViewOnce(targetItem);
    }
  }

  function handleMp3Select(e: React.ChangeEvent<HTMLInputElement>) {
    const chosen = e.target.files?.[0] ?? null;
    if (!chosen) {
      setMp3File(null);
      return;
    }
    if (!isMp3File(chosen)) {
      setErrorMsg("Only MP3 (.mp3) audio files are supported for SEE MI music.");
      e.target.value = "";
      return;
    }
    setErrorMsg("");
    setMp3File(chosen);
  }

  async function toggleVoiceRecording() {
    if (recordingVoice) {
      mediaRecorderRef.current?.stop();
      setRecordingVoice(false);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      voiceChunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          voiceChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        const blob = new Blob(voiceChunksRef.current, {
          type: recorder.mimeType || "audio/webm",
        });
        setVoiceBlob(blob);
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecordingVoice(true);
      setErrorMsg("");
    } catch {
      setErrorMsg("Microphone permission is needed to record voice over.");
    }
  }

  async function handlePublishStatus(e: React.FormEvent) {
    e.preventDefault();
    if (!userId || saving) return;

    if (mediaType === "text" && !textContent.trim()) {
      setErrorMsg("Write something for your SEE MI status.");
      return;
    }
    if ((mediaType === "photo" || mediaType === "video") && !file) {
      setErrorMsg(`Choose a ${mediaType} file first.`);
      return;
    }
    if (
      mediaType === "video" &&
      videoTrimEnd - videoTrimStart > MAX_DURATION_SECONDS
    ) {
      setErrorMsg("Video duration cannot exceed 60 seconds.");
      return;
    }
    if (mp3File && !isMp3File(mp3File)) {
      setErrorMsg("Only MP3 music files are allowed.");
      return;
    }
    if (mp3File && mp3TrimEnd - mp3TrimStart > MAX_DURATION_SECONDS) {
      setErrorMsg("Music duration cannot exceed 60 seconds.");
      return;
    }

    setSaving(true);
    setErrorMsg("");

    try {
      let uploadedPath: string | null = null;
      let uploadedBucket: string | null = null;
      let uploadedUrl: string | null = null;

      if (file && (mediaType === "photo" || mediaType === "video")) {
        const ext =
          mediaType === "photo"
            ? "jpg"
            : file.name.split(".").pop()?.toLowerCase() || "mp4";
        uploadedPath = `${userId}/${crypto.randomUUID()}.${ext}`;
        uploadedBucket = "seemi-media";

        const bodyToUpload: Blob =
          mediaType === "photo"
            ? await renderEditedPhotoBlob({
                file,
                rotationDeg,
                crop: cropPreset,
                filterId,
              })
            : file;

        const { error: upErr } = await supabase.storage
          .from(uploadedBucket)
          .upload(uploadedPath, bodyToUpload, {
            contentType: mediaType === "photo" ? "image/jpeg" : file.type,
            upsert: false,
          });

        if (upErr) {
          setErrorMsg(upErr.message);
          setSaving(false);
          return;
        }

        const { data: pub } = supabase.storage
          .from(uploadedBucket)
          .getPublicUrl(uploadedPath);
        uploadedUrl = pub?.publicUrl || null;
      }

      let musicUrl: string | null = null;
      let musicPath: string | null = null;
      let musicName: string | null = null;

      if (mp3File) {
        musicPath = `${userId}/music-${crypto.randomUUID()}.mp3`;
        musicName = mp3File.name;
        const { error: mErr } = await supabase.storage
          .from("seemi-media")
          .upload(musicPath, mp3File, {
            contentType: "audio/mpeg",
            upsert: false,
          });
        if (!mErr) {
          const { data: mPub } = supabase.storage
            .from("seemi-media")
            .getPublicUrl(musicPath);
          musicUrl = mPub?.publicUrl || null;
        }
      }

      let voiceOverUrl: string | null = null;
      if (voiceBlob) {
        const voicePath = `${userId}/voice-${crypto.randomUUID()}.webm`;
        const { error: vErr } = await supabase.storage
          .from("seemi-media")
          .upload(voicePath, voiceBlob, {
            contentType: voiceBlob.type || "audio/webm",
            upsert: false,
          });
        if (!vErr) {
          const { data: vPub } = supabase.storage
            .from("seemi-media")
            .getPublicUrl(voicePath);
          voiceOverUrl = vPub?.publicUrl || null;
        }
      }

      // Photo uploaded with music is converted into a video status item
      const storedMediaType: SeeMiMediaType =
        mediaType === "photo" && musicUrl ? "video" : mediaType;

      const nowIso = new Date().toISOString();
      const expiresIso = new Date(
        Date.now() + TWENTY_FOUR_HOURS_MS
      ).toISOString();

      const { error: insErr } = await supabase.from("seemi_statuses").insert({
        user_id: userId,
        content: textContent.trim(),
        bg_color: bgColor,
        media_url: uploadedUrl,
        media_path: uploadedPath,
        media_bucket: uploadedBucket,
        media_type: storedMediaType,
        privacy_mode: privacyMode,
        allowed_user_ids:
          privacyMode === "selected_people" ? selectedUserIds : [],
        hidden_user_ids:
          privacyMode === "hide_from_people" ? hiddenUserIds : [],
        allow_sharing: allowSharing,
        allow_download: allowDownload,
        music_url: musicUrl,
        music_path: musicPath,
        music_name: musicName,
        voice_over_url: voiceOverUrl,
        video_trim_start: videoTrimStart,
        video_trim_end: Math.min(videoTrimEnd, MAX_DURATION_SECONDS),
        video_muted: muteVideoSound,
        music_trim_start: mp3TrimStart,
        music_trim_end: Math.min(mp3TrimEnd, MAX_DURATION_SECONDS),
        created_at: nowIso,
        expires_at: expiresIso,
      });

      if (insErr) {
        setErrorMsg(insErr.message);
        setSaving(false);
        return;
      }

      setCreateOpen(false);
      setTextContent("");
      setFile(null);
      setMp3File(null);
      setVoiceBlob(null);
      setRotationDeg(0);
      setCropPreset("original");
      setFilterId("none");
      setMuteVideoSound(false);
      setAllowDownload(false);
      setVideoTrimStart(0);
      setVideoTrimEnd(MAX_DURATION_SECONDS);
      setMp3TrimStart(0);
      setMp3TrimEnd(MAX_DURATION_SECONDS);
      setMediaType("text");
      setSelectedUserIds([]);
      setHiddenUserIds([]);
      await loadSeeMi();
    } finally {
      setSaving(false);
    }
  }

  async function executeConfirmedDelete(item: SeeMiStatusItem) {
    if (!userId || item.user_id !== userId) return;
    setDeletingId(item.id);

    try {
      const bucket = item.media_bucket || "seemi-media";
      const paths = [item.media_path, item.music_path].filter(
        (p): p is string => Boolean(p)
      );
      if (paths.length > 0) {
        await supabase.storage.from(bucket).remove(paths);
      }

      await supabase.from("seemi_statuses").delete().eq("id", item.id);

      setStatuses((prev) => prev.filter((s) => s.id !== item.id));
      setConfirmDeleteItem(null);
      setMenuOpen(false);

      if (viewerAuthorId === userId) {
        const remainingMine = statuses.filter(
          (s) => s.user_id === userId && s.id !== item.id
        );
        if (remainingMine.length === 0) {
          setViewerAuthorId(null);
        } else {
          setViewerIndex(0);
        }
      }
    } finally {
      setDeletingId(null);
    }
  }

  async function handleShareStatus(item: SeeMiStatusItem) {
    setMenuOpen(false);
    if (!item.allow_sharing && item.user_id !== userId) {
      setActionBanner("Sharing is turned off for this SEE MI.");
      return;
    }
    const shareUrl =
      typeof window !== "undefined"
        ? `${window.location.origin}/dashboard?seemi=${item.id}`
        : "";
    try {
      if (navigator.share) {
        await navigator.share({
          title: `${item.author_name}'s SEE MI`,
          text:
            item.content || `Check out ${item.author_name}'s SEE MI on POJAX`,
          url: shareUrl,
        });
      } else if (shareUrl && navigator.clipboard) {
        await navigator.clipboard.writeText(shareUrl);
        setActionBanner("SEE MI link copied to clipboard.");
      }
    } catch {
      // User cancelled share sheet
    }
  }

  async function handleDownloadStatus(item: SeeMiStatusItem) {
    setMenuOpen(false);
    if (!item.allow_download && item.user_id !== userId) {
      setActionBanner("Downloading is disabled by the SEE MI owner.");
      return;
    }
    const targetUrl = item.media_url || item.music_url;
    if (!targetUrl) return;
    const anchor = document.createElement("a");
    anchor.href = targetUrl;
    anchor.download = `seemi-${item.id}`;
    anchor.target = "_blank";
    anchor.rel = "noopener noreferrer";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  }

  async function handleReportStatus(item: SeeMiStatusItem) {
    setMenuOpen(false);
    await supabase.from("member_notifications").insert({
      recipient_id: userId,
      actor_id: userId,
      notification_type: "seemi_report",
      message: `Report submitted for ${item.author_name}'s SEE MI status.`,
      is_read: true,
    });
    setActionBanner("SEE MI report submitted.");
  }

  async function handleReact(item: SeeMiStatusItem, emoji: string) {
    if (!userId) return;
    setStatuses((prev) =>
      prev.map((s) => (s.id === item.id ? { ...s, my_reaction: emoji } : s))
    );
    await supabase.from("seemi_reactions").upsert(
      { status_id: item.id, user_id: userId, emoji },
      { onConflict: "status_id,user_id" }
    );
  }

  async function handleSendReply(e: React.FormEvent) {
    e.preventDefault();
    if (!currentSlide || !replyText.trim() || !userId) return;

    const cleanReply = replyText.trim();
    setReplyText("");
    setActionBanner(`Reply sent to ${currentSlide.author_name}`);

    if (currentSlide.user_id !== userId) {
      await supabase.from("member_notifications").insert({
        recipient_id: currentSlide.user_id,
        actor_id: userId,
        notification_type: "seemi_reply",
        message: `${myName || "Someone"} replied to your SEE MI: "${cleanReply}"`,
        is_read: false,
      });
    }
  }

  const activeFilterCss =
    FILTERS.find((f) => f.id === filterId)?.cssFilter ?? "none";

  const activeCropClass =
    cropPreset === "square"
      ? "aspect-square max-h-[54vh] w-auto"
      : cropPreset === "portrait"
      ? "aspect-[4/5] max-h-[56vh] w-auto"
      : "max-h-[56vh] w-full";

  const activeTransformStyle: React.CSSProperties = {
    transform: `rotate(${rotationDeg}deg)`,
    filter: activeFilterCss === "none" ? undefined : activeFilterCss,
  };

  const effectiveMuted =
    viewerMutedOverride ?? Boolean(currentSlide?.video_muted);

  const canDownloadCurrent =
    Boolean(currentSlide) &&
    (currentSlide?.user_id === userId || Boolean(currentSlide?.allow_download));

  const canShareCurrent =
    Boolean(currentSlide) &&
    (currentSlide?.user_id === userId || Boolean(currentSlide?.allow_sharing));

  return (
    <section
      aria-label="SEE MI Status Board"
      className="rounded-2xl border border-slate-800 bg-[#0b1324] p-3.5 text-white shadow-lg"
    >
      <audio ref={musicAudioRef} preload="auto" className="hidden" />
      <audio ref={voiceAudioRef} preload="auto" className="hidden" />

      <div className="mb-3 flex items-center justify-between">
        <div>
          <h2 className="text-sm font-extrabold tracking-wide text-white">
            SEE MI
          </h2>
          <p className="text-[11px] text-slate-400">
            24h status · Max 60s · Blue = unseen, Cream = viewed
          </p>
        </div>
      </div>

      {/* Horizontal Circular Bubbles */}
      <div className="flex items-start gap-3.5 overflow-x-auto pb-1">
        <div className="flex w-16 shrink-0 flex-col items-center">
          <div className="relative">
            <button
              type="button"
              onClick={() =>
                groupedAuthors.mine
                  ? openAuthorViewer(userId)
                  : setCreateOpen(true)
              }
              aria-label="Your SEE MI status"
              className={`flex h-14 w-14 items-center justify-center overflow-hidden rounded-full border-2 p-0.5 transition hover:scale-105 ${
                groupedAuthors.mine
                  ? groupedAuthors.mine.hasUnseen
                    ? "border-sky-400"
                    : "border-[#f5f0e6]"
                  : "border-slate-600"
              }`}
            >
              {myAvatar ? (
                <img
                  src={myAvatar}
                  alt={myName || "Your SEE MI"}
                  className="h-full w-full rounded-full object-cover"
                />
              ) : (
                <span className="flex h-full w-full items-center justify-center rounded-full bg-slate-800 text-base font-bold text-white">
                  {(myName || "Y").charAt(0).toUpperCase()}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setErrorMsg("");
                setCreateOpen(true);
              }}
              aria-label="Create new SEE MI status"
              className="absolute -bottom-0.5 -right-0.5 flex h-5 w-5 items-center justify-center rounded-full border-2 border-[#0b1324] bg-sky-500 text-xs font-black text-slate-950 hover:bg-sky-400"
            >
              +
            </button>
          </div>
          <span className="mt-1.5 w-full truncate text-center text-[11px] font-semibold text-slate-200">
            Your SEE MI
          </span>
        </div>

        {loading ? (
          <div className="flex items-center py-4 text-xs text-slate-400">
            Loading SEE MI...
          </div>
        ) : (
          groupedAuthors.others.map((author) => (
            <div
              key={author.userId}
              className="flex w-16 shrink-0 flex-col items-center"
            >
              <button
                type="button"
                onClick={() => openAuthorViewer(author.userId)}
                aria-label={`Open ${author.name}'s SEE MI`}
                className={`flex h-14 w-14 items-center justify-center overflow-hidden rounded-full border-2 p-0.5 transition hover:scale-105 ${
                  author.hasUnseen ? "border-sky-400" : "border-[#f5f0e6]"
                }`}
              >
                {author.avatar ? (
                  <img
                    src={author.avatar}
                    alt={author.name}
                    className="h-full w-full rounded-full object-cover"
                  />
                ) : (
                  <span className="flex h-full w-full items-center justify-center rounded-full bg-slate-800 text-base font-bold text-white">
                    {author.name.charAt(0).toUpperCase()}
                  </span>
                )}
              </button>
              <span className="mt-1.5 w-full truncate text-center text-[11px] font-medium text-slate-200">
                {author.name.split(" ")[0]}
              </span>
            </div>
          ))
        )}
      </div>

      {/* Viewer Modal */}
      {currentSlide && activeAuthorGroup && (
        <div
          onContextMenu={(e) => {
            if (!canDownloadCurrent) e.preventDefault();
          }}
          className="fixed inset-0 z-50 flex flex-col justify-between bg-black/95 p-4 text-white select-none"
        >
          <div>
            {/* Segmented status count bars */}
            <div className="mb-2 flex items-center gap-1.5">
              {activeAuthorGroup.items.map((st, idx) => (
                <div
                  key={st.id}
                  className={`h-1 flex-1 rounded-full ${
                    idx <= viewerIndex ? "bg-sky-400" : "bg-white/25"
                  }`}
                />
              ))}
            </div>

            <div className="relative flex items-start justify-between gap-2">
              <div className="flex min-w-0 flex-col gap-1.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <Link
                    href={`/profile/${currentSlide.user_id}`}
                    onClick={() => setViewerAuthorId(null)}
                    className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full border border-sky-400 bg-slate-800"
                  >
                    {currentSlide.author_avatar ? (
                      <img
                        src={currentSlide.author_avatar}
                        alt={currentSlide.author_name}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <span className="text-sm font-bold">
                        {currentSlide.author_name.charAt(0).toUpperCase()}
                      </span>
                    )}
                  </Link>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <Link
                        href={`/profile/${currentSlide.user_id}`}
                        onClick={() => setViewerAuthorId(null)}
                        className="truncate text-sm font-bold hover:underline"
                      >
                        {currentSlide.author_name}
                      </Link>
                      <span className="rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-bold text-sky-200">
                        {viewerIndex + 1} of {activeAuthorGroup.items.length}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-300">
                      {PRIVACY_LABELS[currentSlide.privacy_mode].title} ·{" "}
                      {formatTimeRemaining(
                        currentSlide.created_at,
                        currentSlide.expires_at
                      )}
                    </p>
                  </div>
                </div>

                {/* Music file name in top-left position: transparent bg with thin outline border */}
                {currentSlide.music_name && (
                  <div className="inline-flex w-fit max-w-[240px] items-center gap-1.5 rounded-lg border border-white/45 bg-transparent px-2.5 py-1 text-[11px] font-medium text-white">
                    <span>🎵</span>
                    <span className="truncate">{currentSlide.music_name}</span>
                  </div>
                )}
              </div>

              {/* Top-right Sound On/Off button + 3 upright dots + Close */}
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={toggleViewerSound}
                  className="rounded-full border border-white/30 bg-white/10 px-3 py-1.5 text-xs font-bold text-white hover:bg-white/20"
                >
                  {effectiveMuted ? "🔇 Muted" : "🔊 Sound On"}
                </button>

                <button
                  type="button"
                  aria-label="SEE MI options"
                  onClick={() => setMenuOpen((prev) => !prev)}
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15 text-lg font-black hover:bg-white/25"
                >
                  ⋮
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    setViewerAuthorId(null);
                  }}
                  className="rounded-full bg-white/15 px-3 py-1.5 text-sm font-bold hover:bg-white/25"
                >
                  ✕
                </button>
              </div>

              {menuOpen && (
                <div className="absolute right-0 top-12 z-40 w-52 rounded-2xl border border-slate-700 bg-[#111827] p-1.5 text-xs shadow-2xl">
                  {canShareCurrent && (
                    <button
                      type="button"
                      onClick={() => void handleShareStatus(currentSlide)}
                      className="flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left font-semibold text-white hover:bg-slate-800"
                    >
                      <span>Share SEE MI</span>
                      <span>↗</span>
                    </button>
                  )}

                  {canDownloadCurrent &&
                    (currentSlide.media_url || currentSlide.music_url) && (
                      <button
                        type="button"
                        onClick={() => void handleDownloadStatus(currentSlide)}
                        className="flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left font-semibold text-sky-300 hover:bg-slate-800"
                      >
                        <span>Download SEE MI</span>
                        <span>↓</span>
                      </button>
                    )}

                  <div className="rounded-xl px-3 py-2 text-[11px] text-slate-400">
                    Statuses: {activeAuthorGroup.items.length} ·{" "}
                    {PRIVACY_LABELS[currentSlide.privacy_mode].title}
                  </div>

                  {currentSlide.user_id === userId ? (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        setConfirmDeleteItem(currentSlide);
                      }}
                      className="flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left font-bold text-rose-400 hover:bg-rose-950/50"
                    >
                      <span>Delete SEE MI</span>
                      <span>🗑</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleReportStatus(currentSlide)}
                      className="flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left font-semibold text-amber-300 hover:bg-slate-800"
                    >
                      <span>Report SEE MI</span>
                      <span>⚑</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Center Media Stage — hold down to pause, release to play (no Pause button) */}
          <div
            onPointerDown={handleHoldStart}
            onPointerUp={handleHoldEnd}
            onPointerLeave={handleHoldEnd}
            onPointerCancel={handleHoldEnd}
            style={{
              backgroundColor:
                currentSlide.media_type === "text"
                  ? currentSlide.bg_color || TEXT_BACKGROUNDS[0]
                  : "#000000",
            }}
            className="relative my-3 flex flex-1 flex-col items-center justify-center overflow-hidden rounded-2xl border border-white/10 p-4 text-center"
          >
            {holdingToPause && (
              <span className="pointer-events-none absolute top-3 rounded-full bg-black/70 px-3 py-1 text-[11px] font-bold text-white">
                Paused (release to play)
              </span>
            )}

            {currentSlide.media_type === "video" && currentSlide.media_url ? (
              currentSlide.music_url &&
              !currentSlide.media_url.match(/\.(mp4|webm|mov|m4v)(\?|$)/i) ? (
                <img
                  src={currentSlide.media_url}
                  alt={currentSlide.content || "SEE MI music story"}
                  draggable={canDownloadCurrent}
                  className="max-h-[60vh] w-full rounded-xl object-contain"
                />
              ) : (
                <video
                  ref={viewerVideoRef}
                  src={currentSlide.media_url}
                  autoPlay
                  playsInline
                  preload="auto"
                  muted={effectiveMuted}
                  controlsList="nodownload noplaybackrate nofullscreen"
                  disablePictureInPicture
                  className="max-h-[60vh] w-full rounded-xl object-contain"
                />
              )
            ) : currentSlide.media_type === "photo" &&
              currentSlide.media_url ? (
              <img
                src={currentSlide.media_url}
                alt={currentSlide.content || "SEE MI photo"}
                draggable={canDownloadCurrent}
                className="max-h-[60vh] w-full rounded-xl object-contain"
              />
            ) : (
              <p className="max-w-lg whitespace-pre-wrap text-xl font-bold leading-relaxed text-white sm:text-2xl">
                {currentSlide.content}
              </p>
            )}

            {currentSlide.voice_over_url && (
              <div className="mt-3">
                <span className="rounded-full border border-white/30 bg-transparent px-2.5 py-1 text-[11px] text-sky-200">
                  🎙 Voice over
                </span>
              </div>
            )}

            {currentSlide.media_type !== "text" && currentSlide.content && (
              <p className="mt-2.5 max-w-md text-sm text-white/90">
                {currentSlide.content}
              </p>
            )}
          </div>

          {/* Bottom Controls */}
          <div className="space-y-2.5">
            {activeAuthorGroup.items.length > 1 && (
              <div className="flex items-center justify-between text-xs text-slate-300">
                <button
                  type="button"
                  disabled={viewerIndex === 0}
                  onClick={() => {
                    const nextIdx = Math.max(0, viewerIndex - 1);
                    setViewerIndex(nextIdx);
                    const target = activeAuthorGroup.items[nextIdx];
                    if (target) void recordSingleViewOnce(target);
                  }}
                  className="rounded-full bg-white/10 px-3 py-1 disabled:opacity-30"
                >
                  Previous
                </button>
                <span>
                  Status {viewerIndex + 1} / {activeAuthorGroup.items.length}
                </span>
                <button
                  type="button"
                  disabled={viewerIndex >= activeAuthorGroup.items.length - 1}
                  onClick={() => {
                    const nextIdx = Math.min(
                      activeAuthorGroup.items.length - 1,
                      viewerIndex + 1
                    );
                    setViewerIndex(nextIdx);
                    const target = activeAuthorGroup.items[nextIdx];
                    if (target) void recordSingleViewOnce(target);
                  }}
                  className="rounded-full bg-white/10 px-3 py-1 disabled:opacity-30"
                >
                  Next
                </button>
              </div>
            )}

            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                {QUICK_REACTIONS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => void handleReact(currentSlide, emoji)}
                    className={`rounded-full px-2 py-1 text-lg transition hover:scale-110 ${
                      currentSlide.my_reaction === emoji
                        ? "bg-sky-500/30 ring-1 ring-sky-400"
                        : "bg-white/10"
                    }`}
                  >
                    {emoji}
                  </button>
                ))}
              </div>

              {currentSlide.user_id === userId && (
                <span className="text-xs font-semibold text-slate-300">
                  {currentSlide.view_count}{" "}
                  {currentSlide.view_count === 1 ? "view" : "views"}
                </span>
              )}
            </div>

            {actionBanner && (
              <p className="text-xs font-semibold text-sky-300">
                {actionBanner}
              </p>
            )}

            {currentSlide.user_id !== userId && (
              <form onSubmit={handleSendReply} className="flex gap-2">
                <input
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder={`Reply to ${currentSlide.author_name}...`}
                  className="min-w-0 flex-1 rounded-full bg-white/15 px-4 py-2.5 text-sm text-white placeholder-slate-300 outline-none"
                />
                <button
                  type="submit"
                  className="rounded-full bg-sky-400 px-4 py-2.5 text-xs font-black text-slate-950"
                >
                  Send
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {confirmDeleteItem && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4 text-white">
          <div className="w-full max-w-xs rounded-2xl border border-slate-700 bg-[#111827] p-5 text-center shadow-2xl">
            <h3 className="text-sm font-extrabold text-white">
              Are you sure you want to delete this?
            </h3>
            <p className="mt-2 text-xs text-slate-300">
              This SEE MI status will be permanently removed right away.
            </p>
            <div className="mt-4 flex items-center justify-center gap-2.5">
              <button
                type="button"
                disabled={deletingId === confirmDeleteItem.id}
                onClick={() => setConfirmDeleteItem(null)}
                className="rounded-full bg-slate-800 px-4 py-2 text-xs font-bold text-slate-200 hover:bg-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingId === confirmDeleteItem.id}
                onClick={() => void executeConfirmedDelete(confirmDeleteItem)}
                className="rounded-full bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-500 disabled:opacity-50"
              >
                {deletingId === confirmDeleteItem.id
                  ? "Deleting..."
                  : "Yes, Delete"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create SEE MI Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 text-white">
          <form
            onSubmit={handlePublishStatus}
            className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-700 bg-[#0f172a] p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-extrabold">Create SEE MI</h3>
                <p className="text-[11px] text-slate-400">
                  Photo + music plays as video · Max 60s · Deleted after 24h
                </p>
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={() => setCreateOpen(false)}
                className="text-lg text-slate-400 hover:text-white"
              >
                ✕
              </button>
            </div>

            {errorMsg && (
              <p className="mt-3 rounded-xl bg-rose-950/80 p-2.5 text-xs text-rose-200">
                {errorMsg}
              </p>
            )}

            <div className="mt-3 grid grid-cols-3 gap-2">
              {(["text", "photo", "video"] as SeeMiMediaType[]).map((type) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => {
                    setMediaType(type);
                    setFile(null);
                    setRotationDeg(0);
                    setCropPreset("original");
                    setFilterId("none");
                    setMuteVideoSound(false);
                  }}
                  className={`rounded-xl py-2 text-xs font-bold capitalize ${
                    mediaType === type
                      ? "bg-sky-400 text-slate-950"
                      : "bg-slate-800 text-slate-200"
                  }`}
                >
                  {type}
                </button>
              ))}
            </div>

            {mediaType === "text" && (
              <div className="mt-3">
                <textarea
                  value={textContent}
                  onChange={(e) => setTextContent(e.target.value)}
                  rows={3}
                  maxLength={500}
                  placeholder="Type your SEE MI status..."
                  style={{ backgroundColor: bgColor }}
                  className="w-full rounded-xl border border-white/15 p-3 text-sm font-semibold text-white placeholder-white/60 outline-none"
                />
                <div className="mt-2 flex items-center gap-2">
                  {TEXT_BACKGROUNDS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setBgColor(hex)}
                      style={{ backgroundColor: hex }}
                      aria-label={`Background ${hex}`}
                      className={`h-6 w-6 rounded-full border ${
                        bgColor === hex
                          ? "scale-110 border-sky-300"
                          : "border-white/20"
                      }`}
                    />
                  ))}
                </div>
              </div>
            )}

            {(mediaType === "photo" || mediaType === "video") && (
              <div className="mt-3 space-y-3">
                <input
                  type="file"
                  accept={mediaType === "photo" ? "image/*" : "video/*"}
                  onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                  className="block w-full text-xs text-slate-300 file:mr-3 file:rounded-full file:border-0 file:bg-sky-500 file:px-3 file:py-1.5 file:font-bold file:text-slate-950"
                />

                {mediaPreviewUrl && (
                  <div className="space-y-2.5 rounded-xl border border-slate-800 bg-slate-950 p-3">
                    <div className="flex items-center justify-center overflow-hidden rounded-lg bg-black p-2">
                      {mediaType === "photo" ? (
                        <img
                          src={mediaPreviewUrl}
                          alt="Preview"
                          style={activeTransformStyle}
                          className={`${activeCropClass} rounded-lg object-cover transition`}
                        />
                      ) : (
                        <video
                          ref={previewVideoRef}
                          src={mediaPreviewUrl}
                          controls
                          playsInline
                          muted={muteVideoSound}
                          style={activeTransformStyle}
                          className={`${activeCropClass} rounded-lg object-contain transition`}
                        />
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {CROP_PRESETS.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => setCropPreset(c.id)}
                          className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${
                            cropPreset === c.id
                              ? "bg-sky-400 text-slate-950"
                              : "bg-slate-800 text-slate-200"
                          }`}
                        >
                          {c.label}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() =>
                          setRotationDeg((prev) => (prev + 90) % 360)
                        }
                        className="rounded-full bg-slate-800 px-2.5 py-1 text-[11px] font-bold text-sky-300 hover:bg-slate-700"
                      >
                        Rotate 90° ({rotationDeg}°)
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {FILTERS.map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setFilterId(f.id)}
                          className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                            filterId === f.id
                              ? "bg-cyan-400 text-slate-950"
                              : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>

                    {mediaType === "video" && (
                      <div className="space-y-2 pt-1">
                        <WhatsAppRangeTrimmer
                          label="PojaX Video Trim"
                          totalDuration={
                            videoDurationSec || MAX_DURATION_SECONDS
                          }
                          trimStart={videoTrimStart}
                          trimEnd={videoTrimEnd}
                          currentSec={previewVideoSec}
                          onChangeStart={handleVideoTrimStartChange}
                          onChangeEnd={handleVideoTrimEndChange}
                        />

                        <label className="flex cursor-pointer items-center justify-between rounded-lg bg-slate-900 px-2.5 py-2 text-xs font-semibold text-slate-200">
                          <span>Mute original video sound</span>
                          <input
                            type="checkbox"
                            checked={muteVideoSound}
                            onChange={(e) => setMuteVideoSound(e.target.checked)}
                          />
                        </label>
                      </div>
                    )}
                  </div>
                )}

                <input
                  value={textContent}
                  onChange={(e) => setTextContent(e.target.value)}
                  placeholder="Optional caption..."
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white outline-none"
                />
              </div>
            )}

            {/* Local MP3 Music (MP3 only, max 60s + WhatsApp trim) & Voice Over */}
            <div className="mt-4 space-y-2.5 rounded-xl border border-slate-800 bg-slate-900/70 p-3">
              <div>
                <label className="block text-xs font-bold text-slate-200">
                  Local Music (MP3 only · Max 60s)
                </label>
                <input
                  type="file"
                  accept=".mp3,audio/mpeg"
                  onChange={handleMp3Select}
                  className="mt-1.5 block w-full text-xs text-slate-300 file:mr-3 file:rounded-full file:border-0 file:bg-slate-700 file:px-3 file:py-1 file:font-bold file:text-white"
                />
                {mp3File && (
                  <div className="mt-2 space-y-2">
                    <div className="flex items-center justify-between text-[11px] text-sky-300">
                      <span className="truncate">🎵 {mp3File.name}</span>
                      <button
                        type="button"
                        onClick={() => setMp3File(null)}
                        className="ml-2 font-bold text-rose-400"
                      >
                        Remove
                      </button>
                    </div>

                    <WhatsAppRangeTrimmer
                      label="WhatsApp Music Trim"
                      totalDuration={mp3DurationSec || MAX_DURATION_SECONDS}
                      trimStart={mp3TrimStart}
                      trimEnd={mp3TrimEnd}
                      currentSec={previewMp3Sec}
                      onChangeStart={handleMp3TrimStartChange}
                      onChangeEnd={handleMp3TrimEndChange}
                    />
                  </div>
                )}
                {mp3PreviewUrl && (
                  <audio
                    ref={previewMp3Ref}
                    src={mp3PreviewUrl}
                    controls
                    className="mt-1.5 h-8 w-full"
                  />
                )}
              </div>

              <div className="border-t border-slate-800 pt-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-200">
                    Voice Over
                  </span>
                  <button
                    type="button"
                    onClick={() => void toggleVoiceRecording()}
                    className={`rounded-full px-3 py-1 text-xs font-bold ${
                      recordingVoice
                        ? "bg-rose-600 text-white"
                        : "bg-sky-500/20 text-sky-300 hover:bg-sky-500/30"
                    }`}
                  >
                    {recordingVoice ? "⏹ Stop Recording" : "🎙 Record Voice Over"}
                  </button>
                </div>
                {voicePreviewUrl && (
                  <div className="mt-1.5 flex items-center gap-2">
                    <audio
                      src={voicePreviewUrl}
                      controls
                      className="h-8 flex-1"
                    />
                    <button
                      type="button"
                      onClick={() => setVoiceBlob(null)}
                      className="text-xs font-bold text-rose-400"
                    >
                      Clear
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Privacy Options + Share & Download Controls */}
            <div className="mt-4">
              <label className="block text-xs font-bold text-slate-200">
                Who can see this SEE MI
              </label>
              <div className="mt-2 space-y-1.5">
                {(Object.keys(PRIVACY_LABELS) as SeeMiPrivacyMode[]).map(
                  (mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setPrivacyMode(mode)}
                      className={`flex w-full items-center justify-between rounded-xl border p-2.5 text-left transition ${
                        privacyMode === mode
                          ? "border-sky-400 bg-sky-500/15"
                          : "border-slate-800 bg-slate-900/70"
                      }`}
                    >
                      <div>
                        <p className="text-xs font-bold text-white">
                          {PRIVACY_LABELS[mode].title}
                        </p>
                        <p className="text-[11px] text-slate-400">
                          {PRIVACY_LABELS[mode].subtitle}
                        </p>
                      </div>
                      {privacyMode === mode && (
                        <span className="text-xs font-bold text-sky-300">
                          Active
                        </span>
                      )}
                    </button>
                  )
                )}
              </div>

              <label className="mt-2.5 flex cursor-pointer items-center justify-between rounded-xl border border-slate-800 bg-slate-900/70 p-2.5 text-xs font-semibold text-slate-200">
                <span>Allow people to share your SEE MI</span>
                <input
                  type="checkbox"
                  checked={allowSharing}
                  onChange={(e) => setAllowSharing(e.target.checked)}
                />
              </label>

              <label className="mt-2 flex cursor-pointer items-center justify-between rounded-xl border border-slate-800 bg-slate-900/70 p-2.5 text-xs font-semibold text-slate-200">
                <span>Allow people to download your SEE MI</span>
                <input
                  type="checkbox"
                  checked={allowDownload}
                  onChange={(e) => setAllowDownload(e.target.checked)}
                />
              </label>
            </div>

            {privacyMode === "selected_people" && (
              <div className="mt-3 max-h-36 space-y-1 overflow-y-auto rounded-xl border border-slate-800 bg-slate-900 p-2.5">
                <p className="mb-1 text-[11px] font-bold text-slate-300">
                  Pick allowed connections ({selectedUserIds.length} selected)
                </p>
                {connections.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    No connections found yet.
                  </p>
                ) : (
                  connections.map((person) => {
                    const checked = selectedUserIds.includes(person.userId);
                    return (
                      <label
                        key={person.userId}
                        className="flex cursor-pointer items-center justify-between rounded-lg px-2 py-1 text-xs hover:bg-slate-800"
                      >
                        <span className="truncate">{person.name}</span>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSelectedUserIds((prev) =>
                              checked
                                ? prev.filter((id) => id !== person.userId)
                                : [...prev, person.userId]
                            )
                          }
                        />
                      </label>
                    );
                  })
                )}
              </div>
            )}

            {privacyMode === "hide_from_people" && (
              <div className="mt-3 max-h-36 space-y-1 overflow-y-auto rounded-xl border border-slate-800 bg-slate-900 p-2.5">
                <p className="mb-1 text-[11px] font-bold text-slate-300">
                  Hide from ({hiddenUserIds.length} hidden)
                </p>
                {connections.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    No connections found yet.
                  </p>
                ) : (
                  connections.map((person) => {
                    const checked = hiddenUserIds.includes(person.userId);
                    return (
                      <label
                        key={person.userId}
                        className="flex cursor-pointer items-center justify-between rounded-lg px-2 py-1 text-xs hover:bg-slate-800"
                      >
                        <span className="truncate">{person.name}</span>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setHiddenUserIds((prev) =>
                              checked
                                ? prev.filter((id) => id !== person.userId)
                                : [...prev, person.userId]
                            )
                          }
                        />
                      </label>
                    );
                  })
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={saving}
              className="mt-4 w-full rounded-full bg-sky-400 py-2.5 text-sm font-black text-slate-950 hover:bg-sky-300 disabled:opacity-50"
            >
              {saving ? "Publishing..." : "Post SEE MI"}
            </button>
          </form>
        </div>
      )}
    </section>
  );
}