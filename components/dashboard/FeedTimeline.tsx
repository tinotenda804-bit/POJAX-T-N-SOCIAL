"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase";

type ReactionKind = "like" | "love" | "laugh" | "care" | "sad" | "angry";

const REACTION_OPTIONS: {
  type: ReactionKind;
  emoji: string;
  label: string;
  activeColor: string;
}[] = [
  { type: "like", emoji: "👍", label: "Like", activeColor: "text-cyan-400" },
  { type: "love", emoji: "❤️", label: "Love", activeColor: "text-rose-400" },
  { type: "laugh", emoji: "😂", label: "Laugh", activeColor: "text-amber-300" },
  { type: "care", emoji: "🤗", label: "Care", activeColor: "text-amber-400" },
  { type: "sad", emoji: "😢", label: "Sad", activeColor: "text-sky-300" },
  { type: "angry", emoji: "😡", label: "Angry", activeColor: "text-orange-500" },
];

function normalizeReaction(raw: unknown): ReactionKind | null {
  if (typeof raw !== "string") return null;
  const lower = raw.trim().toLowerCase();
  const match = REACTION_OPTIONS.find((r) => r.type === lower);
  return match ? match.type : null;
}

type RawPostRow = {
  id: string;
  user_id: string;
  content: string | null;
  created_at: string;
  media_path: string | null;
  media_type: string | null;
  media_bucket: "post-media" | "private-post-media" | null;
  visibility: string | null;
};

type PostCommentItem = {
  id: string;
  user_id: string;
  authorName: string;
  content: string;
  created_at: string;
};

type EnrichedPost = RawPostRow & {
  authorName: string;
  cleanText: string;
  bgClass: string | null;
  fontClass: string;
  videoCategory: string | null;
  isReel: boolean;
  resolvedMediaUrl: string | null;
  reactionCount: number;
  myReaction: ReactionKind | null;
  savedByMe: boolean;
  viewCount: number;
  comments: PostCommentItem[];
};

type FeedTimelineProps = {
  currentUserId: string;
  currentUserName: string;
  refreshTrigger: number;
  mixOrder?: boolean;
};

const BG_MAP: Record<string, string> = {
  "royal-blue": "bg-gradient-to-br from-blue-600 to-indigo-800 text-white",
  "crimson-red": "bg-gradient-to-br from-rose-600 to-red-800 text-white",
  "pojax-cyan": "bg-gradient-to-br from-cyan-500 to-teal-700 text-[#050914]",
  "emerald-green": "bg-gradient-to-br from-emerald-600 to-green-800 text-white",
  "sunset-gold": "bg-gradient-to-br from-amber-500 to-orange-700 text-white",
  "midnight-purple":
    "bg-gradient-to-br from-purple-600 to-fuchsia-800 text-white",
};

function parsePostMetadata(rawContent: string | null) {
  const safe = rawContent ?? "";
  const match = safe.match(/^\[\[([^\]]*)\]\]\s*([\s\S]*)$/);
  if (!match) {
    return {
      cleanText: safe.replace(/\[\[[^\]]*\]\]/g, "").trim(),
      bgClass: null,
      fontClass: "font-sans",
      videoCategory: null,
      isReel: false,
    };
  }

  const tags = match[1].split("|");
  let bgClass: string | null = null;
  let fontClass = "font-sans";
  let videoCategory: string | null = null;
  let isReel = false;

  for (const tag of tags) {
    if (tag.startsWith("bg:")) {
      const key = tag.slice(3).trim();
      bgClass = BG_MAP[key] ?? null;
    } else if (tag.startsWith("font:")) {
      fontClass = tag.slice(5).trim() || "font-sans";
    } else if (tag.startsWith("cat:")) {
      videoCategory = tag.slice(4).trim();
    } else if (tag === "type:reel") {
      isReel = true;
    }
  }

  return {
    cleanText: match[2].trim(),
    bgClass,
    fontClass,
    videoCategory,
    isReel,
  };
}

function formatRelativeTime(iso: string) {
  const diffSeconds = Math.max(
    1,
    Math.floor((Date.now() - new Date(iso).getTime()) / 1000)
  );
  if (diffSeconds < 60) return "Just now";
  const mins = Math.floor(diffSeconds / 60);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

function interleaveMixedFeed(items: EnrichedPost[]): EnrichedPost[] {
  if (items.length <= 2) return items;
  const recentHalf = items.slice(0, Math.ceil(items.length / 2));
  const olderHalf = items.slice(Math.ceil(items.length / 2)).reverse();
  const mixed: EnrichedPost[] = [];
  const maxLen = Math.max(recentHalf.length, olderHalf.length);

  for (let i = 0; i < maxLen; i++) {
    if (recentHalf[i]) mixed.push(recentHalf[i]);
    if (olderHalf[i]) mixed.push(olderHalf[i]);
  }
  return mixed;
}

function readLocalReactionMap(userId: string): Record<string, ReactionKind> {
  if (!userId) return {};
  try {
    const parsed = JSON.parse(
      localStorage.getItem(`pojax_my_reactions_${userId}`) || "{}"
    );
    const cleaned: Record<string, ReactionKind> = {};
    for (const [postId, val] of Object.entries(parsed)) {
      const norm = normalizeReaction(val);
      if (norm) cleaned[postId] = norm;
    }
    return cleaned;
  } catch {
    return {};
  }
}

function writeLocalReaction(
  userId: string,
  postId: string,
  reaction: ReactionKind | null
) {
  if (!userId) return;
  try {
    const current = readLocalReactionMap(userId);
    if (reaction) {
      current[postId] = reaction;
    } else {
      delete current[postId];
    }
    localStorage.setItem(
      `pojax_my_reactions_${userId}`,
      JSON.stringify(current)
    );
  } catch {
    // Ignore storage errors
  }
}

export default function FeedTimeline({
  currentUserId,
  currentUserName,
  refreshTrigger,
  mixOrder = true,
}: FeedTimelineProps) {
  const [posts, setPosts] = useState<EnrichedPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pickerPostId, setPickerPostId] = useState<string | null>(null);
  const [openCommentsPostId, setOpenCommentsPostId] = useState<string | null>(
    null
  );
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [expandedPostIds, setExpandedPostIds] = useState<Record<string, boolean>>(
    {}
  );
  const [syncTick, setSyncTick] = useState(0);

  // Sync reactions across tabs/pages via real-time DB subscription & window focus
  useEffect(() => {
    const supabase = createClient();

    const channel = supabase
      .channel("pojax-reactions-sync")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "post_reactions" },
        () => {
          setSyncTick((t) => t + 1);
        }
      )
      .subscribe();

    function onFocus() {
      setSyncTick((t) => t + 1);
    }
    window.addEventListener("focus", onFocus);

    return () => {
      window.removeEventListener("focus", onFocus);
      supabase.removeChannel(channel);
    };
  }, []);

  useEffect(() => {
    const supabase = createClient();
    let cancelled = false;

    async function loadFeed() {
      setLoading(true);
      setError(null);

      const { data: rawPosts, error: postsError } = await supabase
        .from("posts")
        .select(
          "id, user_id, content, created_at, media_path, media_type, media_bucket, visibility"
        )
        .order("created_at", { ascending: false })
        .limit(30);

      if (cancelled) return;

      if (postsError) {
        setError("Could not load your feed right now.");
        setLoading(false);
        return;
      }

      const rows = (rawPosts ?? []) as RawPostRow[];
      if (rows.length === 0) {
        setPosts([]);
        setLoading(false);
        return;
      }

      const postIds = rows.map((p) => p.id);
      const userIds = Array.from(new Set(rows.map((p) => p.user_id)));

      const [
        { data: members },
        { data: reactions },
        { data: comments },
        { data: saved },
      ] = await Promise.all([
        supabase
          .from("member_public_profiles")
          .select("user_id, display_name")
          .in("user_id", userIds),
        supabase
          .from("post_reactions")
          .select("post_id, user_id, reaction_type")
          .in("post_id", postIds),
        supabase
          .from("post_comments")
          .select("id, post_id, user_id, content, created_at")
          .in("post_id", postIds)
          .order("created_at", { ascending: true }),
        supabase
          .from("saved_posts")
          .select("post_id")
          .eq("user_id", currentUserId)
          .in("post_id", postIds),
      ]);

      if (cancelled) return;

      const nameMap = new Map<string, string>();
      (members ?? []).forEach((m) => {
        if (m.display_name) nameMap.set(m.user_id, m.display_name);
      });
      nameMap.set(currentUserId, currentUserName);

      const savedSet = new Set((saved ?? []).map((s) => s.post_id));
      const localReactions = readLocalReactionMap(currentUserId);

      const enriched: EnrichedPost[] = await Promise.all(
        rows.map(async (row) => {
          const parsed = parsePostMetadata(row.content);
          let resolvedMediaUrl: string | null = null;

          if (row.media_path) {
            const bucket = parsed.isReel
              ? "reels-media"
              : row.media_bucket || "post-media";
            const { data: pub } = supabase.storage
              .from(bucket)
              .getPublicUrl(row.media_path);
            resolvedMediaUrl = pub?.publicUrl ?? null;
          }

          const postReactions = (reactions ?? []).filter(
            (r) => r.post_id === row.id
          );
          const myReactionRow = postReactions.find(
            (r) => r.user_id === currentUserId
          );
          const dbReaction = normalizeReaction(myReactionRow?.reaction_type);
          const resolvedMyReaction =
            dbReaction ?? localReactions[row.id] ?? null;

          const baseCount = postReactions.length;
          const adjustedCount =
            !dbReaction && localReactions[row.id]
              ? Math.max(1, baseCount + 1)
              : baseCount;

          const postComments = (comments ?? [])
            .filter((c) => c.post_id === row.id)
            .map((c) => ({
              id: c.id,
              user_id: c.user_id,
              authorName: nameMap.get(c.user_id) || "POJAX Member",
              content: c.content,
              created_at: c.created_at,
            }));

          return {
            ...row,
            authorName: nameMap.get(row.user_id) || "POJAX Member",
            cleanText: parsed.cleanText,
            bgClass: parsed.bgClass,
            fontClass: parsed.fontClass,
            videoCategory: parsed.videoCategory,
            isReel: parsed.isReel,
            resolvedMediaUrl,
            reactionCount: adjustedCount,
            myReaction: resolvedMyReaction,
            savedByMe: savedSet.has(row.id),
            viewCount: Math.max(1, adjustedCount + postComments.length + 1),
            comments: postComments,
          };
        })
      );

      if (!cancelled) {
        setPosts(mixOrder ? interleaveMixedFeed(enriched) : enriched);
        setLoading(false);
      }
    }

    loadFeed();

    return () => {
      cancelled = true;
    };
  }, [currentUserId, currentUserName, refreshTrigger, mixOrder, syncTick]);

  async function handleSelectReaction(post: EnrichedPost, chosen: ReactionKind) {
    const supabase = createClient();
    setPickerPostId(null);

    // Clicking the same active reaction removes it (returns to black & white)
    if (post.myReaction === chosen) {
      writeLocalReaction(currentUserId, post.id, null);
      setPosts((prev) =>
        prev.map((p) =>
          p.id === post.id
            ? {
                ...p,
                myReaction: null,
                reactionCount: Math.max(0, p.reactionCount - 1),
              }
            : p
        )
      );
      await supabase
        .from("post_reactions")
        .delete()
        .eq("post_id", post.id)
        .eq("user_id", currentUserId);
      return;
    }

    const hadReaction = post.myReaction !== null;
    writeLocalReaction(currentUserId, post.id, chosen);

    setPosts((prev) =>
      prev.map((p) =>
        p.id === post.id
          ? {
              ...p,
              myReaction: chosen,
              reactionCount: hadReaction ? p.reactionCount : p.reactionCount + 1,
            }
          : p
      )
    );

    const { data: existingRow } = await supabase
      .from("post_reactions")
      .select("id")
      .eq("post_id", post.id)
      .eq("user_id", currentUserId)
      .maybeSingle();

    if (existingRow) {
      await supabase
        .from("post_reactions")
        .update({ reaction_type: chosen })
        .eq("post_id", post.id)
        .eq("user_id", currentUserId);
    } else {
      await supabase.from("post_reactions").insert({
        post_id: post.id,
        user_id: currentUserId,
        reaction_type: chosen,
      });
    }
  }

  async function handleToggleSave(post: EnrichedPost) {
    const supabase = createClient();

    if (post.savedByMe) {
      setPosts((prev) =>
        prev.map((p) => (p.id === post.id ? { ...p, savedByMe: false } : p))
      );
      await supabase
        .from("saved_posts")
        .delete()
        .eq("post_id", post.id)
        .eq("user_id", currentUserId);
      return;
    }

    setPosts((prev) =>
      prev.map((p) => (p.id === post.id ? { ...p, savedByMe: true } : p))
    );
    await supabase.from("saved_posts").insert({
      post_id: post.id,
      user_id: currentUserId,
    });
  }

  async function handleAddComment(e: React.FormEvent, postId: string) {
    e.preventDefault();
    const draft = (commentDrafts[postId] ?? "").trim();
    if (!draft) return;

    const supabase = createClient();
    const { data, error: insertErr } = await supabase
      .from("post_comments")
      .insert({
        post_id: postId,
        user_id: currentUserId,
        content: draft,
      })
      .select("id, user_id, content, created_at")
      .single();

    if (!insertErr && data) {
      setPosts((prev) =>
        prev.map((p) =>
          p.id === postId
            ? {
                ...p,
                comments: [
                  ...p.comments,
                  {
                    id: data.id,
                    user_id: data.user_id,
                    authorName: currentUserName,
                    content: data.content,
                    created_at: data.created_at,
                  },
                ],
              }
            : p
        )
      );
      setCommentDrafts((prev) => ({ ...prev, [postId]: "" }));
    }
  }

  async function handleDeleteOwnPost(postId: string) {
    const supabase = createClient();
    const { error: delErr } = await supabase
      .from("posts")
      .delete()
      .eq("id", postId)
      .eq("user_id", currentUserId);

    if (!delErr) {
      setPosts((prev) => prev.filter((p) => p.id !== postId));
    }
  }

  if (loading) {
    return (
      <div className="space-y-3">
        {[1, 2].map((n) => (
          <div
            key={n}
            className="animate-pulse rounded-2xl border border-slate-800 bg-[#0b1628] p-4"
          >
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-full bg-slate-800" />
              <div className="space-y-1.5">
                <div className="h-3.5 w-32 rounded bg-slate-800" />
                <div className="h-2.5 w-20 rounded bg-slate-800" />
              </div>
            </div>
            <div className="mt-4 h-16 rounded-xl bg-slate-800/70" />
          </div>
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-rose-500/40 bg-[#0b1628] p-5 text-center">
        <p className="text-sm font-semibold text-rose-300">{error}</p>
      </div>
    );
  }

  if (posts.length === 0) {
    return (
      <div className="rounded-2xl border border-slate-800 bg-[#0b1628] p-6 text-center">
        <p className="text-sm font-bold text-white">
          Your feed is quiet for now
        </p>
        <p className="mt-1 text-xs text-slate-400">
          Tap WHAT&apos;S ON YOUR MIND above to share a post, photo, or video.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {posts.map((post) => {
        const isLong = post.cleanText.length > 260;
        const expanded = !!expandedPostIds[post.id];
        const displayedText =
          isLong && !expanded
            ? `${post.cleanText.slice(0, 260)}...`
            : post.cleanText;

        const activeReactionMeta = post.myReaction
          ? REACTION_OPTIONS.find((r) => r.type === post.myReaction) ?? null
          : null;

        return (
          <article
            key={post.id}
            className="relative overflow-visible rounded-2xl border border-slate-800 bg-[#0b1628] shadow-sm"
          >
            <div className="flex items-center justify-between gap-3 border-b border-slate-800/80 px-4 py-3">
              <Link
                href={`/member/${post.user_id}`}
                className="flex min-w-0 items-center gap-3 group"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-cyan-500/40 bg-[#050914] text-sm font-black text-cyan-300">
                  {post.authorName.charAt(0).toUpperCase()}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-white group-hover:text-cyan-300">
                    {post.authorName}
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
                    <span>{post.visibility || "Public"}</span>
                    {post.videoCategory && (
                      <span className="rounded-full border border-cyan-500/30 bg-[#050914] px-2 py-0.5 text-[10px] font-semibold text-cyan-300">
                        {post.videoCategory}
                      </span>
                    )}
                    {post.isReel && (
                      <span className="rounded-full bg-cyan-500/20 px-2 py-0.5 text-[10px] font-bold text-cyan-300">
                        Reel
                      </span>
                    )}
                  </div>
                </div>
              </Link>

              <div className="flex items-center gap-2">
                <span className="text-xs font-medium text-slate-400">
                  {formatRelativeTime(post.created_at)}
                </span>
                {post.user_id === currentUserId && (
                  <button
                    type="button"
                    onClick={() => handleDeleteOwnPost(post.id)}
                    className="rounded-lg border border-slate-700 px-2 py-1 text-[11px] text-slate-400 hover:border-rose-500/50 hover:text-rose-300"
                  >
                    Delete
                  </button>
                )}
              </div>
            </div>

            <div className="p-4">
              {post.bgClass && !post.resolvedMediaUrl ? (
                <div
                  className={`flex min-h-44 items-center justify-center rounded-2xl p-6 text-center text-lg font-bold ${post.bgClass} ${post.fontClass}`}
                >
                  {post.cleanText}
                </div>
              ) : (
                post.cleanText && (
                  <p
                    className={`whitespace-pre-line text-sm leading-relaxed text-slate-100 ${post.fontClass}`}
                  >
                    {displayedText}
                    {isLong && (
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedPostIds((prev) => ({
                            ...prev,
                            [post.id]: !expanded,
                          }))
                        }
                        className="ml-1.5 font-bold text-cyan-400 hover:underline"
                      >
                        {expanded ? "See less" : "See more"}
                      </button>
                    )}
                  </p>
                )
              )}

              {post.resolvedMediaUrl && post.media_type === "image" && (
                <img
                  src={post.resolvedMediaUrl}
                  alt="Post attachment"
                  className="mt-3 max-h-[460px] w-full rounded-xl object-cover"
                />
              )}

              {post.resolvedMediaUrl && post.media_type === "video" && (
                <div className="mt-3 space-y-1.5">
                  <video
                    src={post.resolvedMediaUrl}
                    controls
                    className="max-h-[460px] w-full rounded-xl bg-black"
                  />
                  <p className="text-right text-xs font-semibold text-slate-400">
                    👁 {post.viewCount.toLocaleString()} viewers
                  </p>
                </div>
              )}
            </div>

            {pickerPostId === post.id && (
              <div className="mx-3 mb-2 flex items-center justify-around rounded-full border border-cyan-500/40 bg-[#050914] px-2 py-1.5 shadow-xl">
                {REACTION_OPTIONS.map((item) => (
                  <button
                    key={item.type}
                    type="button"
                    onClick={() => handleSelectReaction(post, item.type)}
                    className="flex flex-col items-center rounded-full px-2 py-1 transition hover:scale-125"
                    title={item.label}
                  >
                    <span className="text-lg">{item.emoji}</span>
                    <span className="text-[10px] font-bold text-slate-300">
                      {item.label}
                    </span>
                  </button>
                ))}
              </div>
            )}

            <div className="grid grid-cols-4 border-t border-slate-800/80 px-2 py-1.5 text-xs font-semibold">
              <div className="flex items-center justify-center">
                <button
                  type="button"
                  onClick={() =>
                    handleSelectReaction(post, post.myReaction ?? "like")
                  }
                  className={`flex items-center gap-1 rounded-l-xl py-2 pl-2 pr-1 transition ${
                    activeReactionMeta
                      ? `${activeReactionMeta.activeColor} font-black`
                      : "text-white hover:text-slate-300"
                  }`}
                >
                  <span
                    className={
                      activeReactionMeta ? "" : "grayscale contrast-200"
                    }
                  >
                    {activeReactionMeta ? activeReactionMeta.emoji : "👍"}
                  </span>
                  <span>
                    {activeReactionMeta ? activeReactionMeta.label : "React"} (
                    {post.reactionCount})
                  </span>
                </button>
                <button
                  type="button"
                  aria-label="Choose reaction"
                  title="Choose reaction (Like, Love, Laugh, Care, Sad, Angry)"
                  onClick={() =>
                    setPickerPostId((prev) =>
                      prev === post.id ? null : post.id
                    )
                  }
                  className="rounded-r-xl px-1.5 py-2 text-[10px] text-slate-400 hover:text-cyan-300"
                >
                  ▾
                </button>
              </div>

              <button
                type="button"
                onClick={() =>
                  setOpenCommentsPostId((prev) =>
                    prev === post.id ? null : post.id
                  )
                }
                className="rounded-xl py-2 text-slate-300 transition hover:bg-slate-800/60"
              >
                Comment ({post.comments.length})
              </button>

              <button
                type="button"
                onClick={() =>
                  navigator.clipboard?.writeText(
                    `${window.location.origin}/social`
                  )
                }
                className="rounded-xl py-2 text-slate-300 transition hover:bg-slate-800/60"
              >
                Share
              </button>

              <button
                type="button"
                onClick={() => handleToggleSave(post)}
                className={`rounded-xl py-2 transition ${
                  post.savedByMe
                    ? "text-cyan-300"
                    : "text-slate-300 hover:bg-slate-800/60"
                }`}
              >
                {post.savedByMe ? "Saved" : "Save"}
              </button>
            </div>

            {openCommentsPostId === post.id && (
              <div className="border-t border-slate-800 bg-[#050914] p-3.5 space-y-2.5">
                {post.comments.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-xl bg-[#0b1628] px-3 py-2 text-xs"
                  >
                    <span className="font-bold text-cyan-300">
                      {c.authorName}:{" "}
                    </span>
                    <span className="text-slate-200">{c.content}</span>
                  </div>
                ))}

                <form
                  onSubmit={(e) => handleAddComment(e, post.id)}
                  className="flex gap-2"
                >
                  <input
                    type="text"
                    value={commentDrafts[post.id] ?? ""}
                    onChange={(e) =>
                      setCommentDrafts((prev) => ({
                        ...prev,
                        [post.id]: e.target.value,
                      }))
                    }
                    placeholder="Write a comment..."
                    className="h-9 flex-1 rounded-full border border-slate-700 bg-[#0b1628] px-3.5 text-xs text-white focus:border-cyan-500 focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="rounded-full bg-cyan-500 px-4 py-1.5 text-xs font-black text-[#050914]"
                  >
                    Send
                  </button>
                </form>
              </div>
            )}
          </article>
        );
      })}
    </div>
  );
}