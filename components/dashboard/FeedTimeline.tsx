"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase";
import {
  notifyCommentReplyAndMention,
  notifyPostOrReelLike,
} from "@/components/notifications/NotificationsCenter";

type FeedTimelineProps = {
  currentUserId: string;
  currentUserName: string;
  refreshTrigger?: number;
  mixOrder?: boolean;
  searchQuery?: string;
  mediaFilter?: "all" | "posts" | "reels";
};

type RawPostRow = Record<string, unknown>;

type NormalizedPost = {
  id: string;
  authorId: string;
  authorName: string;
  authorIsPrivate: boolean;
  hasPojaRedBadge: boolean;
  content: string;
  mediaUrl: string | null;
  mediaType: "text" | "image" | "video" | "reel";
  createdAtMs: number;
  createdAtLabel: string;
  likeCount: number;
  commentCount: number;
  shareCount: number;
  isBoosted: boolean;
  likedByMe: boolean;
};

type CommentItem = {
  id: string;
  postId: string;
  authorId: string;
  authorName: string;
  body: string;
  parentCommentId: string | null;
  createdAt: string;
};

const LOW_INVENTORY_THRESHOLD = 6;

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
  const [followingIds, setFollowingIds] = useState<Set<string>>(new Set());
  const [friendIds, setFriendIds] = useState<Set<string>>(new Set());
  const [engagedAuthorCounts, setEngagedAuthorCounts] = useState<
    Record<string, number>
  >({});
  const [seenPostIds, setSeenPostIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<string | null>(null);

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
        followsRes,
        likesRes,
        viewsRes,
        profilesRes,
      ] = await Promise.all([
        supabase
          .from("posts")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(120),
        supabase
          .from("follows")
          .select("follower_id, following_id")
          .or(`follower_id.eq.${currentUserId},following_id.eq.${currentUserId}`),
        supabase
          .from("post_likes")
          .select("post_id, user_id")
          .limit(500),
        supabase
          .from("post_views")
          .select("post_id")
          .eq("user_id", currentUserId)
          .limit(300),
        supabase
          .from("member_public_profiles")
          .select("user_id, full_name, display_name, is_private, pojared_active, pojared_badge")
          .limit(200),
      ]);

      const outboundFollowing = new Set<string>();
      const inboundFollowers = new Set<string>();

      if (Array.isArray(followsRes.data)) {
        for (const row of followsRes.data as Record<string, unknown>[]) {
          const followerId = String(row.follower_id || "");
          const followingId = String(row.following_id || "");
          if (followerId === currentUserId && followingId) {
            outboundFollowing.add(followingId);
          }
          if (followingId === currentUserId && followerId) {
            inboundFollowers.add(followerId);
          }
        }
      }

      const mutualFriends = new Set<string>();
      for (const uid of outboundFollowing) {
        if (inboundFollowers.has(uid)) {
          mutualFriends.add(uid);
        }
      }

      const myLikedPostIds = new Set<string>();
      const postLikeTotals: Record<string, number> = {};

      if (Array.isArray(likesRes.data)) {
        for (const row of likesRes.data as Record<string, unknown>[]) {
          const pid = String(row.post_id || "");
          const uid = String(row.user_id || "");
          if (!pid) continue;
          postLikeTotals[pid] = (postLikeTotals[pid] || 0) + 1;
          if (uid === currentUserId) {
            myLikedPostIds.add(pid);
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

      const profileMap: Record<
        string,
        {
          name: string;
          isPrivate: boolean;
          hasRedBadge: boolean;
        }
      > = {};

      if (Array.isArray(profilesRes.data)) {
        for (const row of profilesRes.data as Record<string, unknown>[]) {
          const uid = String(row.user_id || "");
          if (!uid) continue;
          const resolvedName =
            String(row.full_name || row.display_name || "").trim() ||
            "POJAX User";
          profileMap[uid] = {
            name: resolvedName,
            isPrivate: Boolean(row.is_private ?? false),
            hasRedBadge: Boolean(
              row.pojared_active ?? row.pojared_badge ?? false
            ),
          };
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
          const authorName =
            profile?.name ||
            String(raw.author_name || raw.user_name || "").trim() ||
            "POJAX User";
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

          const likedByMe =
            myLikedPostIds.has(id) || Boolean(raw.liked_by_me ?? false);
          if (likedByMe && authorId) {
            authorEngagement[authorId] = (authorEngagement[authorId] || 0) + 2;
          }
          if (outboundFollowing.has(authorId)) {
            authorEngagement[authorId] = (authorEngagement[authorId] || 0) + 1;
          }

          const isBoosted = Boolean(
            raw.is_boosted ?? raw.boosted ?? raw.is_sponsored ?? false
          );

          normalized.push({
            id,
            authorId,
            authorName,
            authorIsPrivate: profile?.isPrivate ?? false,
            hasPojaRedBadge: profile?.hasRedBadge ?? false,
            content: String(raw.content || raw.caption || raw.body || ""),
            mediaUrl,
            mediaType,
            createdAtMs,
            createdAtLabel: formatAgeLabel(createdAtMs),
            likeCount: Math.max(
              postLikeTotals[id] || 0,
              Number(raw.likes_count || raw.like_count || 0)
            ),
            commentCount: Number(raw.comments_count || raw.comment_count || 0),
            shareCount: Number(raw.shares_count || raw.share_count || 0),
            isBoosted,
            likedByMe,
          });
        }
      }

      setFollowingIds(outboundFollowing);
      setFriendIds(mutualFriends);
      setEngagedAuthorCounts(authorEngagement);
      setSeenPostIds(initialSeen);
      setPosts(normalized);
    } finally {
      setLoading(false);
    }
  }, [currentUserId, supabase]);

  useEffect(() => {
    void loadFeed();
  }, [loadFeed, refreshTrigger]);

  const rankedPosts = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const isSearching = query.length > 0;

    let pool = posts.filter((p) => {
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

    const unlikedPool = pool.filter((p) => !p.likedByMe);
    const hasLowInventory = unlikedPool.length <= LOW_INVENTORY_THRESHOLD;
    const candidates = hasLowInventory ? pool : unlikedPool;

    const seed = getUserRotationSeed(currentUserId, refreshTrigger);
    const nowMs = Date.now();

    const scored = candidates.map((post) => {
      const isFriend = friendIds.has(post.authorId);
      const isFollowing = followingIds.has(post.authorId);
      const authorAffinity = engagedAuthorCounts[post.authorId] || 0;
      const ageHours = Math.max(0, (nowMs - post.createdAtMs) / 3_600_000);

      // Freshness favors brand-new posts while still allowing older/mixed ages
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

    // Space out same-author posts in a playlist-style rotation unless boosted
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

  async function handleToggleLike(post: NormalizedPost) {
    if (!currentUserId) return;
    const nextLiked = !post.likedByMe;

    setPosts((prev) =>
      prev.map((item) =>
        item.id === post.id
          ? {
              ...item,
              likedByMe: nextLiked,
              likeCount: Math.max(0, item.likeCount + (nextLiked ? 1 : -1)),
            }
          : item
      )
    );

    if (nextLiked) {
      await supabase.from("post_likes").upsert(
        {
          post_id: post.id,
          user_id: currentUserId,
        },
        { onConflict: "post_id,user_id" }
      );

      await notifyPostOrReelLike(supabase, {
        actorId: currentUserId,
        actorName: currentUserName,
        postOwnerId: post.authorId,
        postId: post.id,
        isReel: post.mediaType === "reel",
        postLabel: post.content,
      });
    } else {
      await supabase
        .from("post_likes")
        .delete()
        .eq("post_id", post.id)
        .eq("user_id", currentUserId);
    }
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
        return {
          id: String(r.id || `${Date.now()}`),
          postId: String(r.post_id || postId),
          authorId: String(r.user_id || r.author_id || ""),
          authorName: String(r.author_name || "POJAX User"),
          body: String(r.body || r.content || ""),
          parentCommentId:
            typeof r.parent_comment_id === "string" ? r.parent_comment_id : null,
          createdAt: String(r.created_at || new Date().toISOString()),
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
        id: String((inserted as Record<string, unknown> | null)?.id || Date.now()),
        postId: post.id,
        authorId: currentUserId,
        authorName: currentUserName,
        body: rawBody,
        parentCommentId: activeReply?.id ?? null,
        createdAt: new Date().toISOString(),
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
      <div className="rounded-2xl border border-slate-800 bg-[#0b1628] p-6 text-center text-sm text-slate-400">
        Your feed is quiet for now.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {toast && (
        <div className="rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-4 py-2 text-xs font-semibold text-cyan-200">
          {toast}
        </div>
      )}

      {rankedPosts.map((post) => {
        const comments = commentsByPost[post.id] || [];
        const activeReply = replyTarget[post.id] || null;
        const profileHref = post.authorId
          ? `/profile/${encodeURIComponent(post.authorId)}`
          : "/dashboard";

        return (
          <article
            key={post.id}
            data-post-id={post.id}
            ref={attachPostElement}
            className="space-y-3 rounded-2xl border border-slate-800 bg-[#0b1628] p-4 text-white"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <Link
                  href={profileHref}
                  className="truncate text-sm font-black text-white hover:text-cyan-300"
                >
                  {post.authorName}
                </Link>
                {post.hasPojaRedBadge && (
                  <span className="rounded-full bg-rose-600/20 px-2 py-0.5 text-[10px] font-black text-rose-300">
                    PojaRed
                  </span>
                )}
                {post.isBoosted && (
                  <span className="rounded-full bg-cyan-500/20 px-2 py-0.5 text-[10px] font-black text-cyan-300">
                    Boosted
                  </span>
                )}
              </div>
              <span className="shrink-0 text-xs text-slate-400">
                {post.createdAtLabel}
              </span>
            </div>

            {post.content && (
              <p className="whitespace-pre-line text-sm leading-relaxed text-slate-100">
                {post.content}
              </p>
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

            <div className="flex items-center justify-between border-t border-slate-800/90 pt-2.5 text-xs text-slate-300">
              <button
                type="button"
                onClick={() => void handleToggleLike(post)}
                className={`rounded-xl px-3 py-1.5 font-bold transition ${
                  post.likedByMe
                    ? "bg-rose-600/20 text-rose-300"
                    : "bg-[#050914] text-slate-200 hover:text-cyan-300"
                }`}
              >
                {post.likedByMe ? "Liked" : "Like"} ({post.likeCount})
              </button>

              <button
                type="button"
                onClick={() => void handleToggleComments(post.id)}
                className="rounded-xl bg-[#050914] px-3 py-1.5 font-bold text-slate-200 transition hover:text-cyan-300"
              >
                Comment ({post.commentCount})
              </button>

              <button
                type="button"
                onClick={() => void handleSharePost(post)}
                className="rounded-xl bg-[#050914] px-3 py-1.5 font-bold text-slate-200 transition hover:text-cyan-300"
              >
                Share ({post.shareCount})
              </button>
            </div>

            {openCommentsPostId === post.id && (
              <div className="space-y-2.5 border-t border-slate-800/90 pt-3">
                {activeReply && (
                  <div className="flex items-center justify-between rounded-lg bg-[#050914] px-3 py-1.5 text-[11px] text-cyan-300">
                    <span>Replying to {activeReply.authorName}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setReplyTarget((prev) => ({
                          ...prev,
                          [post.id]: null,
                        }))
                      }
                      className="font-bold text-slate-400 hover:text-white"
                    >
                      Cancel
                    </button>
                  </div>
                )}

                <div className="space-y-2">
                  {comments.map((c) => (
                    <div
                      key={c.id}
                      className="rounded-xl bg-[#050914] px-3 py-2 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-cyan-300">
                          {c.authorName}
                        </span>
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
                          className="text-[11px] font-semibold text-slate-400 hover:text-white"
                        >
                          Reply
                        </button>
                      </div>
                      <p className="mt-1 text-slate-200">{c.body}</p>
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
                    className="h-9 flex-1 rounded-xl border border-slate-700 bg-[#050914] px-3 text-xs text-white placeholder-slate-400 focus:border-cyan-400 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={submittingCommentId === post.id}
                    onClick={() => void handleSubmitComment(post)}
                    className="rounded-xl bg-cyan-500 px-3.5 text-xs font-black text-[#050914] disabled:opacity-50"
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