"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase";
import { notifyCommentReplyAndMention } from "@/components/notifications/NotificationsCenter";
import {
  REACTION_CHOICES,
  syncGroupedLikeNotification,
  type ReactionKind,
} from "@/lib/dashboard/engagement-utils";

type FeedTimelineProps = {
  currentUserId: string;
  currentUserName: string;
  refreshTrigger?: number;
  mixOrder?: boolean;
  searchQuery?: string;
  mediaFilter?: "all" | "posts" | "reels";
};

type RawPostRow = Record<string, unknown>;

type PostCardTheme = "classic" | "pojax-cyan" | "sunset-gold" | "emerald-night";

type NormalizedPost = {
  id: string;
  authorId: string;
  authorName: string;
  authorAvatarUrl: string | null;
  authorIsPrivate: boolean;
  hasPojaRedBadge: boolean;
  content: string;
  cardTheme: PostCardTheme;
  mediaUrl: string | null;
  mediaType: "text" | "image" | "video" | "reel";
  createdAtMs: number;
  createdAtLabel: string;
  likeCount: number;
  commentCount: number;
  shareCount: number;
  isBoosted: boolean;
  likedByMe: boolean;
  myReaction: ReactionKind | null;
};

type CommentItem = {
  id: string;
  postId: string;
  authorId: string;
  authorName: string;
  body: string;
  parentCommentId: string | null;
  createdAt: string;
  likeCount: number;
  likedByMe: boolean;
};

const SHORT_POST_MAX_CHARS = 120;

function isShortTextPost(text: string): boolean {
  const trimmed = text.trim();
  return (
    trimmed.length > 0 &&
    trimmed.length <= SHORT_POST_MAX_CHARS &&
    !trimmed.includes("\n\n")
  );
}

function isPlaceholderName(val: string | null | undefined): boolean {
  if (!val) return true;
  const clean = val.trim().toLowerCase();
  return (
    !clean ||
    clean === "pojax user" ||
    clean === "pojax member" ||
    clean === "member" ||
    clean === "user"
  );
}

function resolveDisplayName(params: {
  userId: string;
  candidates: (string | null | undefined)[];
  cache?: Record<string, string>;
  username?: string | null;
  email?: string | null;
}): string {
  const { userId, candidates, cache, username, email } = params;

  for (const candidate of candidates) {
    if (!isPlaceholderName(candidate)) {
      return candidate!.trim();
    }
  }

  if (cache?.[userId] && !isPlaceholderName(cache[userId])) {
    return cache[userId].trim();
  }

  if (username && username.trim()) {
    const cleanHandle = username.trim().replace(/^@+/, "");
    if (!isPlaceholderName(cleanHandle)) {
      return cleanHandle;
    }
  }

  if (email && email.includes("@")) {
    return email.split("@")[0];
  }

  return `Account ${userId.slice(0, 6)}`;
}

function parsePostStyleAndText(raw: unknown): {
  text: string;
  cardTheme: PostCardTheme;
} {
  const full = typeof raw === "string" ? raw : "";
  const match = full.match(/^\[\[([^\]]*)\]\]\s*([\s\S]*)$/);
  if (!match) {
    return {
      text: full.replace(/\[\[[^\]]*\]\]/g, "").trim(),
      cardTheme: "classic",
    };
  }

  const tag = match[1].toLowerCase();
  let cardTheme: PostCardTheme = "classic";
  if (tag.includes("pojax-cyan")) cardTheme = "pojax-cyan";
  else if (tag.includes("sunset-gold")) cardTheme = "sunset-gold";
  else if (tag.includes("emerald-night")) cardTheme = "emerald-night";

  const cleanText = match[2].replace(/\[\[[^\]]*\]\]/g, "").trim();
  return { text: cleanText, cardTheme };
}

function getShortPostSurfaceClass(theme: PostCardTheme): string {
  switch (theme) {
    case "pojax-cyan":
      return "rounded-xl border border-cyan-500/45 bg-sky-950 px-4 py-7 text-center text-cyan-200";
    case "sunset-gold":
      return "rounded-xl border border-amber-500/45 bg-stone-900 px-4 py-7 text-center text-amber-200";
    case "emerald-night":
      return "rounded-xl border border-emerald-500/45 bg-slate-900 px-4 py-7 text-center text-emerald-200";
    default:
      return "rounded-xl border border-slate-700/80 bg-[#071022] px-4 py-7 text-center text-slate-100";
  }
}

function parseMs(val: unknown): number {
  if (typeof val === "number" && Number.isFinite(val) && val > 0) return val;
  if (typeof val === "string" && val.trim()) {
    const t = new Date(val).getTime();
    if (Number.isFinite(t) && t > 0) return t;
  }
  return Date.now();
}

function formatAgeLabel(ms: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return "Just now";
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d`;
  return new Date(ms).toLocaleDateString();
}

function getUserRotationSeed(userId: string, refreshTrigger = 0): number {
  let sessionSalt = 1;
  if (typeof window !== "undefined") {
    try {
      const storageKey = `pojax-feed-session-seed-${userId}`;
      const existing = window.sessionStorage.getItem(storageKey);
      if (existing) {
        sessionSalt = Number(existing) || 1;
      } else {
        sessionSalt = Math.floor(Math.random() * 900_000) + 100_000;
        window.sessionStorage.setItem(storageKey, String(sessionSalt));
      }
    } catch {
      sessionSalt = (Date.now() % 899_999) + 100_000;
    }
  }

  let hash = 2166136261 ^ sessionSalt ^ (refreshTrigger * 2654435761);
  const composite = `${userId}:${sessionSalt}:${refreshTrigger}`;
  for (let i = 0; i < composite.length; i += 1) {
    hash ^= composite.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) || 1;
}

function seededUnitRandom(seed: number, key: string): number {
  let h = seed;
  for (let i = 0; i < key.length; i += 1) {
    h ^= key.charCodeAt(i) + 0x9e3779b9 + (h << 6) + (h >> 2);
    h = Math.imul(h, 2246822519);
  }
  return ((h >>> 0) % 1_000_000) / 1_000_000;
}

function extractMentionHandles(text: string): string[] {
  const matches = text.match(/@([a-zA-Z0-9_.-]{2,30})/g);
  if (!matches) return [];
  return Array.from(
    new Set(matches.map((m) => m.slice(1).toLowerCase()))
  );
}

function readLocalLikeStore(userId: string): Record<string, ReactionKind> {
  if (!userId || typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(`pojax_post_likes_${userId}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const clean: Record<string, ReactionKind> = {};
    for (const [pid, val] of Object.entries(parsed)) {
      const rx = String(val || "like").toLowerCase();
      if (REACTION_CHOICES.some((r) => r.id === rx)) {
        clean[pid] = rx as ReactionKind;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

function writeLocalLikeStore(
  userId: string,
  map: Record<string, ReactionKind>
): void {
  if (!userId || typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      `pojax_post_likes_${userId}`,
      JSON.stringify(map)
    );
  } catch {
    // Ignore storage write errors
  }
}

export default function FeedTimeline({
  currentUserId,
  currentUserName,
  refreshTrigger = 0,
  mixOrder = true,
  searchQuery = "",
  mediaFilter = "all",
}: FeedTimelineProps) {
  const supabase = useMemo(() => createClient(), []);
  const observerRef = useRef<IntersectionObserver | null>(null);
  const seenLoggedRef = useRef<Set<string>>(new Set());

  const [posts, setPosts] = useState<NormalizedPost[]>([]);
  const [hiddenPostIds, setHiddenPostIds] = useState<Set<string>>(new Set());
  const [followingIds, setFollowingIds] = useState<Set<string>>(new Set());
  const [friendIds, setFriendIds] = useState<Set<string>>(new Set());
  const [engagedAuthorCounts, setEngagedAuthorCounts] = useState<
    Record<string, number>
  >({});
  const [seenPostIds, setSeenPostIds] = useState<Set<string>>(new Set());
  const [brokenAvatarPostIds, setBrokenAvatarPostIds] = useState<Set<string>>(
    new Set()
  );
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<string | null>(null);

  // 3-dots post menu & inline post editor
  const [openMenuPostId, setOpenMenuPostId] = useState<string | null>(null);
  const [editingPostId, setEditingPostId] = useState<string | null>(null);
  const [editDraftText, setEditDraftText] = useState("");

  // Hold/press reaction selector state
  const [pickerPostId, setPickerPostId] = useState<string | null>(null);
  const pressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pressOpenedPickerRef = useRef(false);

  // Comments drawer / inline state
  const [openCommentsPostId, setOpenCommentsPostId] = useState<string | null>(
    null
  );
  const [commentsByPost, setCommentsByPost] = useState<
    Record<string, CommentItem[]>
  >({});
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>(
    {}
  );
  const [replyTarget, setReplyTarget] = useState<
    Record<string, { id: string; authorId: string; authorName: string } | null>
  >({});
  const [submittingCommentId, setSubmittingCommentId] = useState<string | null>(
    null
  );

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3500);
  }, []);

  useEffect(() => {
    if (!pickerPostId) return;
    function handleOutsideClick(e: MouseEvent) {
      const target = e.target as HTMLElement | null;
      if (!target?.closest("[data-reaction-ui='true']")) {
        setPickerPostId(null);
      }
    }
    document.addEventListener("click", handleOutsideClick);
    return () => document.removeEventListener("click", handleOutsideClick);
  }, [pickerPostId]);

  const recordSeenPost = useCallback(
    async (postId: string) => {
      if (!postId || !currentUserId || seenLoggedRef.current.has(postId)) {
        return;
      }
      seenLoggedRef.current.add(postId);
      setSeenPostIds((prev) => {
        if (prev.has(postId)) return prev;
        const next = new Set(prev);
        next.add(postId);
        return next;
      });

      try {
        await supabase.from("post_views").upsert(
          {
            user_id: currentUserId,
            post_id: postId,
            seen_at: new Date().toISOString(),
          },
          { onConflict: "user_id,post_id" }
        );
      } catch {
        // Ignore if post_views table is not created yet
      }
    },
    [currentUserId, supabase]
  );

  const attachPostElement = useCallback(
    (node: HTMLElement | null) => {
      if (!node || !observerRef.current) return;
      observerRef.current.observe(node);
    },
    []
  );

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    observerRef.current = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const pid = entry.target.getAttribute("data-post-id");
            if (pid) {
              void recordSeenPost(pid);
            }
          }
        }
      },
      { threshold: 0.45 }
    );

    return () => {
      observerRef.current?.disconnect();
      observerRef.current = null;
    };
  }, [recordSeenPost]);

  const loadFeed = useCallback(async () => {
    if (!currentUserId) return;
    setLoading(true);

    try {
      const [
        postsRes,
        memberFollowsOutRes,
        memberFollowsInRes,
        userFollowsOutRes,
        userFollowsInRes,
        likesRes,
        viewsRes,
        publicProfilesRes,
        privateProfilesRes,
        photosRes,
      ] = await Promise.all([
        supabase
          .from("posts")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(120),
        supabase
          .from("member_follows")
          .select("followed_id,status")
          .eq("follower_id", currentUserId),
        supabase
          .from("member_follows")
          .select("follower_id,status")
          .eq("followed_id", currentUserId),
        supabase
          .from("user_follows")
          .select("following_id")
          .eq("follower_id", currentUserId),
        supabase
          .from("user_follows")
          .select("follower_id")
          .eq("following_id", currentUserId),
        supabase.from("post_likes").select("*").limit(500),
        supabase
          .from("post_views")
          .select("post_id")
          .eq("user_id", currentUserId)
          .limit(300),
        supabase.from("member_public_profiles").select("*").limit(200),
        supabase.from("profiles").select("*").limit(200),
        supabase
          .from("profile_photos")
          .select("user_id,image_url,avatar_crop_url,is_current_avatar,created_at")
          .order("created_at", { ascending: false })
          .limit(300),
      ]);

      const outboundFollowing = new Set<string>();
      const inboundFollowers = new Set<string>();

      for (const row of (memberFollowsOutRes.data ?? []) as Record<
        string,
        unknown
      >[]) {
        const status = String(row.status || "accepted");
        const targetId = String(row.followed_id || "").trim();
        if (targetId && status !== "declined" && status !== "blocked") {
          outboundFollowing.add(targetId);
        }
      }
      for (const row of (userFollowsOutRes.data ?? []) as Record<
        string,
        unknown
      >[]) {
        const targetId = String(row.following_id || "").trim();
        if (targetId) outboundFollowing.add(targetId);
      }

      for (const row of (memberFollowsInRes.data ?? []) as Record<
        string,
        unknown
      >[]) {
        const status = String(row.status || "accepted");
        const followerId = String(row.follower_id || "").trim();
        if (followerId && status !== "declined" && status !== "blocked") {
          inboundFollowers.add(followerId);
        }
      }
      for (const row of (userFollowsInRes.data ?? []) as Record<
        string,
        unknown
      >[]) {
        const followerId = String(row.follower_id || "").trim();
        if (followerId) inboundFollowers.add(followerId);
      }

      const mutualFriends = new Set<string>();
      for (const uid of outboundFollowing) {
        if (inboundFollowers.has(uid)) {
          mutualFriends.add(uid);
        }
      }

      const localLikes = readLocalLikeStore(currentUserId);
      const myReactionMap: Record<string, ReactionKind> = { ...localLikes };
      const postLikeTotals: Record<string, number> = {};

      if (!likesRes.error && Array.isArray(likesRes.data)) {
        for (const row of likesRes.data as Record<string, unknown>[]) {
          const pid = String(row.post_id || "");
          const uid = String(row.user_id || "");
          if (!pid) continue;
          postLikeTotals[pid] = (postLikeTotals[pid] || 0) + 1;
          if (uid === currentUserId) {
            const rawRx = String(row.reaction || "like").toLowerCase();
            const validRx = REACTION_CHOICES.some((r) => r.id === rawRx)
              ? (rawRx as ReactionKind)
              : "like";
            myReactionMap[pid] = validRx;
          }
        }
      }

      const initialSeen = new Set<string>();
      if (Array.isArray(viewsRes.data)) {
        for (const row of viewsRes.data as Record<string, unknown>[]) {
          const pid = String(row.post_id || "");
          if (pid) initialSeen.add(pid);
        }
      }

      const photoAvatarByUser: Record<string, string> = {};
      for (const row of (photosRes.data ?? []) as Record<string, unknown>[]) {
        const uid = String(row.user_id || "").trim();
        if (!uid) continue;
        const url = String(row.avatar_crop_url || row.image_url || "").trim();
        if (!url) continue;
        if (Boolean(row.is_current_avatar) || !photoAvatarByUser[uid]) {
          photoAvatarByUser[uid] = url;
        }
      }

      let nameCache: Record<string, string> = {};
      if (typeof window !== "undefined") {
        try {
          nameCache = JSON.parse(
            window.localStorage.getItem("pojax_real_name_cache") || "{}"
          );
        } catch {
          nameCache = {};
        }
      }

      const pubById: Record<string, Record<string, unknown>> = {};
      if (Array.isArray(publicProfilesRes.data)) {
        for (const row of publicProfilesRes.data as Record<string, unknown>[]) {
          const uid = String(row.user_id || row.id || "");
          if (uid) pubById[uid] = row;
        }
      }

      const privById: Record<string, Record<string, unknown>> = {};
      if (Array.isArray(privateProfilesRes.data)) {
        for (const row of privateProfilesRes.data as Record<string, unknown>[]) {
          const uid = String(row.id || row.user_id || "");
          if (uid) privById[uid] = row;
        }
      }

      const allCandidateIds = Array.from(
        new Set([
          ...Object.keys(pubById),
          ...Object.keys(privById),
          ...Object.keys(photoAvatarByUser),
          ...(Array.isArray(postsRes.data)
            ? (postsRes.data as RawPostRow[]).map((p) =>
                String(p.user_id || p.author_id || "")
              )
            : []),
          currentUserId,
        ])
      ).filter(Boolean);

      const profileMap: Record<
        string,
        {
          name: string;
          avatarUrl: string | null;
          isPrivate: boolean;
          hasRedBadge: boolean;
        }
      > = {};

      for (const uid of allCandidateIds) {
        const pub = pubById[uid] || {};
        const priv = privById[uid] || {};
        const resolvedName = resolveDisplayName({
          userId: uid,
          candidates: [
            pub.full_name as string | undefined,
            pub.display_name as string | undefined,
            pub.name as string | undefined,
            priv.full_name as string | undefined,
            priv.display_name as string | undefined,
            priv.name as string | undefined,
            uid === currentUserId ? currentUserName : undefined,
          ],
          cache: nameCache,
          username: String(pub.username || priv.username || ""),
          email: String(priv.email || ""),
        });

        if (!isPlaceholderName(resolvedName)) {
          nameCache[uid] = resolvedName;
        }

        const rawAvatar =
          pub.avatar_url ||
          pub.photo_url ||
          priv.avatar_url ||
          priv.photo_url ||
          photoAvatarByUser[uid] ||
          null;

        profileMap[uid] = {
          name: resolvedName,
          avatarUrl:
            typeof rawAvatar === "string" && rawAvatar.trim()
              ? rawAvatar.trim()
              : null,
          isPrivate: Boolean(pub.is_private ?? priv.is_private ?? false),
          hasRedBadge: Boolean(
            pub.pojared_active ?? pub.pojared_badge ?? false
          ),
        };
      }

      if (typeof window !== "undefined") {
        try {
          window.localStorage.setItem(
            "pojax_real_name_cache",
            JSON.stringify(nameCache)
          );
        } catch {
          // Ignore storage errors
        }
      }

      const authorEngagement: Record<string, number> = {};
      const normalized: NormalizedPost[] = [];

      if (Array.isArray(postsRes.data)) {
        for (const raw of postsRes.data as RawPostRow[]) {
          const id = String(raw.id || "");
          if (!id) continue;
          const authorId = String(raw.user_id || raw.author_id || "");
          const profile = profileMap[authorId];
          const authorName = resolveDisplayName({
            userId: authorId,
            candidates: [
              profile?.name,
              raw.author_name as string | undefined,
              raw.user_name as string | undefined,
              authorId === currentUserId ? currentUserName : undefined,
            ],
            cache: nameCache,
          });

          const parsed = parsePostStyleAndText(
            raw.content ?? raw.caption ?? raw.body ?? ""
          );
          const createdAtMs = parseMs(raw.created_at);
          const rawMediaType = String(raw.media_type || raw.type || "text");
          const mediaUrl =
            typeof raw.media_url === "string" && raw.media_url.trim()
              ? raw.media_url.trim()
              : typeof raw.video_url === "string" && raw.video_url.trim()
              ? raw.video_url.trim()
              : typeof raw.image_url === "string" && raw.image_url.trim()
              ? raw.image_url.trim()
              : null;

          let mediaType: NormalizedPost["mediaType"] = "text";
          if (rawMediaType === "reel" || raw.is_reel === true) {
            mediaType = "reel";
          } else if (rawMediaType === "video") {
            mediaType = "video";
          } else if (rawMediaType === "image") {
            mediaType = "image";
          }

          const myReaction =
            myReactionMap[id] ||
            (raw.liked_by_me ? ("like" as ReactionKind) : null);
          const likedByMe = Boolean(myReaction);

          if (likedByMe && authorId) {
            authorEngagement[authorId] = (authorEngagement[authorId] || 0) + 2;
          }
          if (outboundFollowing.has(authorId)) {
            authorEngagement[authorId] = (authorEngagement[authorId] || 0) + 1;
          }

          const isBoosted = Boolean(
            raw.is_boosted ?? raw.boosted ?? raw.is_sponsored ?? false
          );

          const baseCount = Math.max(
            postLikeTotals[id] || 0,
            Number(raw.likes_count || raw.like_count || 0)
          );
          const effectiveLikeCount =
            likedByMe && baseCount === 0 ? 1 : baseCount;

          const rawRowAvatar =
            typeof raw.author_avatar_url === "string" &&
            raw.author_avatar_url.trim()
              ? raw.author_avatar_url.trim()
              : typeof raw.avatar_url === "string" && raw.avatar_url.trim()
              ? raw.avatar_url.trim()
              : null;

          normalized.push({
            id,
            authorId,
            authorName,
            authorAvatarUrl:
              profile?.avatarUrl ?? rawRowAvatar ?? photoAvatarByUser[authorId] ?? null,
            authorIsPrivate: profile?.isPrivate ?? false,
            hasPojaRedBadge: profile?.hasRedBadge ?? false,
            content: parsed.text,
            cardTheme: parsed.cardTheme,
            mediaUrl,
            mediaType,
            createdAtMs,
            createdAtLabel: formatAgeLabel(createdAtMs),
            likeCount: effectiveLikeCount,
            commentCount: Number(raw.comments_count || raw.comment_count || 0),
            shareCount: Number(raw.shares_count || raw.share_count || 0),
            isBoosted,
            likedByMe,
            myReaction,
          });
        }
      }

      setBrokenAvatarPostIds(new Set());
      setFollowingIds(outboundFollowing);
      setFriendIds(mutualFriends);
      setEngagedAuthorCounts(authorEngagement);
      setSeenPostIds(initialSeen);
      setPosts(normalized);
    } finally {
      setLoading(false);
    }
  }, [currentUserId, currentUserName, supabase]);

  useEffect(() => {
    void loadFeed();
  }, [loadFeed, refreshTrigger]);

  const rankedPosts = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const isSearching = query.length > 0;

    const pool = posts.filter((p) => {
      if (hiddenPostIds.has(p.id)) return false;
      if (mediaFilter === "reels") return p.mediaType === "reel";
      if (mediaFilter === "posts") return p.mediaType !== "reel";
      return true;
    });

    if (isSearching) {
      return pool.filter(
        (p) =>
          p.content.toLowerCase().includes(query) ||
          p.authorName.toLowerCase().includes(query)
      );
    }

    const candidates = pool;
    const seed = getUserRotationSeed(currentUserId, refreshTrigger);
    const nowMs = Date.now();

    const scored = candidates.map((post) => {
      const isFriend = friendIds.has(post.authorId);
      const isFollowing = followingIds.has(post.authorId);
      const authorAffinity = engagedAuthorCounts[post.authorId] || 0;
      const ageHours = Math.max(0, (nowMs - post.createdAtMs) / 3_600_000);

      const freshnessScore = Math.max(0, 24 - Math.min(24, ageHours * 0.65));
      const connectionScore = isFriend ? 14 : isFollowing ? 10 : 0;
      const affinityScore = Math.min(12, authorAffinity * 2.5);
      const boostBonus = post.isBoosted ? 18 : 0;
      const seenJitter = seenPostIds.has(post.id) ? -4 : 3;
      const shuffleNoise =
        seededUnitRandom(seed, `${post.id}:${refreshTrigger}`) *
        (mixOrder ? 16 : 7);

      return {
        post,
        score:
          freshnessScore +
          connectionScore +
          affinityScore +
          boostBonus +
          seenJitter +
          shuffleNoise,
      };
    });

    scored.sort((a, b) => b.score - a.score);

    const ordered: NormalizedPost[] = [];
    const remaining = scored.map((s) => s.post);
    const recentAuthors: string[] = [];

    while (remaining.length > 0) {
      let pickIndex = 0;
      for (let i = 0; i < remaining.length; i += 1) {
        const candidate = remaining[i];
        const tooSoonFromSameAuthor =
          !candidate.isBoosted && recentAuthors.includes(candidate.authorId);
        if (!tooSoonFromSameAuthor) {
          pickIndex = i;
          break;
        }
      }

      const [picked] = remaining.splice(pickIndex, 1);
      ordered.push(picked);
      recentAuthors.push(picked.authorId);
      if (recentAuthors.length > 2) {
        recentAuthors.shift();
      }
    }

    return ordered;
  }, [
    posts,
    hiddenPostIds,
    searchQuery,
    mediaFilter,
    currentUserId,
    refreshTrigger,
    friendIds,
    followingIds,
    engagedAuthorCounts,
    seenPostIds,
    mixOrder,
  ]);

  const clearPressTimer = useCallback(() => {
    if (pressTimerRef.current) {
      clearTimeout(pressTimerRef.current);
      pressTimerRef.current = null;
    }
  }, []);

  const handleLikePointerDown = useCallback(
    (postId: string) => {
      pressOpenedPickerRef.current = false;
      clearPressTimer();
      pressTimerRef.current = setTimeout(() => {
        pressOpenedPickerRef.current = true;
        setPickerPostId(postId);
      }, 220);
    },
    [clearPressTimer]
  );

  const applyReactionChoice = useCallback(
    async (post: NormalizedPost, chosenReaction: ReactionKind) => {
      clearPressTimer();
      setPickerPostId(null);
      if (!currentUserId) return;

      const sameReactionAgain =
        post.likedByMe && post.myReaction === chosenReaction;
      const hadAnyReaction = post.likedByMe;
      const localMap = readLocalLikeStore(currentUserId);

      if (sameReactionAgain) {
        delete localMap[post.id];
        writeLocalLikeStore(currentUserId, localMap);

        setPosts((prev) =>
          prev.map((item) =>
            item.id === post.id
              ? {
                  ...item,
                  likedByMe: false,
                  myReaction: null,
                  likeCount: Math.max(0, item.likeCount - 1),
                }
              : item
          )
        );

        await supabase
          .from("post_likes")
          .delete()
          .eq("post_id", post.id)
          .eq("user_id", currentUserId);

        await syncGroupedLikeNotification({
          supabase,
          ownerId: post.authorId,
          itemId: post.id,
          targetLabel: post.mediaType === "reel" ? "reels" : "post",
          likerUserId: currentUserId,
          likerDisplayName: currentUserName,
          isAddingLike: false,
        });
      } else {
        localMap[post.id] = chosenReaction;
        writeLocalLikeStore(currentUserId, localMap);

        setPosts((prev) =>
          prev.map((item) =>
            item.id === post.id
              ? {
                  ...item,
                  likedByMe: true,
                  myReaction: chosenReaction,
                  likeCount: hadAnyReaction
                    ? item.likeCount
                    : item.likeCount + 1,
                }
              : item
          )
        );

        const { error: upsertErr } = await supabase.from("post_likes").upsert(
          {
            post_id: post.id,
            user_id: currentUserId,
            reaction: chosenReaction,
          },
          { onConflict: "post_id,user_id" }
        );

        if (upsertErr) {
          await supabase.from("post_likes").upsert(
            {
              post_id: post.id,
              user_id: currentUserId,
            },
            { onConflict: "post_id,user_id" }
          );
        }

        if (!hadAnyReaction) {
          await syncGroupedLikeNotification({
            supabase,
            ownerId: post.authorId,
            itemId: post.id,
            targetLabel: post.mediaType === "reel" ? "reels" : "post",
            likerUserId: currentUserId,
            likerDisplayName: currentUserName,
            isAddingLike: true,
          });
        }
      }
    },
    [clearPressTimer, currentUserId, currentUserName, supabase]
  );

  const handleLikeButtonClick = useCallback(
    async (post: NormalizedPost) => {
      clearPressTimer();
      if (pressOpenedPickerRef.current) {
        pressOpenedPickerRef.current = false;
        return;
      }
      if (pickerPostId === post.id) {
        setPickerPostId(null);
        return;
      }
      await applyReactionChoice(post, post.myReaction || "like");
    },
    [applyReactionChoice, clearPressTimer, pickerPostId]
  );

  async function handleSaveEditedPost(post: NormalizedPost) {
    const trimmed = editDraftText.trim();
    if (!trimmed) return;

    const prefix =
      post.cardTheme !== "classic" ? `[[bg:${post.cardTheme}]] ` : "";
    const nextStored = `${prefix}${trimmed}`;

    setPosts((prev) =>
      prev.map((item) =>
        item.id === post.id ? { ...item, content: trimmed } : item
      )
    );
    setEditingPostId(null);
    setOpenMenuPostId(null);

    await supabase
      .from("posts")
      .update({ content: nextStored })
      .eq("id", post.id)
      .eq("user_id", currentUserId);

    showToast("Post updated.");
  }

  async function handleDeletePost(post: NormalizedPost) {
    setOpenMenuPostId(null);
    setPosts((prev) => prev.filter((item) => item.id !== post.id));

    await supabase
      .from("posts")
      .delete()
      .eq("id", post.id)
      .eq("user_id", currentUserId);

    showToast("Post deleted.");
  }

  async function handleToggleCommentLike(
    postId: string,
    comment: CommentItem
  ) {
    if (!currentUserId) return;
    const nextLiked = !comment.likedByMe;

    setCommentsByPost((prev) => ({
      ...prev,
      [postId]: (prev[postId] || []).map((item) =>
        item.id === comment.id
          ? {
              ...item,
              likedByMe: nextLiked,
              likeCount: Math.max(0, item.likeCount + (nextLiked ? 1 : -1)),
            }
          : item
      ),
    }));

    await syncGroupedLikeNotification({
      supabase,
      ownerId: comment.authorId,
      itemId: comment.id,
      targetLabel: "comment",
      likerUserId: currentUserId,
      likerDisplayName: currentUserName,
      isAddingLike: nextLiked,
    });
  }

  async function loadCommentsForPost(postId: string) {
    const { data } = await supabase
      .from("post_comments")
      .select("*")
      .eq("post_id", postId)
      .order("created_at", { ascending: true })
      .limit(60);

    if (Array.isArray(data)) {
      const mapped: CommentItem[] = data.map((row) => {
        const r = row as Record<string, unknown>;
        const uid = String(r.user_id || r.author_id || "");
        return {
          id: String(r.id || `${Date.now()}`),
          postId: String(r.post_id || postId),
          authorId: uid,
          authorName: resolveDisplayName({
            userId: uid,
            candidates: [
              r.author_name as string | undefined,
              uid === currentUserId ? currentUserName : undefined,
            ],
          }),
          body: String(r.body || r.content || ""),
          parentCommentId:
            typeof r.parent_comment_id === "string" ? r.parent_comment_id : null,
          createdAt: String(r.created_at || new Date().toISOString()),
          likeCount: Number(r.likes_count || 0),
          likedByMe: false,
        };
      });
      setCommentsByPost((prev) => ({ ...prev, [postId]: mapped }));
    }
  }

  async function handleToggleComments(postId: string) {
    if (openCommentsPostId === postId) {
      setOpenCommentsPostId(null);
      return;
    }
    setOpenCommentsPostId(postId);
    await loadCommentsForPost(postId);
  }

  async function handleSubmitComment(post: NormalizedPost) {
    if (!currentUserId || submittingCommentId === post.id) return;
    const rawBody = (commentDrafts[post.id] || "").trim();
    if (!rawBody) return;

    const activeReply = replyTarget[post.id] || null;
    setSubmittingCommentId(post.id);

    try {
      const { data: inserted } = await supabase
        .from("post_comments")
        .insert({
          post_id: post.id,
          user_id: currentUserId,
          author_name: currentUserName,
          body: rawBody,
          parent_comment_id: activeReply?.id ?? null,
        })
        .select("*")
        .maybeSingle();

      const newComment: CommentItem = {
        id: String(
          (inserted as Record<string, unknown> | null)?.id || Date.now()
        ),
        postId: post.id,
        authorId: currentUserId,
        authorName: currentUserName,
        body: rawBody,
        parentCommentId: activeReply?.id ?? null,
        createdAt: new Date().toISOString(),
        likeCount: 0,
        likedByMe: false,
      };

      setCommentsByPost((prev) => ({
        ...prev,
        [post.id]: [...(prev[post.id] || []), newComment],
      }));
      setCommentDrafts((prev) => ({ ...prev, [post.id]: "" }));
      setReplyTarget((prev) => ({ ...prev, [post.id]: null }));
      setPosts((prev) =>
        prev.map((item) =>
          item.id === post.id
            ? { ...item, commentCount: item.commentCount + 1 }
            : item
        )
      );

      const mentionHandles = extractMentionHandles(rawBody);
      let mentionedUserIds: string[] = [];
      if (mentionHandles.length > 0) {
        const { data: profiles } = await supabase
          .from("member_public_profiles")
          .select("user_id, full_name, display_name, username")
          .limit(100);

        if (Array.isArray(profiles)) {
          for (const p of profiles as Record<string, unknown>[]) {
            const uid = String(p.user_id || "");
            const handle = String(
              p.username || p.display_name || p.full_name || ""
            )
              .toLowerCase()
              .replace(/\s+/g, "");
            if (uid && handle && mentionHandles.includes(handle)) {
              mentionedUserIds.push(uid);
            }
          }
        }
      }

      await notifyCommentReplyAndMention(supabase, {
        actorId: currentUserId,
        actorName: currentUserName,
        commentAuthorId: activeReply?.authorId || post.authorId,
        mentionedUserIds,
        targetUrl: post.mediaType === "reel" ? "/reels" : "/dashboard",
        contentId: post.id,
      });
    } finally {
      setSubmittingCommentId(null);
    }
  }

  async function handleSharePost(post: NormalizedPost) {
    const sharePath =
      typeof window !== "undefined"
        ? `${window.location.origin}${
            post.mediaType === "reel" ? "/reels" : "/dashboard"
          }?post=${encodeURIComponent(post.id)}`
        : `/dashboard?post=${encodeURIComponent(post.id)}`;

    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(sharePath);
      }
    } catch {
      // Ignore clipboard permission errors
    }

    setPosts((prev) =>
      prev.map((item) =>
        item.id === post.id ? { ...item, shareCount: item.shareCount + 1 } : item
      )
    );
    showToast("Post link copied to clipboard.");
  }

  if (loading) {
    return (
      <div className="space-y-3">
        {[1, 2, 3].map((n) => (
          <div
            key={n}
            className="h-40 animate-pulse rounded-2xl border border-slate-800 bg-[#0b1628]/70 p-4"
          />
        ))}
      </div>
    );
  }

  if (rankedPosts.length === 0) {
    return (
      <div className="rounded-2xl border border-slate-800 bg-[#0b1628] p-6 text-center text-sm font-normal text-slate-400">
        Your feed is quiet for now.
      </div>
    );
  }

  return (
    <div className="space-y-4 font-normal">
      {toast && (
        <div className="rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-4 py-2 text-xs font-normal text-cyan-200">
          {toast}
        </div>
      )}

      {rankedPosts.map((post) => {
        const comments = commentsByPost[post.id] || [];
        const activeReply = replyTarget[post.id] || null;
        const profileHref = post.authorId
          ? `/profile/${encodeURIComponent(post.authorId)}`
          : "/dashboard";
        const currentReaction = REACTION_CHOICES.find(
          (r) => r.id === post.myReaction
        );
        const shortText = isShortTextPost(post.content);
        const isOwner = post.authorId === currentUserId;
        const avatarInitial =
          post.authorName.trim().charAt(0).toUpperCase() || "P";
        const showAuthorAvatar =
          Boolean(post.authorAvatarUrl) && !brokenAvatarPostIds.has(post.id);

        return (
          <article
            key={post.id}
            data-post-id={post.id}
            ref={attachPostElement}
            className="relative space-y-3 rounded-2xl border border-slate-800 bg-[#0b1628] p-4 font-normal text-white"
          >
            {/* Header: Owner Avatar + Name + Badges + Timestamp + 3-Dots Menu */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2.5">
                <Link
                  href={profileHref}
                  className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border border-cyan-500/30 bg-[#050914] text-xs font-normal text-cyan-200"
                >
                  {showAuthorAvatar ? (
                    <img
                      src={post.authorAvatarUrl!}
                      alt={post.authorName}
                      onError={() =>
                        setBrokenAvatarPostIds((prev) => {
                          const next = new Set(prev);
                          next.add(post.id);
                          return next;
                        })
                      }
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <span>{avatarInitial}</span>
                  )}
                </Link>

                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Link
                      href={profileHref}
                      className="truncate text-sm font-normal text-white hover:text-cyan-300"
                    >
                      {post.authorName}
                    </Link>
                    {post.hasPojaRedBadge && (
                      <span className="rounded-full bg-rose-950 px-2 py-0.5 text-[10px] font-normal text-rose-300">
                        PojaRed
                      </span>
                    )}
                    {post.isBoosted && (
                      <span className="rounded-full bg-sky-950 px-2 py-0.5 text-[10px] font-normal text-cyan-300">
                        Boosted
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] font-normal text-slate-400">
                    {post.createdAtLabel}
                  </p>
                </div>
              </div>

              <div className="relative">
                <button
                  type="button"
                  aria-label="Post options"
                  onClick={() =>
                    setOpenMenuPostId((prev) =>
                      prev === post.id ? null : post.id
                    )
                  }
                  className="flex h-8 w-8 items-center justify-center rounded-full text-slate-300 transition hover:bg-slate-800 hover:text-white"
                >
                  ⋮
                </button>

                {openMenuPostId === post.id && (
                  <div
                    role="menu"
                    className="absolute right-0 top-9 z-20 w-40 rounded-xl border border-slate-700 bg-[#050914] py-1 text-xs font-normal text-slate-200 shadow-2xl"
                  >
                    {isOwner && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingPostId(post.id);
                            setEditDraftText(post.content);
                            setOpenMenuPostId(null);
                          }}
                          className="block w-full px-3.5 py-2 text-left hover:bg-slate-800 hover:text-cyan-300"
                        >
                          Edit post
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeletePost(post)}
                          className="block w-full px-3.5 py-2 text-left text-rose-300 hover:bg-slate-800"
                        >
                          Delete post
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenuPostId(null);
                        void handleSharePost(post);
                      }}
                      className="block w-full px-3.5 py-2 text-left hover:bg-slate-800 hover:text-cyan-300"
                    >
                      Copy post link
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenuPostId(null);
                        setHiddenPostIds((prev) => {
                          const next = new Set(prev);
                          next.add(post.id);
                          return next;
                        });
                        showToast("Post hidden from your feed.");
                      }}
                      className="block w-full px-3.5 py-2 text-left text-slate-400 hover:bg-slate-800 hover:text-white"
                    >
                      Hide post
                    </button>
                  </div>
                )}
              </div>
            </div>

            {editingPostId === post.id ? (
              <div className="space-y-2 rounded-xl border border-cyan-500/40 bg-[#050914] p-3">
                <textarea
                  rows={3}
                  value={editDraftText}
                  onChange={(e) => setEditDraftText(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-[#0b1628] p-2.5 text-sm font-normal text-white focus:border-cyan-400 focus:outline-none"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingPostId(null)}
                    className="rounded-lg border border-slate-700 px-3 py-1 text-xs font-normal text-slate-300"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSaveEditedPost(post)}
                    className="rounded-lg bg-cyan-500 px-3.5 py-1 text-xs font-normal text-[#050914]"
                  >
                    Save changes
                  </button>
                </div>
              </div>
            ) : (
              post.content &&
              (shortText ? (
                <div className={getShortPostSurfaceClass(post.cardTheme)}>
                  <p className="whitespace-pre-line text-center text-xl font-normal leading-snug sm:text-2xl">
                    {post.content}
                  </p>
                </div>
              ) : (
                <p className="whitespace-pre-line text-left text-sm font-normal leading-relaxed text-slate-100">
                  {post.content}
                </p>
              ))
            )}

            {post.mediaUrl &&
              (post.mediaType === "video" || post.mediaType === "reel") && (
                <video
                  src={post.mediaUrl}
                  controls
                  playsInline
                  preload="metadata"
                  className="max-h-[420px] w-full rounded-xl bg-black object-contain"
                />
              )}

            {post.mediaUrl && post.mediaType === "image" && (
              <img
                src={post.mediaUrl}
                alt={post.authorName}
                className="max-h-[420px] w-full rounded-xl bg-[#050914] object-cover"
              />
            )}

            {pickerPostId === post.id && (
              <div
                data-reaction-ui="true"
                role="menu"
                aria-label="Choose a reaction"
                className="inline-flex flex-wrap items-center gap-1 rounded-full border border-slate-700 bg-[#050914] px-2.5 py-1.5 shadow-xl"
              >
                {REACTION_CHOICES.map((rx) => {
                  const active = post.myReaction === rx.id;
                  return (
                    <button
                      key={rx.id}
                      type="button"
                      onClick={() => void applyReactionChoice(post, rx.id)}
                      className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-normal transition ${
                        active
                          ? "bg-cyan-500/20 text-cyan-200"
                          : "text-slate-200 hover:bg-slate-800"
                      }`}
                    >
                      <span>{rx.emoji}</span>
                      <span>{rx.label}</span>
                    </button>
                  );
                })}
              </div>
            )}

            <div
              data-reaction-ui="true"
              className="flex items-center justify-between border-t border-slate-800/90 pt-2.5 text-xs font-normal text-slate-300"
            >
              <button
                type="button"
                onPointerDown={() => handleLikePointerDown(post.id)}
                onPointerUp={clearPressTimer}
                onPointerLeave={clearPressTimer}
                onPointerCancel={clearPressTimer}
                onContextMenu={(e) => {
                  e.preventDefault();
                  setPickerPostId((prev) =>
                    prev === post.id ? null : post.id
                  );
                }}
                onClick={() => void handleLikeButtonClick(post)}
                className={`flex items-center gap-1 rounded-xl px-3 py-1.5 font-normal transition ${
                  post.likedByMe
                    ? "bg-rose-950/80 text-rose-300"
                    : "bg-[#050914] text-slate-200 hover:text-cyan-300"
                }`}
              >
                <span>{currentReaction ? currentReaction.emoji : "👍"}</span>
                <span>
                  {currentReaction
                    ? `${currentReaction.label} (${post.likeCount})`
                    : `Like (${post.likeCount})`}
                </span>
              </button>

              <button
                type="button"
                onClick={() => void handleToggleComments(post.id)}
                className="rounded-xl bg-[#050914] px-3 py-1.5 font-normal text-slate-200 transition hover:text-cyan-300"
              >
                Comment ({post.commentCount})
              </button>

              <button
                type="button"
                onClick={() => void handleSharePost(post)}
                className="rounded-xl bg-[#050914] px-3 py-1.5 font-normal text-slate-200 transition hover:text-cyan-300"
              >
                Share ({post.shareCount})
              </button>
            </div>

            {openCommentsPostId === post.id && (
              <div className="space-y-2.5 border-t border-slate-800/90 pt-3">
                {activeReply && (
                  <div className="flex items-center justify-between rounded-lg bg-[#050914] px-3 py-1.5 text-[11px] font-normal text-cyan-300">
                    <span>Replying to {activeReply.authorName}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setReplyTarget((prev) => ({
                          ...prev,
                          [post.id]: null,
                        }))
                      }
                      className="font-normal text-slate-400 hover:text-white"
                    >
                      Cancel
                    </button>
                  </div>
                )}

                <div className="space-y-2">
                  {comments.map((c) => (
                    <div
                      key={c.id}
                      className="rounded-xl bg-[#050914] px-3 py-2 text-xs font-normal"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <Link
                          href={`/profile/${encodeURIComponent(c.authorId)}`}
                          className="font-normal text-cyan-300 hover:underline"
                        >
                          {c.authorName}
                        </Link>
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() =>
                              void handleToggleCommentLike(post.id, c)
                            }
                            className={`text-[11px] font-normal ${
                              c.likedByMe
                                ? "text-rose-300"
                                : "text-slate-400 hover:text-cyan-300"
                            }`}
                          >
                            {c.likedByMe ? "Liked" : "Like"} ({c.likeCount})
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setReplyTarget((prev) => ({
                                ...prev,
                                [post.id]: {
                                  id: c.id,
                                  authorId: c.authorId,
                                  authorName: c.authorName,
                                },
                              }))
                            }
                            className="text-[11px] font-normal text-slate-400 hover:text-white"
                          >
                            Reply
                          </button>
                        </div>
                      </div>
                      <p className="mt-1 font-normal text-slate-200">{c.body}</p>
                    </div>
                  ))}
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={commentDrafts[post.id] || ""}
                    onChange={(e) =>
                      setCommentDrafts((prev) => ({
                        ...prev,
                        [post.id]: e.target.value,
                      }))
                    }
                    placeholder="Write a comment or @mention..."
                    className="h-9 flex-1 rounded-xl border border-slate-700 bg-[#050914] px-3 text-xs font-normal text-white placeholder-slate-400 focus:border-cyan-400 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={submittingCommentId === post.id}
                    onClick={() => void handleSubmitComment(post)}
                    className="rounded-xl bg-cyan-500 px-3.5 text-xs font-normal text-[#050914] disabled:opacity-50"
                  >
                    Post
                  </button>
                </div>
              </div>
            )}
          </article>
        );
      })}
    </div>
  );
}