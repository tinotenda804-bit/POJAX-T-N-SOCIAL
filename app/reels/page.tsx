"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase";

type Reaction =
  | "like"
  | "love"
  | "care"
  | "haha"
  | "wow"
  | "sad"
  | "angry";

type ReelVisibility = "public" | "followers" | "friends" | "only_me";
type FeedFilter = "all" | "following" | "saved";

type Reel = {
  id: string;
  source: "reels" | "posts";
  user_id: string;
  caption: string;
  video_path: string;
  bucket: "reels-media" | "post-media" | "private-post-media";
  visibility: ReelVisibility;
  allow_fast_forward: boolean;
  created_at: string;
  video_url: string;
  display_name: string;
  username: string;
  avatar_url: string | null;
  reaction_count: number;
  comment_count: number;
  my_reaction: Reaction | null;
  following: boolean;
  saved: boolean;
};

type ReelComment = {
  id: string;
  reel_id: string;
  user_id: string;
  parent_id: string | null;
  content: string;
  created_at: string;
  display_name: string;
  username?: string;
  like_count: number;
  liked_by_me: boolean;
};

const REACTIONS: {
  id: Reaction;
  emoji: string;
  label: string;
}[] = [
  { id: "like", emoji: "👍", label: "Like" },
  { id: "love", emoji: "❤️", label: "Love" },
  { id: "care", emoji: "🥰", label: "Care" },
  { id: "haha", emoji: "😂", label: "Haha" },
  { id: "wow", emoji: "😮", label: "Wow" },
  { id: "sad", emoji: "😢", label: "Sad" },
  { id: "angry", emoji: "😡", label: "Angry" },
];

const VISIBILITY_OPTIONS: {
  value: ReelVisibility;
  label: string;
  hint: string;
}[] = [
  { value: "public", label: "Public", hint: "Anyone on POJAX T-N" },
  { value: "followers", label: "Followers", hint: "People who follow you" },
  { value: "friends", label: "Friends", hint: "Mutual follows only" },
  { value: "only_me", label: "Only Me", hint: "Private to your account" },
];

const REPORT_REASONS = [
  "Spam or misleading content",
  "Harassment or hate speech",
  "Violence or dangerous acts",
  "Nudity or sexual content",
  "Copyright or intellectual property",
];

const MAX_VIDEO_SIZE = 50 * 1024 * 1024;

function isPlaceholderName(value: string | null | undefined): boolean {
  if (!value) return true;
  const trimmed = value.trim().toLowerCase();
  return !trimmed || trimmed === "pojax member" || trimmed === "member";
}

function pickRealName(params: {
  uid: string;
  candidates: (string | null | undefined)[];
  cachedNames?: Record<string, string>;
  username?: string | null;
  email?: string | null;
}): string {
  const { uid, candidates, cachedNames, username, email } = params;

  for (const raw of candidates) {
    if (!isPlaceholderName(raw)) {
      return raw!.trim();
    }
  }

  if (cachedNames?.[uid] && !isPlaceholderName(cachedNames[uid])) {
    return cachedNames[uid].trim();
  }

  if (username && username.trim()) {
    const clean = username.trim().replace(/^@+/, "");
    if (clean) return clean;
  }

  if (email && email.includes("@")) {
    return email.split("@")[0];
  }

  return `User ${uid.slice(0, 6)}`;
}

function parseVideoMeta(raw: string | null): {
  cleanCaption: string;
  visibility: ReelVisibility;
  allowFastForward: boolean;
} {
  const safe = raw ?? "";
  const match = safe.match(/^\[\[([^\]]*)\]\]\s*([\s\S]*)$/);
  if (!match) {
    return {
      cleanCaption: safe.replace(/\[\[[^\]]*\]\]/g, "").trim(),
      visibility: "public",
      allowFastForward: true,
    };
  }

  let visibility: ReelVisibility = "public";
  let allowFastForward = true;

  for (const part of match[1].split("|")) {
    if (part.startsWith("vis:")) {
      const v = part.slice(4).trim();
      if (
        v === "public" ||
        v === "followers" ||
        v === "friends" ||
        v === "only_me"
      ) {
        visibility = v;
      }
    } else if (part.startsWith("fast:")) {
      allowFastForward = part.slice(5).trim() !== "0";
    }
  }

  return {
    cleanCaption: match[2].trim(),
    visibility,
    allowFastForward,
  };
}

function encodeVideoMeta(
  cleanCaption: string,
  visibility: ReelVisibility,
  allowFastForward: boolean
): string {
  const meta = `[[vis:${visibility}|fast:${allowFastForward ? "1" : "0"}]]`;
  const trimmed = cleanCaption.trim();
  return trimmed ? `${meta} ${trimmed}` : meta;
}

function formatPostAge(iso: string): string {
  const sec = Math.max(
    1,
    Math.floor((Date.now() - new Date(iso).getTime()) / 1000)
  );
  if (sec < 60) return "Just now";
  const mins = Math.floor(sec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

function interleaveMixedReels(items: Reel[]): Reel[] {
  if (items.length <= 2) return items;
  const newerHalf = items.slice(0, Math.ceil(items.length / 2));
  const olderHalf = items.slice(Math.ceil(items.length / 2)).reverse();
  const mixed: Reel[] = [];
  const maxLen = Math.max(newerHalf.length, olderHalf.length);

  for (let i = 0; i < maxLen; i++) {
    if (newerHalf[i]) mixed.push(newerHalf[i]);
    if (olderHalf[i]) mixed.push(olderHalf[i]);
  }
  return mixed;
}

function renderTextWithMentions(
  text: string,
  mentionTargets: { label: string; userId: string }[],
  onNavigate?: () => void
) {
  if (!text) return null;

  const sorted = [...mentionTargets]
    .filter((t) => t.label && t.userId)
    .sort((a, b) => b.label.length - a.label.length);

  const tokens = text.split(/(@[^\s@]+(?:\s+[^\s@]+)?)/g);

  return tokens.map((part, idx) => {
    if (!part.startsWith("@")) {
      return <React.Fragment key={idx}>{part}</React.Fragment>;
    }

    const cleanMention = part.slice(1).trim().toLowerCase();
    const matched =
      sorted.find(
        (t) =>
          t.label.toLowerCase() === cleanMention ||
          t.label.toLowerCase().startsWith(cleanMention) ||
          cleanMention.startsWith(t.label.toLowerCase())
      ) || null;

    if (matched) {
      return (
        <Link
          key={idx}
          href={`/member/${matched.userId}`}
          onClick={onNavigate}
          className="font-bold text-sky-400 underline-offset-2 hover:text-sky-300 hover:underline"
        >
          {part}
        </Link>
      );
    }

    return (
      <span key={idx} className="font-semibold text-sky-400">
        {part}
      </span>
    );
  });
}

export default function ReelsPage() {
  const supabase = createClient();

  const [userId, setUserId] = useState("");
  const [myName, setMyName] = useState("");
  const [reels, setReels] = useState<Reel[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [activeReel, setActiveReel] = useState("");
  const [playing, setPlaying] = useState(true);

  const [muted, setMuted] = useState(false);

  const [feedFilter, setFeedFilter] = useState<FeedFilter>("all");
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  const [speedByReel, setSpeedByReel] = useState<Record<string, number>>({});
  const [heartBurstReelId, setHeartBurstReelId] = useState<string | null>(null);
  const lastTapRef = useRef<{ id: string; time: number }>({ id: "", time: 0 });

  const [reactionPicker, setReactionPicker] = useState("");
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const holdTriggered = useRef(false);

  const [commentsOpen, setCommentsOpen] = useState(false);
  const [comments, setComments] = useState<ReelComment[]>([]);
  const [commentText, setCommentText] = useState("");
  const [replyTo, setReplyTo] = useState<{
    id: string;
    userId: string;
    displayName: string;
  } | null>(null);
  const [commentsLoading, setCommentsLoading] = useState(false);

  const [menuReel, setMenuReel] = useState<Reel | null>(null);
  const [audienceReel, setAudienceReel] = useState<Reel | null>(null);
  const [reportReel, setReportReel] = useState<Reel | null>(null);
  const [reportReason, setReportReason] = useState(REPORT_REASONS[0]);
  const [deletingReelId, setDeletingReelId] = useState<string | null>(null);

  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [caption, setCaption] = useState("");
  const [uploadVisibility, setUploadVisibility] =
    useState<ReelVisibility>("public");
  const [allowFastForward, setAllowFastForward] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadStatusText, setUploadStatusText] = useState("");

  const isLeavingRef = useRef(false);
  const feedContainerRef = useRef<HTMLDivElement | null>(null);
  const videoRefs = useRef<Record<string, HTMLVideoElement | null>>({});

  const stopAllVideosOnExit = useCallback(() => {
    isLeavingRef.current = true;
    setPlaying(false);

    const domVideos = Array.from(document.querySelectorAll("video"));
    const trackedVideos = Object.values(videoRefs.current).filter(
      (v): v is HTMLVideoElement => Boolean(v)
    );
    const allVideos = Array.from(new Set([...trackedVideos, ...domVideos]));

    for (const video of allVideos) {
      try {
        video.muted = true;
        video.defaultMuted = true;
        video.volume = 0;
        video.pause();
        video.src = "";
        video.removeAttribute("src");
        video.load();
      } catch {
        // Ignore media teardown errors
      }
    }
  }, []);

  const pauseAllVideos = useCallback(() => {
    const domVideos = Array.from(document.querySelectorAll("video"));
    for (const video of domVideos) {
      try {
        video.pause();
      } catch {
        // Ignore pause errors
      }
    }
  }, []);

  const resolveMediaUrl = useCallback(
    async (
      bucket: "reels-media" | "post-media" | "private-post-media",
      path: string
    ): Promise<string> => {
      if (!path) return "";
      if (path.startsWith("http://") || path.startsWith("https://")) {
        return path;
      }

      const { data: signed } = await supabase.storage
        .from(bucket)
        .createSignedUrl(path, 3600);
      if (signed?.signedUrl) {
        return signed.signedUrl;
      }

      const { data: pub } = supabase.storage.from(bucket).getPublicUrl(path);
      return pub?.publicUrl || "";
    },
    [supabase]
  );

  const fetchCreatorProfilesMap = useCallback(
    async (ids: string[]) => {
      const map = new Map<
        string,
        { name: string; username: string; avatar: string | null }
      >();
      if (ids.length === 0) return map;

      let cachedNames: Record<string, string> = {};
      try {
        cachedNames = JSON.parse(
          localStorage.getItem("pojax_member_names") || "{}"
        );
      } catch {
        cachedNames = {};
      }

      const [privRes, pubRes] = await Promise.all([
        supabase.from("profiles").select("*").in("id", ids),
        supabase
          .from("member_public_profiles")
          .select("*")
          .in("user_id", ids),
      ]);

      const privById = new Map<string, Record<string, unknown>>();
      for (const row of (privRes.data ?? []) as Record<string, unknown>[]) {
        const id = String(row.id || row.user_id || "");
        if (id) privById.set(id, row);
      }

      const pubById = new Map<string, Record<string, unknown>>();
      for (const row of (pubRes.data ?? []) as Record<string, unknown>[]) {
        const id = String(row.user_id || row.id || "");
        if (id) pubById.set(id, row);
      }

      for (const uid of ids) {
        const priv = privById.get(uid) ?? {};
        const pub = pubById.get(uid) ?? {};

        const username = String(priv.username || pub.username || "").trim();

        const resolvedName = pickRealName({
          uid,
          candidates: [
            pub.display_name as string | undefined,
            pub.full_name as string | undefined,
            pub.name as string | undefined,
            priv.full_name as string | undefined,
            priv.display_name as string | undefined,
            priv.name as string | undefined,
          ],
          cachedNames,
          username,
          email: priv.email as string | undefined,
        });

        const avatar =
          (priv.avatar_url as string | undefined) ||
          (pub.avatar_url as string | undefined) ||
          null;

        map.set(uid, {
          name: resolvedName,
          username,
          avatar,
        });
        cachedNames[uid] = resolvedName;
      }

      try {
        localStorage.setItem(
          "pojax_member_names",
          JSON.stringify(cachedNames)
        );
      } catch {
        // Ignore storage errors
      }

      return map;
    },
    [supabase]
  );

  const loadReels = useCallback(
    async (
      memberId: string,
      currentMemberName?: string,
      focusReelId?: string
    ) => {
      setError("");

      const [reelRes, videoPostsRes] = await Promise.all([
        supabase
          .from("reels")
          .select("id,user_id,caption,video_path,created_at")
          .order("created_at", { ascending: false })
          .limit(30),
        supabase
          .from("posts")
          .select(
            "id,user_id,content,media_path,media_type,media_bucket,created_at"
          )
          .eq("media_type", "video")
          .order("created_at", { ascending: false })
          .limit(30),
      ]);

      const rawReels = reelRes.data ?? [];
      const rawVideoPosts = (videoPostsRes.data ?? []).filter((p) =>
        Boolean(p.media_path)
      );

      type CombinedEntry = {
        id: string;
        source: "reels" | "posts";
        user_id: string;
        rawText: string;
        video_path: string;
        bucket: "reels-media" | "post-media" | "private-post-media";
        created_at: string;
      };

      const combined: CombinedEntry[] = [
        ...rawReels.map((r) => ({
          id: r.id,
          source: "reels" as const,
          user_id: r.user_id,
          rawText: r.caption ?? "",
          video_path: r.video_path,
          bucket: "reels-media" as const,
          created_at: r.created_at,
        })),
        ...rawVideoPosts.map((p) => ({
          id: p.id,
          source: "posts" as const,
          user_id: p.user_id,
          rawText: p.content ?? "",
          video_path: p.media_path as string,
          bucket:
            (p.media_bucket as
              | "reels-media"
              | "post-media"
              | "private-post-media"
              | null) || "post-media",
          created_at: p.created_at,
        })),
      ];

      if (combined.length === 0) {
        setReels([]);
        return;
      }

      const creatorIds = [...new Set(combined.map((item) => item.user_id))];
      const reelOnlyIds = rawReels.map((r) => r.id);

      const [
        creatorMap,
        memberFollowsResult,
        userFollowsResult,
        saveResult,
        reelReactionResult,
        reelCommentResult,
      ] = await Promise.all([
        fetchCreatorProfilesMap(creatorIds),
        supabase
          .from("member_follows")
          .select("followed_id")
          .eq("follower_id", memberId)
          .in("followed_id", creatorIds),
        supabase
          .from("user_follows")
          .select("following_id")
          .eq("follower_id", memberId)
          .in("following_id", creatorIds),
        reelOnlyIds.length > 0
          ? supabase
              .from("reel_saves")
              .select("reel_id")
              .eq("user_id", memberId)
              .in("reel_id", reelOnlyIds)
          : Promise.resolve({ data: [] }),
        reelOnlyIds.length > 0
          ? supabase
              .from("reel_reactions")
              .select("reel_id,user_id,reaction")
              .in("reel_id", reelOnlyIds)
          : Promise.resolve({ data: [] }),
        reelOnlyIds.length > 0
          ? supabase
              .from("reel_comments")
              .select("reel_id")
              .in("reel_id", reelOnlyIds)
          : Promise.resolve({ data: [] }),
      ]);

      const followingSet = new Set<string>([
        ...(memberFollowsResult.data ?? []).map((f) => f.followed_id),
        ...(userFollowsResult.data ?? []).map((f) => f.following_id),
      ]);

      try {
        const localFollows: string[] = JSON.parse(
          localStorage.getItem(`pojax_following_${memberId}`) || "[]"
        );
        localFollows.forEach((id) => followingSet.add(id));
      } catch {
        // Ignore storage errors
      }

      const savedSet = new Set((saveResult.data ?? []).map((s) => s.reel_id));
      const allReactions = reelReactionResult.data ?? [];
      const allComments = reelCommentResult.data ?? [];

      const prepared: Reel[] = [];

      for (const item of combined) {
        const parsed = parseVideoMeta(item.rawText);

        if (parsed.visibility === "only_me" && item.user_id !== memberId) {
          continue;
        }

        const resolvedUrl = await resolveMediaUrl(item.bucket, item.video_path);
        if (!resolvedUrl) continue;

        const creatorInfo = creatorMap.get(item.user_id);
        const displayName = pickRealName({
          uid: item.user_id,
          candidates: [
            creatorInfo?.name,
            item.user_id === memberId ? currentMemberName : undefined,
          ],
          username: creatorInfo?.username,
        });

        const itemReactions =
          item.source === "reels"
            ? allReactions.filter((r) => r.reel_id === item.id)
            : [];
        const myReactionRow = itemReactions.find(
          (r) => r.user_id === memberId
        );

        prepared.push({
          id: item.id,
          source: item.source,
          user_id: item.user_id,
          caption: parsed.cleanCaption,
          video_path: item.video_path,
          bucket: item.bucket,
          visibility: parsed.visibility,
          allow_fast_forward: parsed.allowFastForward,
          created_at: item.created_at,
          video_url: resolvedUrl,
          display_name: displayName,
          username: creatorInfo?.username || "",
          avatar_url: creatorInfo?.avatar || null,
          reaction_count: itemReactions.length,
          comment_count:
            item.source === "reels"
              ? allComments.filter((c) => c.reel_id === item.id).length
              : 0,
          my_reaction: (myReactionRow?.reaction as Reaction) ?? null,
          following: followingSet.has(item.user_id),
          saved: savedSet.has(item.id),
        });
      }

      const ordered = focusReelId
        ? [
            ...prepared.filter((r) => r.id === focusReelId),
            ...interleaveMixedReels(
              prepared.filter((r) => r.id !== focusReelId)
            ),
          ]
        : interleaveMixedReels(prepared);

      setReels(ordered);

      if (focusReelId && ordered.some((r) => r.id === focusReelId)) {
        setActiveReel(focusReelId);
        setPlaying(true);
      } else if (ordered.length > 0) {
        setActiveReel((prev) => prev || ordered[0].id);
      }
    },
    [supabase, fetchCreatorProfilesMap, resolveMediaUrl]
  );

  const visibleReels = reels.filter((reel) => {
    if (feedFilter === "following" && !reel.following && reel.user_id !== userId) {
      return false;
    }
    if (feedFilter === "saved" && !reel.saved) {
      return false;
    }
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      reel.display_name.toLowerCase().includes(q) ||
      reel.username.toLowerCase().includes(q) ||
      reel.caption.toLowerCase().includes(q)
    );
  });

  const jumpToNextReel = useCallback(() => {
    const idx = visibleReels.findIndex((r) => r.id === activeReel);
    if (idx === -1 || idx >= visibleReels.length - 1) return;
    const nextReel = visibleReels[idx + 1];
    const targetEl = document.querySelector(`[data-reel-id="${nextReel.id}"]`);
    if (targetEl) {
      targetEl.scrollIntoView({ behavior: "smooth", block: "start" });
      setActiveReel(nextReel.id);
      setPlaying(true);
    }
  }, [visibleReels, activeReel]);

  useEffect(() => {
    let active = true;
    isLeavingRef.current = false;

    async function initialize() {
      const { data, error: authErr } = await supabase.auth.getUser();

      if (!active) return;

      if (authErr || !data.user) {
        stopAllVideosOnExit();
        window.location.replace("/login");
        return;
      }

      const uid = data.user.id;
      setUserId(uid);

      const selfMap = await fetchCreatorProfilesMap([uid]);
      const selfProfile = selfMap.get(uid);

      const resolvedName = pickRealName({
        uid,
        candidates: [
          selfProfile?.name,
          data.user.user_metadata?.full_name as string | undefined,
          data.user.user_metadata?.name as string | undefined,
          data.user.user_metadata?.display_name as string | undefined,
        ],
        username: selfProfile?.username,
        email: data.user.email,
      });

      setMyName(resolvedName);

      try {
        const names = JSON.parse(
          localStorage.getItem("pojax_member_names") || "{}"
        );
        names[uid] = resolvedName;
        localStorage.setItem("pojax_member_names", JSON.stringify(names));
      } catch {
        // Ignore storage errors
      }

      await loadReels(uid, resolvedName);
      if (active) setLoading(false);
    }

    initialize();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session) {
        stopAllVideosOnExit();
        window.location.replace("/login");
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [supabase, fetchCreatorProfilesMap, loadReels, stopAllVideosOnExit]);

  useEffect(() => {
    if (visibleReels.length === 0) return;
    if (!visibleReels.some((r) => r.id === activeReel)) {
      setActiveReel(visibleReels[0].id);
      setPlaying(true);
    }
  }, [visibleReels, activeReel]);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        if (isLeavingRef.current) return;
        entries.forEach((entry) => {
          const id = entry.target.getAttribute("data-reel-id");
          if (!id) return;
          if (entry.isIntersecting && entry.intersectionRatio >= 0.6) {
            setActiveReel(id);
            setPlaying(true);
          }
        });
      },
      { threshold: [0.3, 0.6, 0.85] }
    );

    document
      .querySelectorAll("[data-reel-id]")
      .forEach((element) => observer.observe(element));

    return () => observer.disconnect();
  }, [visibleReels]);

  useEffect(() => {
    if (isLeavingRef.current) return;

    Object.entries(videoRefs.current).forEach(([id, video]) => {
      if (!video) return;

      const targetReel = reels.find((r) => r.id === id);
      const isVisibleInFeed = visibleReels.some((r) => r.id === id);
      video.playbackRate = targetReel?.allow_fast_forward
        ? speedByReel[id] ?? 1
        : 1;
      video.muted = muted;
      video.volume = muted ? 0 : 1;

      if (isVisibleInFeed && id === activeReel && playing && !document.hidden) {
        const playPromise = video.play();
        if (playPromise) {
          playPromise.catch(() => {
            video.muted = true;
            video.play().catch(() => setPlaying(false));
          });
        }
      } else {
        video.pause();
      }
    });
  }, [activeReel, playing, muted, speedByReel, reels, visibleReels]);

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.hidden) {
        setPlaying(false);
        pauseAllVideos();
      }
    };

    const handlePageHide = () => {
      stopAllVideosOnExit();
    };

    const handleBeforeUnload = () => {
      stopAllVideosOnExit();
    };

    const handlePopState = () => {
      stopAllVideosOnExit();
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("pagehide", handlePageHide);
    window.addEventListener("beforeunload", handleBeforeUnload);
    window.addEventListener("popstate", handlePopState);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("pagehide", handlePageHide);
      window.removeEventListener("beforeunload", handleBeforeUnload);
      window.removeEventListener("popstate", handlePopState);
      stopAllVideosOnExit();
      videoRefs.current = {};
    };
  }, [pauseAllVideos, stopAllVideosOnExit]);

  function startReactionHold(reelId: string) {
    holdTriggered.current = false;
    if (holdTimer.current) clearTimeout(holdTimer.current);
    holdTimer.current = setTimeout(() => {
      holdTriggered.current = true;
      setReactionPicker(reelId);
    }, 550);
  }

  function cancelReactionHold() {
    if (holdTimer.current) {
      clearTimeout(holdTimer.current);
      holdTimer.current = null;
    }
  }

  async function chooseReaction(reelId: string, reaction: Reaction) {
    const current = reels.find((reel) => reel.id === reelId);
    if (!current || !userId) return;

    const previous = current.my_reaction;
    setReactionPicker("");

    setReels((items) =>
      items.map((reel) =>
        reel.id === reelId
          ? {
              ...reel,
              my_reaction: reaction,
              reaction_count: previous
                ? reel.reaction_count
                : reel.reaction_count + 1,
            }
          : reel
      )
    );

    if (current.source === "reels") {
      const { error: rxErr } = await supabase.from("reel_reactions").upsert(
        {
          reel_id: reelId,
          user_id: userId,
          reaction,
        },
        { onConflict: "reel_id,user_id" }
      );
      if (rxErr) {
        setError(rxErr.message);
      }
    }
  }

  async function toggleReaction(reelId: string) {
    if (holdTriggered.current) {
      holdTriggered.current = false;
      return;
    }

    const current = reels.find((reel) => reel.id === reelId);
    if (!current || !userId) return;

    if (current.my_reaction) {
      setReels((items) =>
        items.map((reel) =>
          reel.id === reelId
            ? {
                ...reel,
                my_reaction: null,
                reaction_count: Math.max(0, reel.reaction_count - 1),
              }
            : reel
        )
      );

      if (current.source === "reels") {
        await supabase
          .from("reel_reactions")
          .delete()
          .eq("reel_id", reelId)
          .eq("user_id", userId);
      }
    } else {
      await chooseReaction(reelId, "like");
    }
  }

  function handleVideoTapOrDoubleTap(reel: Reel) {
    const now = Date.now();
    const isDoubleTap =
      lastTapRef.current.id === reel.id && now - lastTapRef.current.time < 320;
    lastTapRef.current = { id: reel.id, time: now };

    if (isDoubleTap) {
      setHeartBurstReelId(reel.id);
      setTimeout(() => {
        setHeartBurstReelId((curr) => (curr === reel.id ? null : curr));
      }, 700);
      if (!reel.my_reaction) {
        chooseReaction(reel.id, "love");
      }
      return;
    }

    setPlaying((value) => (reel.id === activeReel ? !value : true));
  }

  async function toggleFollow(reel: Reel) {
    if (!userId || reel.user_id === userId) return;

    const nextFollowing = !reel.following;

    setReels((items) =>
      items.map((item) =>
        item.user_id === reel.user_id
          ? { ...item, following: nextFollowing }
          : item
      )
    );

    try {
      const existing = new Set<string>(
        JSON.parse(localStorage.getItem(`pojax_following_${userId}`) || "[]")
      );
      if (nextFollowing) {
        existing.add(reel.user_id);
      } else {
        existing.delete(reel.user_id);
      }
      localStorage.setItem(
        `pojax_following_${userId}`,
        JSON.stringify(Array.from(existing))
      );
    } catch {
      // Ignore storage errors
    }

    if (nextFollowing) {
      await Promise.all([
        supabase.from("member_follows").upsert(
          { follower_id: userId, followed_id: reel.user_id },
          { onConflict: "follower_id,followed_id" }
        ),
        supabase.from("user_follows").upsert(
          { follower_id: userId, following_id: reel.user_id },
          { onConflict: "follower_id,following_id" }
        ),
      ]);
    } else {
      await Promise.all([
        supabase
          .from("member_follows")
          .delete()
          .eq("follower_id", userId)
          .eq("followed_id", reel.user_id),
        supabase
          .from("user_follows")
          .delete()
          .eq("follower_id", userId)
          .eq("following_id", reel.user_id),
      ]);
    }
  }

  async function toggleSave(reel: Reel) {
    const nextSaved = !reel.saved;
    setReels((items) =>
      items.map((item) =>
        item.id === reel.id ? { ...item, saved: nextSaved } : item
      )
    );

    if (reel.source === "reels") {
      if (nextSaved) {
        await supabase
          .from("reel_saves")
          .upsert({ reel_id: reel.id, user_id: userId });
      } else {
        await supabase
          .from("reel_saves")
          .delete()
          .eq("reel_id", reel.id)
          .eq("user_id", userId);
      }
    }
  }

  async function handleUpdateAudienceAndSpeed(
    reel: Reel,
    nextVisibility: ReelVisibility,
    nextAllowFast: boolean
  ) {
    if (!userId || reel.user_id !== userId) return;

    const encoded = encodeVideoMeta(reel.caption, nextVisibility, nextAllowFast);

    if (reel.source === "reels") {
      const { error: updateErr } = await supabase
        .from("reels")
        .update({ caption: encoded })
        .eq("id", reel.id)
        .eq("user_id", userId);

      if (updateErr) {
        setError(updateErr.message);
        return;
      }
    } else {
      const { error: postErr } = await supabase
        .from("posts")
        .update({ content: encoded })
        .eq("id", reel.id)
        .eq("user_id", userId);

      if (postErr) {
        setError(postErr.message);
        return;
      }
    }

    setReels((prev) =>
      prev.map((item) =>
        item.id === reel.id
          ? {
              ...item,
              visibility: nextVisibility,
              allow_fast_forward: nextAllowFast,
            }
          : item
      )
    );
    if (!nextAllowFast) {
      setSpeedByReel((prev) => ({ ...prev, [reel.id]: 1 }));
    }
    setAudienceReel(null);
    setNotice("Video privacy & playback settings updated.");
  }

  async function handleDeleteReel(reel: Reel) {
    if (!userId || reel.user_id !== userId) return;

    setDeletingReelId(reel.id);
    setError("");

    const table = reel.source === "reels" ? "reels" : "posts";
    const { error: delErr } = await supabase
      .from(table)
      .delete()
      .eq("id", reel.id)
      .eq("user_id", userId);

    if (delErr) {
      setError(delErr.message);
      setDeletingReelId(null);
      return;
    }

    if (reel.video_path) {
      await supabase.storage.from(reel.bucket).remove([reel.video_path]);
    }

    setReels((prev) => prev.filter((item) => item.id !== reel.id));
    setDeletingReelId(null);
    setMenuReel(null);
    setNotice("Video deleted.");
  }

  async function handleSubmitReport(e: React.FormEvent) {
    e.preventDefault();
    if (!reportReel || !userId) return;

    await supabase.from("member_notifications").insert({
      recipient_id: userId,
      actor_id: userId,
      notification_type: "reel_report",
      message: `Report submitted for ${reportReel.display_name}'s video: ${reportReason}`,
      is_read: true,
    });

    setReportReel(null);
    setNotice("Report submitted.");
  }

  const openComments = useCallback(
    async (reelId: string) => {
      setCommentsOpen(true);
      setCommentsLoading(true);
      setReplyTo(null);

      const { data, error: cErr } = await supabase
        .from("reel_comments")
        .select("id,reel_id,user_id,parent_id,content,created_at")
        .eq("reel_id", reelId)
        .order("created_at", { ascending: true });

      if (cErr) {
        setError(cErr.message);
        setCommentsLoading(false);
        return;
      }

      const rows = data ?? [];
      const memberIds = [...new Set(rows.map((c) => c.user_id))];
      const commenterMap = await fetchCreatorProfilesMap(memberIds);

      let likedCommentIds = new Set<string>();
      try {
        const savedLikes: string[] = JSON.parse(
          localStorage.getItem(`pojax_liked_comments_${userId}`) || "[]"
        );
        likedCommentIds = new Set(savedLikes);
      } catch {
        likedCommentIds = new Set();
      }

      setComments(
        rows.map((comment) => {
          const info = commenterMap.get(comment.user_id);
          const resolvedName = pickRealName({
            uid: comment.user_id,
            candidates: [
              info?.name,
              comment.user_id === userId ? myName : undefined,
            ],
            username: info?.username,
          });
          const isLiked = likedCommentIds.has(comment.id);
          return {
            ...comment,
            display_name: resolvedName,
            username: info?.username,
            like_count: isLiked ? 1 : 0,
            liked_by_me: isLiked,
          };
        })
      );

      setCommentsLoading(false);
    },
    [supabase, fetchCreatorProfilesMap, userId, myName]
  );

  function handleToggleCommentReaction(commentId: string) {
    if (!userId) return;
    setComments((prev) =>
      prev.map((c) => {
        if (c.id !== commentId) return c;
        const nextLiked = !c.liked_by_me;
        const nextCount = nextLiked
          ? c.like_count + 1
          : Math.max(0, c.like_count - 1);

        try {
          const saved = new Set<string>(
            JSON.parse(
              localStorage.getItem(`pojax_liked_comments_${userId}`) || "[]"
            )
          );
          if (nextLiked) saved.add(commentId);
          else saved.delete(commentId);
          localStorage.setItem(
            `pojax_liked_comments_${userId}`,
            JSON.stringify(Array.from(saved))
          );
        } catch {
          // Ignore storage errors
        }

        return {
          ...c,
          liked_by_me: nextLiked,
          like_count: nextCount,
        };
      })
    );
  }

  function handleStartReply(comment: ReelComment) {
    setReplyTo({
      id: comment.id,
      userId: comment.user_id,
      displayName: comment.display_name,
    });
    const cleanHandle = `@${comment.display_name} `;
    if (!commentText.includes(cleanHandle)) {
      setCommentText((prev) => `${cleanHandle}${prev}`);
    }
  }

  async function submitComment(reelId: string) {
    const content = commentText.trim();
    if (!content || !userId) return;

    const { error: insErr } = await supabase.from("reel_comments").insert({
      reel_id: reelId,
      user_id: userId,
      parent_id: replyTo?.id ?? null,
      content,
    });

    if (insErr) {
      setError(insErr.message);
      return;
    }

    const targetMentionUserId = replyTo?.userId;
    if (targetMentionUserId && targetMentionUserId !== userId) {
      await supabase.from("member_notifications").insert({
        recipient_id: targetMentionUserId,
        actor_id: userId,
        notification_type: "mention",
        message: `${myName || "Someone"} mentioned you in a reply on a Reel: "${content}"`,
        is_read: false,
      });
    }

    setCommentText("");
    setReplyTo(null);

    setReels((items) =>
      items.map((reel) =>
        reel.id === reelId
          ? { ...reel, comment_count: reel.comment_count + 1 }
          : reel
      )
    );

    await openComments(reelId);
  }

  async function shareReel(reelId: string) {
    const url = `${window.location.origin}/reels?id=${reelId}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: "POJAX SOCIAL Reel", url });
      } else {
        await navigator.clipboard.writeText(url);
        setNotice("Reel link copied.");
      }
    } catch {
      // Share cancelled
    }
  }

  async function uploadReel() {
    if (!userId || !uploadFile) return;

    if (uploadFile.size > MAX_VIDEO_SIZE) {
      setError("Your video must be 50 MB or smaller.");
      return;
    }

    const allowedTypes = ["video/mp4", "video/webm", "video/quicktime"];
    if (!allowedTypes.includes(uploadFile.type)) {
      setError("Please choose an MP4, WebM or MOV video.");
      return;
    }

    setUploading(true);
    setUploadStatusText("Uploading video file...");
    setError("");

    const extension =
      uploadFile.name.split(".").pop()?.toLowerCase() || "mp4";
    const videoPath = `${userId}/${crypto.randomUUID()}.${extension}`;

    const { error: storageError } = await supabase.storage
      .from("reels-media")
      .upload(videoPath, uploadFile, {
        contentType: uploadFile.type,
        upsert: false,
      });

    if (storageError) {
      setError(storageError.message);
      setUploading(false);
      setUploadStatusText("");
      return;
    }

    setUploadStatusText("Finishing Reel & preparing playback...");
    const encodedCaption = encodeVideoMeta(
      caption,
      uploadVisibility,
      allowFastForward
    );

    const { data: insertedReel, error: insertError } = await supabase
      .from("reels")
      .insert({
        user_id: userId,
        caption: encodedCaption,
        video_path: videoPath,
      })
      .select("id")
      .single();

    if (insertError) {
      await supabase.storage.from("reels-media").remove([videoPath]);
      setError(insertError.message);
      setUploading(false);
      setUploadStatusText("");
      return;
    }

    await loadReels(userId, myName, insertedReel?.id);

    setUploading(false);
    setUploadStatusText("");
    setUploadOpen(false);
    setUploadFile(null);
    setCaption("");
    setUploadVisibility("public");
    setAllowFastForward(true);
    setPlaying(true);
    setNotice("Upload complete — playing your Reel now.");
  }

  const mentionTargets = [
    ...reels.map((r) => ({ label: r.display_name, userId: r.user_id })),
    ...reels
      .filter((r) => r.username)
      .map((r) => ({ label: r.username, userId: r.user_id })),
    ...comments.map((c) => ({ label: c.display_name, userId: c.user_id })),
    ...comments
      .filter((c) => c.username)
      .map((c) => ({ label: c.username as string, userId: c.user_id })),
  ];

  if (loading) {
    return (
      <main className="fixed inset-0 flex items-center justify-center bg-black text-white">
        <div className="text-center">
          <div className="text-xl font-bold tracking-widest">POJAX REELS</div>
          <p className="mt-3 text-sm text-gray-300">Loading videos...</p>
        </div>
      </main>
    );
  }

  return (
    <main className="fixed inset-0 z-40 bg-black text-white">
      <header className="absolute left-0 right-0 top-0 z-30 flex flex-col gap-2 px-4 py-4">
        <div className="flex items-center justify-between">
          <Link
            href="/dashboard"
            onPointerDown={stopAllVideosOnExit}
            onClick={stopAllVideosOnExit}
            className="flex items-center gap-2 rounded-full bg-black/50 px-3.5 py-1.5 text-sm font-bold backdrop-blur hover:bg-black/75"
          >
            <span>&lt;</span>
            <span>
              POJAX <span className="text-cyan-400">REELS</span>
            </span>
          </Link>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSearchOpen((s) => !s)}
              aria-label="Search videos"
              className="rounded-full bg-black/50 px-3 py-1.5 text-xs font-bold backdrop-blur hover:bg-black/75"
            >
              🔍
            </button>

            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              className="rounded-full bg-black/50 px-3 py-1.5 text-xs font-bold backdrop-blur hover:bg-black/75"
            >
              {muted ? "🔇 Muted" : "🔊 Sound On"}
            </button>

            <button
              type="button"
              onClick={() => setUploadOpen(true)}
              className="rounded-full bg-white/15 px-4 py-1.5 text-sm font-semibold backdrop-blur hover:bg-white/25"
            >
              ＋ Create
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {(["all", "following", "saved"] as FeedFilter[]).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFeedFilter(tab)}
              className={`rounded-full px-3 py-1 text-xs font-bold capitalize backdrop-blur transition ${
                feedFilter === tab
                  ? "bg-cyan-400 text-black"
                  : "bg-black/50 text-white/80 hover:bg-black/75"
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        {searchOpen && (
          <div className="flex items-center gap-2 rounded-full bg-black/75 px-3.5 py-1.5 backdrop-blur">
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search creator name or caption..."
              className="min-w-0 flex-1 bg-transparent text-xs text-white placeholder-white/60 outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="text-xs font-bold text-cyan-300"
              >
                Clear
              </button>
            )}
          </div>
        )}
      </header>

      {error && (
        <div className="absolute left-3 right-3 top-28 z-50 flex items-center justify-between rounded-xl bg-red-700 p-3 text-sm">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError("")}
            className="ml-3 font-bold"
          >
            ✕
          </button>
        </div>
      )}

      {notice && (
        <div className="absolute left-3 right-3 top-28 z-50 flex items-center justify-between rounded-xl border border-cyan-500/40 bg-cyan-950/95 p-3 text-xs text-cyan-200">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice("")}
            className="ml-3 font-bold"
          >
            ✕
          </button>
        </div>
      )}

      {visibleReels.length === 0 ? (
        <div className="flex h-full flex-col items-center justify-center px-6 text-center">
          <div className="text-5xl">🎬</div>
          <h2 className="mt-4 text-xl font-bold">
            {feedFilter !== "all" || searchQuery
              ? "No matching videos"
              : "Your Reels feed is ready"}
          </h2>
          <p className="mt-2 max-w-sm text-sm text-gray-300">
            {feedFilter !== "all" || searchQuery
              ? "Try switching filters or clearing your search."
              : "There are no videos to show yet. Upload your first Reel or share a video on Home."}
          </p>
          {feedFilter !== "all" || searchQuery ? (
            <button
              type="button"
              onClick={() => {
                setFeedFilter("all");
                setSearchQuery("");
              }}
              className="mt-6 rounded-full bg-cyan-400 px-6 py-2.5 text-sm font-bold text-black"
            >
              Show All Videos
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setUploadOpen(true)}
              className="mt-6 rounded-full bg-blue-600 px-6 py-3 font-semibold"
            >
              Upload a Reel
            </button>
          )}
        </div>
      ) : (
        <div
          ref={feedContainerRef}
          className="h-full snap-y snap-mandatory overflow-y-scroll overscroll-contain"
        >
          {visibleReels.map((reel, idx) => {
            const selectedReaction = REACTIONS.find(
              (item) => item.id === reel.my_reaction
            );
            const isOwner = reel.user_id === userId;
            const currentSpeed = reel.allow_fast_forward
              ? speedByReel[reel.id] ?? 1
              : 1;
            const hasNext = idx < visibleReels.length - 1;

            return (
              <section
                key={`${reel.source}-${reel.id}`}
                data-reel-id={reel.id}
                className="relative h-screen min-h-[100svh] w-full snap-start snap-always overflow-hidden bg-black"
              >
                <video
                  ref={(element) => {
                    videoRefs.current[reel.id] = element;
                  }}
                  src={reel.video_url}
                  className="absolute inset-0 z-0 block h-full w-full cursor-pointer bg-black object-contain"
                  loop
                  playsInline
                  muted={muted}
                  preload="auto"
                  disablePictureInPicture
                  onClick={() => handleVideoTapOrDoubleTap(reel)}
                  onCanPlay={() => {
                    if (
                      !isLeavingRef.current &&
                      reel.id === activeReel &&
                      playing &&
                      !document.hidden
                    ) {
                      videoRefs.current[reel.id]?.play().catch(() => {});
                    }
                  }}
                  onPlay={() => {
                    if (isLeavingRef.current) {
                      stopAllVideosOnExit();
                      return;
                    }
                    if (reel.id === activeReel) setPlaying(true);
                  }}
                />

                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/35" />

                {heartBurstReelId === reel.id && (
                  <div className="pointer-events-none absolute left-1/2 top-1/2 z-30 -translate-x-1/2 -translate-y-1/2 animate-bounce text-7xl">
                    ❤️
                  </div>
                )}

                {activeReel === reel.id && !playing && (
                  <button
                    type="button"
                    onClick={() => setPlaying(true)}
                    className="absolute left-1/2 top-1/2 z-20 -translate-x-1/2 -translate-y-1/2 rounded-full bg-black/50 p-4 text-5xl backdrop-blur"
                  >
                    ▶
                  </button>
                )}

                <div className="pointer-events-auto absolute bottom-8 left-4 right-20 z-30">
                  <div className="flex items-center gap-2.5">
                    <Link
                      href={`/member/${reel.user_id}`}
                      onPointerDown={stopAllVideosOnExit}
                      onClick={stopAllVideosOnExit}
                      aria-label={`Open ${reel.display_name}'s profile`}
                      className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-cyan-400 bg-white/10 transition hover:scale-105"
                    >
                      {reel.avatar_url ? (
                        <img
                          src={reel.avatar_url}
                          alt={reel.display_name}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <span className="text-sm font-bold">
                          {reel.display_name.charAt(0).toUpperCase()}
                        </span>
                      )}
                    </Link>

                    <div className="min-w-0">
                      <Link
                        href={`/member/${reel.user_id}`}
                        onPointerDown={stopAllVideosOnExit}
                        onClick={stopAllVideosOnExit}
                        className="block truncate text-sm font-bold text-white transition hover:text-cyan-300 hover:underline"
                      >
                        {reel.display_name}
                      </Link>
                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-white/75">
                        {reel.username && (
                          <Link
                            href={`/member/${reel.user_id}`}
                            onPointerDown={stopAllVideosOnExit}
                            onClick={stopAllVideosOnExit}
                            className="truncate font-semibold text-sky-400 hover:underline"
                          >
                            @{reel.username}
                          </Link>
                        )}
                        <span>· {formatPostAge(reel.created_at)}</span>
                        {reel.source === "posts" && <span>· Home Video</span>}
                      </div>
                    </div>

                    {!isOwner && (
                      <button
                        type="button"
                        onClick={() => toggleFollow(reel)}
                        className={`ml-1 shrink-0 rounded-full border px-3 py-1 text-xs font-bold backdrop-blur ${
                          reel.following
                            ? "border-cyan-400 bg-cyan-500/25 text-cyan-200"
                            : "border-white/85 bg-white/10 text-white hover:bg-white/25"
                        }`}
                      >
                        {reel.following ? "Following" : "Follow"}
                      </button>
                    )}
                  </div>

                  {reel.caption && (
                    <p className="mt-2.5 whitespace-pre-wrap text-sm leading-snug">
                      {renderTextWithMentions(
                        reel.caption,
                        mentionTargets,
                        stopAllVideosOnExit
                      )}
                    </p>
                  )}

                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {reel.allow_fast_forward ? (
                      <button
                        type="button"
                        onClick={() => {
                          const next =
                            currentSpeed === 1
                              ? 1.5
                              : currentSpeed === 1.5
                              ? 2
                              : 1;
                          setSpeedByReel((prev) => ({
                            ...prev,
                            [reel.id]: next,
                          }));
                        }}
                        className="rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-bold backdrop-blur hover:bg-white/25"
                      >
                        ⏩ {currentSpeed}x
                      </button>
                    ) : (
                      <span className="rounded-full bg-black/50 px-2.5 py-0.5 text-[11px] text-white/60">
                        1x speed locked by creator
                      </span>
                    )}

                    {hasNext && (
                      <button
                        type="button"
                        onClick={jumpToNextReel}
                        className="rounded-full bg-cyan-400/20 px-2.5 py-0.5 text-[11px] font-bold text-cyan-200 backdrop-blur hover:bg-cyan-400/35"
                      >
                        Next Video ↓
                      </button>
                    )}
                  </div>
                </div>

                <div className="absolute bottom-8 right-3 z-30 flex flex-col items-center gap-5">
                  <div className="relative flex flex-col items-center">
                    {reactionPicker === reel.id && (
                      <div className="absolute bottom-14 right-0 flex gap-2 rounded-full bg-black/85 p-2 shadow-xl backdrop-blur">
                        {REACTIONS.map((reaction) => (
                          <button
                            key={reaction.id}
                            type="button"
                            title={reaction.label}
                            onClick={() => chooseReaction(reel.id, reaction.id)}
                            className="text-2xl transition-transform hover:scale-125"
                          >
                            {reaction.emoji}
                          </button>
                        ))}
                      </div>
                    )}

                    <button
                      type="button"
                      onPointerDown={() => startReactionHold(reel.id)}
                      onPointerUp={cancelReactionHold}
                      onPointerLeave={cancelReactionHold}
                      onPointerCancel={cancelReactionHold}
                      onContextMenu={(event) => {
                        event.preventDefault();
                        setReactionPicker((prev) =>
                          prev === reel.id ? "" : reel.id
                        );
                      }}
                      onClick={() => toggleReaction(reel.id)}
                      className="flex flex-col items-center"
                    >
                      <span
                        className={`text-3xl ${
                          selectedReaction ? "" : "grayscale contrast-200"
                        }`}
                      >
                        {selectedReaction?.emoji || "👍"}
                      </span>
                      <span className="mt-1 text-xs font-semibold">
                        {selectedReaction
                          ? `${selectedReaction.label} · ${reel.reaction_count}`
                          : reel.reaction_count}
                      </span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setActiveReel(reel.id);
                      openComments(reel.id);
                    }}
                    className="flex flex-col items-center"
                  >
                    <span className="text-3xl">💬</span>
                    <span className="mt-1 text-xs font-semibold">
                      {reel.comment_count}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => shareReel(reel.id)}
                    className="flex flex-col items-center"
                  >
                    <span className="text-3xl">↗</span>
                    <span className="mt-1 text-xs font-semibold">Share</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => toggleSave(reel)}
                    className="flex flex-col items-center"
                  >
                    <span className="text-3xl">
                      {reel.saved ? "🔖" : "♧"}
                    </span>
                    <span className="mt-1 text-xs font-semibold">
                      {reel.saved ? "Saved" : "Save"}
                    </span>
                  </button>

                  <button
                    type="button"
                    aria-label="More Reel options"
                    onClick={() => setMenuReel(reel)}
                    className="flex h-10 w-10 items-center justify-center rounded-full bg-black/50 text-lg font-black backdrop-blur hover:bg-black/75"
                  >
                    •••
                  </button>
                </div>
              </section>
            );
          })}
        </div>
      )}

      {menuReel && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 sm:items-center sm:p-4">
          <div className="w-full max-w-sm rounded-t-3xl bg-[#111827] p-4 text-white shadow-2xl sm:rounded-2xl">
            <div className="mb-3 flex items-center justify-between border-b border-slate-800 pb-2.5">
              <span className="text-sm font-bold">Video Options</span>
              <button
                type="button"
                onClick={() => setMenuReel(null)}
                className="text-lg text-slate-400 hover:text-white"
              >
                ✕
              </button>
            </div>

            <div className="space-y-1.5 text-sm">
              {menuReel.user_id === userId && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const target = menuReel;
                      setMenuReel(null);
                      setAudienceReel(target);
                    }}
                    className="flex w-full items-center justify-between rounded-xl px-3 py-3 text-left font-semibold hover:bg-slate-800"
                  >
                    <span>Who can watch &amp; speed settings</span>
                    <span className="text-xs text-cyan-400">
                      {menuReel.visibility}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={deletingReelId === menuReel.id}
                    onClick={() => handleDeleteReel(menuReel)}
                    className="flex w-full items-center justify-between rounded-xl px-3 py-3 text-left font-bold text-rose-400 hover:bg-rose-950/40"
                  >
                    <span>
                      {deletingReelId === menuReel.id
                        ? "Deleting video..."
                        : "Delete video"}
                    </span>
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={() => {
                  const target = menuReel;
                  setMenuReel(null);
                  shareReel(target.id);
                }}
                className="flex w-full items-center rounded-xl px-3 py-3 text-left font-semibold hover:bg-slate-800"
              >
                Copy or share link
              </button>

              <Link
                href={`/member/${menuReel.user_id}`}
                onPointerDown={stopAllVideosOnExit}
                onClick={() => {
                  setMenuReel(null);
                  stopAllVideosOnExit();
                }}
                className="flex w-full items-center rounded-xl px-3 py-3 text-left font-semibold hover:bg-slate-800"
              >
                View {menuReel.display_name}&apos;s profile
              </Link>

              <button
                type="button"
                onClick={() => {
                  const target = menuReel;
                  setMenuReel(null);
                  setReportReel(target);
                }}
                className="flex w-full items-center rounded-xl px-3 py-3 text-left font-semibold text-amber-300 hover:bg-slate-800"
              >
                Report video
              </button>
            </div>
          </div>
        </div>
      )}

      {audienceReel && (
        <AudienceAndSpeedModal
          reel={audienceReel}
          onClose={() => setAudienceReel(null)}
          onSave={(vis, allowFast) =>
            handleUpdateAudienceAndSpeed(audienceReel, vis, allowFast)
          }
        />
      )}

      {reportReel && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <form
            onSubmit={handleSubmitReport}
            className="w-full max-w-sm rounded-2xl bg-[#111827] p-5 text-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h2 className="text-base font-bold">Report Video</h2>
              <button
                type="button"
                onClick={() => setReportReel(null)}
                className="text-lg text-slate-400"
              >
                ✕
              </button>
            </div>

            <p className="mt-3 text-xs text-slate-300">
              Why are you reporting {reportReel.display_name}&apos;s video?
            </p>

            <div className="mt-3 space-y-2">
              {REPORT_REASONS.map((reason) => (
                <label
                  key={reason}
                  className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-800 bg-slate-900/70 p-2.5 text-xs"
                >
                  <input
                    type="radio"
                    name="reportReason"
                    checked={reportReason === reason}
                    onChange={() => setReportReason(reason)}
                  />
                  <span>{reason}</span>
                </label>
              ))}
            </div>

            <button
              type="submit"
              className="mt-4 w-full rounded-full bg-rose-600 py-2.5 text-sm font-bold text-white hover:bg-rose-500"
            >
              Submit Report
            </button>
          </form>
        </div>
      )}

      {commentsOpen && (
        <div className="absolute inset-0 z-50 flex items-end bg-black/60">
          <div className="flex max-h-[75%] w-full flex-col rounded-t-3xl bg-white text-black">
            <div className="flex items-center justify-between border-b p-4">
              <h2 className="font-bold">Comments</h2>
              <button
                type="button"
                onClick={() => setCommentsOpen(false)}
                className="text-xl"
              >
                ✕
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-4">
              {commentsLoading ? (
                <p className="text-sm text-gray-500">Loading comments...</p>
              ) : comments.length === 0 ? (
                <p className="text-sm text-gray-500">Be the first to comment.</p>
              ) : (
                comments.map((comment) => (
                  <div
                    key={comment.id}
                    className={`rounded-xl bg-gray-100 p-3 ${
                      comment.parent_id ? "ml-7" : ""
                    }`}
                  >
                    <Link
                      href={`/member/${comment.user_id}`}
                      onPointerDown={stopAllVideosOnExit}
                      onClick={stopAllVideosOnExit}
                      className="text-sm font-bold text-gray-900 hover:underline"
                    >
                      {comment.display_name}
                    </Link>
                    <p className="mt-1 whitespace-pre-wrap text-sm text-gray-800">
                      {renderTextWithMentions(
                        comment.content,
                        mentionTargets,
                        stopAllVideosOnExit
                      )}
                    </p>
                    <div className="mt-2 flex items-center gap-4 text-xs font-semibold">
                      <button
                        type="button"
                        onClick={() => handleToggleCommentReaction(comment.id)}
                        className={`flex items-center gap-1 transition ${
                          comment.liked_by_me
                            ? "font-black text-blue-600"
                            : "text-gray-700 hover:text-blue-600"
                        }`}
                      >
                        <span
                          className={
                            comment.liked_by_me ? "" : "grayscale contrast-200"
                          }
                        >
                          👍
                        </span>
                        <span>
                          {comment.liked_by_me ? "Reacted" : "React"}
                          {comment.like_count > 0 ? ` (${comment.like_count})` : ""}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStartReply(comment)}
                        className="text-blue-700 hover:underline"
                      >
                        Reply (@mention)
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            {replyTo && (
              <div className="flex items-center justify-between bg-blue-50 px-4 py-1.5 text-xs text-blue-700">
                <span>Replying &amp; mentioning @{replyTo.displayName}</span>
                <button
                  type="button"
                  onClick={() => setReplyTo(null)}
                  className="font-bold"
                >
                  Cancel
                </button>
              </div>
            )}

            <div className="flex gap-2 border-t p-3">
              <input
                value={commentText}
                onChange={(event) => setCommentText(event.target.value)}
                placeholder="Write a comment or @mention..."
                maxLength={2000}
                className="min-w-0 flex-1 rounded-full bg-gray-100 px-4 py-3 text-sm outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  const reel = reels.find((item) => item.id === activeReel);
                  if (reel) submitComment(reel.id);
                }}
                className="rounded-full bg-blue-600 px-4 font-semibold text-white"
              >
                Send
              </button>
            </div>
          </div>
        </div>
      )}

      {uploadOpen && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-5 text-black">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">Create a Reel</h2>
              <button
                type="button"
                disabled={uploading}
                onClick={() => setUploadOpen(false)}
                className="text-xl disabled:opacity-40"
              >
                ✕
              </button>
            </div>

            <p className="mt-1 text-xs text-gray-500">
              MP4, WebM or MOV · Maximum 50 MB
            </p>

            <label className="mt-4 flex w-full cursor-pointer flex-col items-center justify-center rounded-2xl border border-cyan-400/50 bg-[#081a30] px-5 py-5 text-center transition hover:border-cyan-300 hover:bg-[#102b48]">
              <span className="text-3xl text-cyan-400">＋</span>
              <span className="mt-2 text-sm font-bold text-white">
                Choose video
              </span>
              <span className="mt-1 text-xs text-gray-400">
                Select an MP4, WebM or MOV video
              </span>
              <input
                type="file"
                disabled={uploading}
                accept="video/mp4,video/webm,video/quicktime"
                onChange={(event) =>
                  setUploadFile(event.target.files?.[0] ?? null)
                }
                className="hidden"
              />
            </label>

            {uploadFile && (
              <div className="mt-3 flex items-center justify-between gap-3 rounded-lg border border-gray-200 bg-gray-50 p-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-gray-800">
                    {uploadFile.name}
                  </p>
                  <p className="text-xs text-gray-500">
                    {(uploadFile.size / (1024 * 1024)).toFixed(2)} MB
                  </p>
                </div>
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => setUploadFile(null)}
                  className="shrink-0 rounded-md px-3 py-2 text-xs font-bold text-red-600 hover:bg-red-100 disabled:opacity-40"
                >
                  Remove
                </button>
              </div>
            )}

            <div className="mt-3">
              <label className="block text-xs font-bold text-gray-700">
                Who can watch this video
              </label>
              <select
                disabled={uploading}
                value={uploadVisibility}
                onChange={(e) =>
                  setUploadVisibility(e.target.value as ReelVisibility)
                }
                className="mt-1 w-full rounded-xl border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900"
              >
                {VISIBILITY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label} ({opt.hint})
                  </option>
                ))}
              </select>
            </div>

            <label className="mt-3 flex cursor-pointer items-center justify-between rounded-xl border border-gray-200 bg-gray-50 p-3 text-xs font-semibold text-gray-800">
              <span>Allow viewers to fast-forward (1.5x / 2x speed)</span>
              <input
                type="checkbox"
                disabled={uploading}
                checked={allowFastForward}
                onChange={(e) => setAllowFastForward(e.target.checked)}
              />
            </label>

            <textarea
              disabled={uploading}
              value={caption}
              onChange={(event) => setCaption(event.target.value)}
              maxLength={2200}
              placeholder="Write a caption..."
              className="mt-3 w-full rounded-xl border p-3 text-sm"
              rows={3}
            />

            {uploading && uploadStatusText && (
              <p className="mt-3 text-center text-xs font-semibold text-blue-700">
                {uploadStatusText}
              </p>
            )}

            <button
              type="button"
              onClick={uploadReel}
              disabled={!uploadFile || uploading}
              className="mt-4 w-full rounded-full bg-blue-600 py-3 font-bold text-white disabled:opacity-50"
            >
              {uploading ? "Waiting for upload to finish..." : "Publish Reel"}
            </button>
          </div>
        </div>
      )}
    </main>
  );
}

function AudienceAndSpeedModal({
  reel,
  onClose,
  onSave,
}: {
  reel: Reel;
  onClose: () => void;
  onSave: (visibility: ReelVisibility, allowFast: boolean) => void;
}) {
  const [vis, setVis] = useState<ReelVisibility>(reel.visibility);
  const [fast, setFast] = useState<boolean>(reel.allow_fast_forward);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-sm rounded-2xl bg-[#111827] p-5 text-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <h2 className="text-base font-bold">Audience &amp; Playback</h2>
          <button
            type="button"
            onClick={onClose}
            className="text-lg text-slate-400"
          >
            ✕
          </button>
        </div>

        <div className="mt-3 space-y-2">
          {VISIBILITY_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => setVis(opt.value)}
              className={`flex w-full items-center justify-between rounded-xl border p-2.5 text-left ${
                vis === opt.value
                  ? "border-cyan-400 bg-cyan-500/15"
                  : "border-slate-800 bg-slate-900/70"
              }`}
            >
              <div>
                <p className="text-xs font-bold">{opt.label}</p>
                <p className="text-[11px] text-slate-400">{opt.hint}</p>
              </div>
              {vis === opt.value && (
                <span className="text-xs font-bold text-cyan-300">
                  Selected
                </span>
              )}
            </button>
          ))}
        </div>

        <label className="mt-3 flex cursor-pointer items-center justify-between rounded-xl border border-slate-800 bg-slate-900/70 p-3 text-xs font-semibold">
          <span>Allow viewers to fast-forward (1.5x / 2x)</span>
          <input
            type="checkbox"
            checked={fast}
            onChange={(e) => setFast(e.target.checked)}
          />
        </label>

        <button
          type="button"
          onClick={() => onSave(vis, fast)}
          className="mt-4 w-full rounded-full bg-cyan-500 py-2.5 text-xs font-black text-[#050914]"
        >
          Save Settings
        </button>
      </div>
    </div>
  );
}