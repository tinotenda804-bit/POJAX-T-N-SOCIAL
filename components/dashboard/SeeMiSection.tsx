"use client";

import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase";

export type SeeMiReaction = {
  id: string;
  userId: string;
  userName: string;
  type: "love" | "like";
  createdAt: string;
};

export type SeeMiComment = {
  id: string;
  userId: string;
  userName: string;
  text: string;
  createdAt: string;
};

export type SeeMiViewer = {
  userId: string;
  userName: string;
  viewedAt: string;
};

export type SeeMiStory = {
  id: string;
  authorId: string;
  authorName: string;
  authorAvatar: string | null;
  mediaType: "text" | "image" | "video";
  mediaUrl: string | null;
  textContent: string | null;
  bgClass: string;
  createdAt: string;
  expiresAt: string;
  viewers: SeeMiViewer[];
  reactions: SeeMiReaction[];
  comments: SeeMiComment[];
};

type SeeMiSectionProps = {
  currentUserId: string;
  currentUserName: string;
  currentUserAvatar: string | null;
  onStatusReplyToMessages: (payload: {
    recipientId: string;
    recipientName: string;
    statusPreviewText: string;
    statusMediaType: "text" | "image" | "video";
    statusMediaUrl: string | null;
    replyText: string;
  }) => void;
};

const STORAGE_KEY = "pojax_seemi_statuses_v1";
const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

const STATUS_BG_OPTIONS = [
  { id: "cyan", className: "bg-gradient-to-br from-cyan-600 to-blue-900" },
  { id: "rose", className: "bg-gradient-to-br from-rose-600 to-red-900" },
  { id: "emerald", className: "bg-gradient-to-br from-emerald-600 to-teal-900" },
  { id: "amber", className: "bg-gradient-to-br from-amber-500 to-orange-800" },
];

export default function SeeMiSection({
  currentUserId,
  currentUserName,
  currentUserAvatar,
  onStatusReplyToMessages,
}: SeeMiSectionProps) {
  const [stories, setStories] = useState<SeeMiStory[]>([]);
  const [mutualIds, setMutualIds] = useState<Set<string>>(new Set());
  const [createOpen, setCreateOpen] = useState(false);
  const [activeStoryId, setActiveStoryId] = useState<string | null>(null);

  // Create status states
  const [newType, setNewType] = useState<"text" | "image" | "video">("text");
  const [newText, setNewText] = useState("");
  const [newBgClass, setNewBgClass] = useState(STATUS_BG_OPTIONS[0].className);
  const [newMediaDataUrl, setNewMediaDataUrl] = useState<string | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);

  // Viewer reply state
  const [replyInput, setReplyInput] = useState("");
  const [replySentBanner, setReplySentBanner] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Load mutual follow-backs from Supabase & prune expired 24h statuses
  useEffect(() => {
    const supabase = createClient();

    async function loadMutualConnections() {
      const [{ data: following }, { data: followers }] = await Promise.all([
        supabase
          .from("member_follows")
          .select("following_id")
          .eq("follower_id", currentUserId),
        supabase
          .from("member_follows")
          .select("follower_id")
          .eq("following_id", currentUserId),
      ]);

      const followingSet = new Set(
        (following ?? []).map((r) => r.following_id)
      );
      const mutual = new Set<string>();
      (followers ?? []).forEach((r) => {
        if (followingSet.has(r.follower_id)) {
          mutual.add(r.follower_id);
        }
      });
      setMutualIds(mutual);
    }

    loadMutualConnections();

    // Load active (<24h) statuses and send expiry notice if any expired
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed: SeeMiStory[] = JSON.parse(raw);
        const now = Date.now();
        const valid: SeeMiStory[] = [];
        let expiredMineCount = 0;

        for (const item of parsed) {
          if (new Date(item.expiresAt).getTime() > now) {
            valid.push(item);
          } else if (item.authorId === currentUserId) {
            expiredMineCount += 1;
          }
        }

        setStories(valid);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(valid));

        if (expiredMineCount > 0) {
          supabase.from("member_notifications").insert({
            recipient_id: currentUserId,
            actor_id: currentUserId,
            notification_type: "seemi_expired",
            message: "Your SEE MI status has expired after 24 hours.",
            is_read: false,
          });
        }
      }
    } catch {
      // Ignore storage parse issues
    }
  }, [currentUserId]);

  function persistStories(next: SeeMiStory[]) {
    setStories(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota errors
    }
  }

  function handleMediaPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    setCreateError(null);
    if (!file) return;

    if (newType === "image" && !file.type.startsWith("image/")) {
      setCreateError("Please select a valid image file.");
      return;
    }
    if (newType === "video" && !file.type.startsWith("video/")) {
      setCreateError("Please select a valid video file.");
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setNewMediaDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  }

  function handlePublishStatus(e: React.FormEvent) {
    e.preventDefault();
    setCreateError(null);

    if (newType === "text" && !newText.trim()) {
      setCreateError("Write something for your SEE MI status.");
      return;
    }
    if ((newType === "image" || newType === "video") && !newMediaDataUrl) {
      setCreateError(`Choose a ${newType} for your SEE MI status.`);
      return;
    }

    const now = new Date();
    const expires = new Date(now.getTime() + TWENTY_FOUR_HOURS_MS);

    const created: SeeMiStory = {
      id: `seemi-${Date.now()}`,
      authorId: currentUserId,
      authorName: currentUserName,
      authorAvatar: currentUserAvatar,
      mediaType: newType,
      mediaUrl: newType === "text" ? null : newMediaDataUrl,
      textContent: newText.trim() || null,
      bgClass: newBgClass,
      createdAt: now.toISOString(),
      expiresAt: expires.toISOString(),
      viewers: [],
      reactions: [],
      comments: [],
    };

    persistStories([created, ...stories]);
    setNewText("");
    setNewMediaDataUrl(null);
    setCreateOpen(false);
  }

  function handleOpenStory(story: SeeMiStory) {
    setActiveStoryId(story.id);
    setReplyInput("");
    setReplySentBanner(null);

    // Record view if not owner and not yet recorded
    if (
      story.authorId !== currentUserId &&
      !story.viewers.some((v) => v.userId === currentUserId)
    ) {
      const updated = stories.map((s) =>
        s.id === story.id
          ? {
              ...s,
              viewers: [
                ...s.viewers,
                {
                  userId: currentUserId,
                  userName: currentUserName,
                  viewedAt: new Date().toISOString(),
                },
              ],
            }
          : s
      );
      persistStories(updated);
    }
  }

  function handleDeleteMyStory(storyId: string) {
    const filtered = stories.filter((s) => s.id !== storyId);
    persistStories(filtered);
    setActiveStoryId(null);
  }

  function handleReactToStory(story: SeeMiStory, type: "love" | "like") {
    const updated = stories.map((s) => {
      if (s.id !== story.id) return s;
      const withoutMe = s.reactions.filter((r) => r.userId !== currentUserId);
      return {
        ...s,
        reactions: [
          ...withoutMe,
          {
            id: `react-${Date.now()}`,
            userId: currentUserId,
            userName: currentUserName,
            type,
            createdAt: new Date().toISOString(),
          },
        ],
      };
    });
    persistStories(updated);
    setReplySentBanner(
      type === "love"
        ? "Sent ❤️ Love reaction privately to status owner."
        : "Sent 👍 Like reaction privately to status owner."
    );
  }

  function handleSendStatusCommentToMessages(
    e: React.FormEvent,
    story: SeeMiStory
  ) {
    e.preventDefault();
    const trimmed = replyInput.trim();
    if (!trimmed) return;

    const updated = stories.map((s) =>
      s.id === story.id
        ? {
            ...s,
            comments: [
              ...s.comments,
              {
                id: `cmt-${Date.now()}`,
                userId: currentUserId,
                userName: currentUserName,
                text: trimmed,
                createdAt: new Date().toISOString(),
              },
            ],
          }
        : s
    );
    persistStories(updated);

    onStatusReplyToMessages({
      recipientId: story.authorId,
      recipientName: story.authorName,
      statusPreviewText: story.textContent || `${story.mediaType.toUpperCase()} status`,
      statusMediaType: story.mediaType,
      statusMediaUrl: story.mediaUrl,
      replyText: trimmed,
    });

    setReplyInput("");
    setReplySentBanner(
      `Reply sent to ${story.authorName}'s Messages with status thumbnail.`
    );
  }

  const myStories = stories.filter((s) => s.authorId === currentUserId);
  const latestMyStory = myStories[0] ?? null;

  // Mutual follow-backs only: unseen statuses first, viewed statuses at the end
  const mutualStories = stories.filter(
    (s) => s.authorId !== currentUserId && mutualIds.has(s.authorId)
  );
  const unseenMutual = mutualStories.filter(
    (s) => !s.viewers.some((v) => v.userId === currentUserId)
  );
  const viewedMutual = mutualStories.filter((s) =>
    s.viewers.some((v) => v.userId === currentUserId)
  );
  const orderedFriendStories = [...unseenMutual, ...viewedMutual];

  const activeStory = stories.find((s) => s.id === activeStoryId) ?? null;

  return (
    <section
      id="see-mi"
      aria-labelledby="seemi-heading"
      className="rounded-2xl border border-slate-800 bg-[#0b1628] p-4"
    >
      <div className="mb-3 flex items-center justify-between">
        <div>
          <h2 id="seemi-heading" className="text-sm font-black tracking-wide text-white">
            SEE MI
          </h2>
          <p className="text-[11px] text-slate-400">
            24-hour status · Mutual friends only
          </p>
        </div>

        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="rounded-full border border-cyan-500/40 bg-[#050914] px-3 py-1 text-xs font-bold text-cyan-300 transition hover:bg-cyan-500/15"
        >
          + Add SEE MI
        </button>
      </div>

      {/* Horizontal Row of Circular Member Statuses */}
      <div className="flex items-start gap-3.5 overflow-x-auto pb-1">
        {/* First Circle: My SEE MI */}
        <div className="flex w-20 shrink-0 flex-col items-center gap-1.5">
          <button
            type="button"
            onClick={() =>
              latestMyStory ? handleOpenStory(latestMyStory) : setCreateOpen(true)
            }
            className={`relative flex h-16 w-16 items-center justify-center rounded-full border-[3px] bg-[#050914] transition ${
              latestMyStory ? "border-[#06b6d4]" : "border-slate-600"
            }`}
          >
            {currentUserAvatar ? (
              <img
                src={currentUserAvatar}
                alt="SEE MI"
                className="h-14 w-14 rounded-full object-cover"
              />
            ) : (
              <span className="text-base font-black text-cyan-300">
                {currentUserName.charAt(0).toUpperCase()}
              </span>
            )}
            <span
              onClick={(e) => {
                e.stopPropagation();
                setCreateOpen(true);
              }}
              title="Add new SEE MI status"
              className="absolute -bottom-0.5 -right-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-cyan-500 text-xs font-black text-[#050914] hover:bg-cyan-300"
            >
              +
            </span>
          </button>
          <span className="w-full truncate text-center text-xs font-bold text-white">
            SEE MI
          </span>
          {latestMyStory && (
            <span className="text-[10px] text-cyan-400">
              {latestMyStory.viewers.length} views
            </span>
          )}
        </div>

        {/* Mutual Friends' Circles (Blue Ring = Unseen, Cream-White Ring = Viewed) */}
        {orderedFriendStories.length === 0 ? (
          <div className="flex min-h-16 flex-1 items-center rounded-xl border border-dashed border-slate-700 bg-[#050914]/60 px-4 py-3">
            <p className="text-xs leading-relaxed text-slate-400">
              Unseen SEE MI statuses from people who follow you and you follow
              back appear here. Blue ring = unseen · Cream-white ring = viewed.
            </p>
          </div>
        ) : (
          orderedFriendStories.map((story) => {
            const isViewed = story.viewers.some(
              (v) => v.userId === currentUserId
            );

            return (
              <button
                key={story.id}
                type="button"
                onClick={() => handleOpenStory(story)}
                className="flex w-20 shrink-0 flex-col items-center gap-1.5"
              >
                <div
                  className={`flex h-16 w-16 items-center justify-center rounded-full border-[3px] bg-[#050914] ${
                    isViewed ? "border-[#fef3c7]" : "border-[#06b6d4]"
                  }`}
                >
                  {story.authorAvatar ? (
                    <img
                      src={story.authorAvatar}
                      alt={story.authorName}
                      className="h-14 w-14 rounded-full object-cover"
                    />
                  ) : (
                    <span className="text-base font-black text-white">
                      {story.authorName.charAt(0).toUpperCase()}
                    </span>
                  )}
                </div>
                <span className="w-full truncate text-center text-xs font-semibold text-slate-200">
                  {story.authorName}
                </span>
              </button>
            );
          })
        )}
      </div>

      {/* Create SEE MI Modal */}
      {createOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm"
        >
          <form
            onSubmit={handlePublishStatus}
            className="w-full max-w-md rounded-2xl border border-cyan-500/40 bg-[#0b1628] p-5 text-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-base font-black">Add to SEE MI (24 Hours)</h3>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs text-slate-300"
              >
                Close
              </button>
            </div>

            <div className="mt-3 grid grid-cols-3 gap-2">
              {(["text", "image", "video"] as const).map((type) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => {
                    setNewType(type);
                    setNewMediaDataUrl(null);
                    setCreateError(null);
                  }}
                  className={`rounded-xl border py-2 text-xs font-bold capitalize ${
                    newType === type
                      ? "border-cyan-400 bg-cyan-500/20 text-cyan-200"
                      : "border-slate-700 bg-[#050914] text-slate-400"
                  }`}
                >
                  {type}
                </button>
              ))}
            </div>

            {newType === "text" ? (
              <div className="mt-3 space-y-2.5">
                <div
                  className={`flex min-h-36 items-center justify-center rounded-2xl p-4 ${newBgClass}`}
                >
                  <textarea
                    rows={3}
                    value={newText}
                    onChange={(e) => setNewText(e.target.value)}
                    placeholder="Type your 24-hour SEE MI update..."
                    className="w-full resize-none bg-transparent text-center text-base font-bold text-white placeholder-white/70 focus:outline-none"
                  />
                </div>
                <div className="flex gap-2">
                  {STATUS_BG_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setNewBgClass(opt.className)}
                      className={`h-7 w-7 rounded-full border-2 ${opt.className} ${
                        newBgClass === opt.className
                          ? "border-white"
                          : "border-slate-700"
                      }`}
                    />
                  ))}
                </div>
              </div>
            ) : (
              <div className="mt-3 space-y-2.5">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full rounded-xl border border-dashed border-cyan-500/40 bg-[#050914] py-4 text-xs font-bold text-cyan-300"
                >
                  {newMediaDataUrl
                    ? "Change selected file"
                    : `Select ${newType} for SEE MI`}
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept={newType === "image" ? "image/*" : "video/*"}
                  onChange={handleMediaPick}
                  className="hidden"
                />
                {newMediaDataUrl && newType === "image" && (
                  <img
                    src={newMediaDataUrl}
                    alt="SEE MI preview"
                    className="max-h-52 w-full rounded-xl object-cover"
                  />
                )}
                {newMediaDataUrl && newType === "video" && (
                  <video
                    src={newMediaDataUrl}
                    controls
                    className="max-h-52 w-full rounded-xl bg-black"
                  />
                )}
                <input
                  type="text"
                  value={newText}
                  onChange={(e) => setNewText(e.target.value)}
                  placeholder="Optional caption..."
                  className="w-full rounded-xl border border-slate-700 bg-[#050914] px-3 py-2 text-xs text-white"
                />
              </div>
            )}

            {createError && (
              <p className="mt-2.5 text-xs font-semibold text-rose-300">
                {createError}
              </p>
            )}

            <div className="mt-4 flex justify-end gap-2">
              <button
                type="submit"
                className="rounded-full bg-cyan-500 px-5 py-2 text-xs font-black text-[#050914] hover:bg-cyan-300"
              >
                Share SEE MI (24h)
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Full-Screen SEE MI Status Viewer */}
      {activeStory && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-3 backdrop-blur-md"
        >
          <div className="w-full max-w-md overflow-hidden rounded-2xl border border-cyan-500/40 bg-[#0b1628] text-white shadow-2xl">
            {/* Top Bar */}
            <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
              <div>
                <p className="text-sm font-bold">{activeStory.authorName}</p>
                <p className="text-[11px] text-slate-400">
                  Expires{" "}
                  {new Date(activeStory.expiresAt).toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {activeStory.authorId === currentUserId && (
                  <button
                    type="button"
                    onClick={() => handleDeleteMyStory(activeStory.id)}
                    className="rounded-lg border border-rose-500/40 bg-rose-950/40 px-2.5 py-1 text-xs font-bold text-rose-300 hover:bg-rose-950"
                  >
                    Delete
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setActiveStoryId(null)}
                  className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs font-bold text-slate-200"
                >
                  Close
                </button>
              </div>
            </div>

            {/* Status Content */}
            <div className="p-4">
              {activeStory.mediaType === "text" && (
                <div
                  className={`flex min-h-60 items-center justify-center rounded-2xl p-6 text-center text-lg font-bold ${activeStory.bgClass}`}
                >
                  {activeStory.textContent}
                </div>
              )}

              {activeStory.mediaType === "image" && activeStory.mediaUrl && (
                <div className="space-y-2">
                  <img
                    src={activeStory.mediaUrl}
                    alt="SEE MI status"
                    className="max-h-80 w-full rounded-2xl object-contain bg-black"
                  />
                  {activeStory.textContent && (
                    <p className="text-center text-sm text-slate-200">
                      {activeStory.textContent}
                    </p>
                  )}
                </div>
              )}

              {activeStory.mediaType === "video" && activeStory.mediaUrl && (
                <div className="space-y-2">
                  <video
                    src={activeStory.mediaUrl}
                    controls
                    autoPlay
                    className="max-h-80 w-full rounded-2xl bg-black"
                  />
                  {activeStory.textContent && (
                    <p className="text-center text-sm text-slate-200">
                      {activeStory.textContent}
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Owner-Only Viewers, Love/Like Reactions & Private Comments */}
            {activeStory.authorId === currentUserId ? (
              <div className="border-t border-slate-800 bg-[#050914] p-4 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-cyan-300">
                    👁 Viewed by {activeStory.viewers.length} people
                  </span>
                  <span className="text-slate-400">
                    ❤️{" "}
                    {
                      activeStory.reactions.filter((r) => r.type === "love")
                        .length
                    }{" "}
                    · 👍{" "}
                    {
                      activeStory.reactions.filter((r) => r.type === "like")
                        .length
                    }
                  </span>
                </div>

                {activeStory.viewers.length > 0 && (
                  <p className="text-xs text-slate-300">
                    Viewers:{" "}
                    {activeStory.viewers.map((v) => v.userName).join(", ")}
                  </p>
                )}

                {activeStory.comments.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-bold uppercase text-slate-400">
                      Private Replies (Only visible to you)
                    </p>
                    {activeStory.comments.map((c) => (
                      <div
                        key={c.id}
                        className="rounded-lg bg-[#0b1628] px-3 py-1.5 text-xs"
                      >
                        <span className="font-bold text-cyan-300">
                          {c.userName}:{" "}
                        </span>
                        <span>{c.text}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              /* Friend Viewer: Only Love ❤️ or Like 👍 + Comment sent straight to Messages with status thumbnail */
              <div className="border-t border-slate-800 bg-[#050914] p-4 space-y-2.5">
                {replySentBanner && (
                  <p className="rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-3 py-1.5 text-xs text-cyan-200">
                    {replySentBanner}
                  </p>
                )}

                <form
                  onSubmit={(e) =>
                    handleSendStatusCommentToMessages(e, activeStory)
                  }
                  className="flex items-center gap-2"
                >
                  <button
                    type="button"
                    onClick={() => handleReactToStory(activeStory, "love")}
                    title="React with Love"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-700 bg-[#0b1628] text-base hover:border-rose-400"
                  >
                    ❤️
                  </button>
                  <button
                    type="button"
                    onClick={() => handleReactToStory(activeStory, "like")}
                    title="React with Like"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-700 bg-[#0b1628] text-base hover:border-cyan-400"
                  >
                    👍
                  </button>
                  <input
                    type="text"
                    value={replyInput}
                    onChange={(e) => setReplyInput(e.target.value)}
                    placeholder={`Reply to ${activeStory.authorName} via Messages...`}
                    className="h-9 flex-1 rounded-full border border-slate-700 bg-[#0b1628] px-3.5 text-xs text-white placeholder-slate-400 focus:border-cyan-500 focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="rounded-full bg-cyan-500 px-3.5 py-2 text-xs font-black text-[#050914]"
                  >
                    Send
                  </button>
                </form>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}