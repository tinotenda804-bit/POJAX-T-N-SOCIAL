"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase";
import PojaxMobileShell from "@/components/pojax/PojaxMobileShell";
import AvatarCircle from "@/components/pojax/AvatarCircle";
import ConfirmDeleteModal from "@/components/pojax/ConfirmDeleteModal";

type FeedPost = {
  id: string;
  authorId: string;
  authorName: string;
  authorHandle: string;
  authorAvatarUrl: string | null;
  isPrivate: boolean;
  body: string;
  timeLabel: string;
  likesCount: number;
  commentsCount: number;
};

type SuggestedPerson = {
  userId: string;
  name: string;
  handle: string;
  avatarUrl: string | null;
};

export default function DashboardPage() {
  const [supabase] = useState(() => createClient());
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [people, setPeople] = useState<SuggestedPerson[]>([]);
  const [draftText, setDraftText] = useState("");
  const [composerOpen, setComposerOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function loadDashboard() {
      setLoading(true);
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!active) return;
        const authedId = user?.id ?? null;
        setCurrentUserId(authedId);

        const { data: profileRows } = await supabase
          .from("member_public_profiles")
          .select("*")
          .limit(40);

        const seenIds = new Set<string>();
        const profileMap = new Map<
          string,
          { name: string; handle: string; avatarUrl: string | null; isPrivate: boolean }
        >();
        const cleanPeople: SuggestedPerson[] = [];

        for (const row of profileRows || []) {
          const r = row as Record<string, unknown>;
          const uid = String(r.user_id || r.id || "").trim();
          if (!uid || seenIds.has(uid)) continue;
          seenIds.add(uid);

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

          const info = {
            name: isPrivate ? "Private Account" : realName,
            handle: isPrivate
              ? "@private"
              : rawUsername
              ? `@${rawUsername}`
              : "@user",
            avatarUrl: isPrivate ? null : rawAvatar,
            isPrivate,
          };
          profileMap.set(uid, info);

          if (uid !== authedId) {
            cleanPeople.push({
              userId: uid,
              name: info.name,
              handle: info.handle,
              avatarUrl: info.avatarUrl,
            });
          }
        }

        if (active) {
          setPeople(cleanPeople.slice(0, 6));
        }

        const { data: postRows } = await supabase
          .from("posts")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(30);

        if (!active || !Array.isArray(postRows)) return;

        const mappedPosts: FeedPost[] = postRows.map((row, idx) => {
          const r = row as Record<string, unknown>;
          const authorId = String(r.user_id || r.author_id || "");
          const prof = profileMap.get(authorId);
          const createdRaw = String(r.created_at || "");
          const timeLabel = createdRaw
            ? new Date(createdRaw).toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
              })
            : "Recently";

          return {
            id: String(r.id || `post-${idx}`),
            authorId,
            authorName: prof?.name || "User",
            authorHandle: prof?.handle || "@user",
            authorAvatarUrl: prof?.avatarUrl || null,
            isPrivate: Boolean(prof?.isPrivate),
            body: String(r.body || r.content || r.caption || ""),
            timeLabel,
            likesCount: Number(r.likes_count ?? 0),
            commentsCount: Number(r.comments_count ?? 0),
          };
        });

        if (active) {
          setPosts(mappedPosts);
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadDashboard();
    return () => {
      active = false;
    };
  }, [supabase]);

  const canPost = useMemo(
    () => Boolean(currentUserId && draftText.trim()),
    [currentUserId, draftText]
  );

  async function handleCreatePost(e: React.FormEvent) {
    e.preventDefault();
    if (!canPost || !currentUserId) return;

    const cleanBody = draftText.trim();
    const tempId = `local-post-${Date.now()}`;

    const optimistic: FeedPost = {
      id: tempId,
      authorId: currentUserId,
      authorName: "You",
      authorHandle: "@you",
      authorAvatarUrl: null,
      isPrivate: false,
      body: cleanBody,
      timeLabel: "Just now",
      likesCount: 0,
      commentsCount: 0,
    };

    setPosts((prev) => [optimistic, ...prev]);
    setDraftText("");
    setComposerOpen(false);

    const { data: inserted } = await supabase
      .from("posts")
      .insert({ user_id: currentUserId, body: cleanBody })
      .select("id")
      .single();

    if (inserted && typeof inserted.id === "string") {
      setPosts((prev) =>
        prev.map((p) => (p.id === tempId ? { ...p, id: inserted.id } : p))
      );
    }
  }

  async function handleConfirmDelete() {
    if (!pendingDeleteId) return;
    const targetId = pendingDeleteId;
    setPendingDeleteId(null);
    setPosts((prev) => prev.filter((p) => p.id !== targetId));

    if (!targetId.startsWith("local-post-")) {
      await supabase.from("posts").delete().eq("id", targetId);
    }
  }

  return (
    <PojaxMobileShell
      onCreateClick={() => setComposerOpen((prev) => !prev)}
      createLabel="+ Post"
    >
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="min-w-0 space-y-4 lg:col-span-8">
          <section className="space-y-3 rounded-2xl border border-slate-800 bg-[#0b1628] p-3.5 sm:p-4">
            <div className="flex items-center justify-between gap-2">
              <h1 className="text-base font-black text-white">
                Home <span className="text-[#06b6d4]">Feed</span>
              </h1>
              <button
                type="button"
                onClick={() => setComposerOpen((prev) => !prev)}
                className="rounded-full border border-slate-700 bg-[#050914] px-3 py-1.5 text-xs font-bold text-[#67e8f9] transition hover:border-[#06b6d4]"
              >
                {composerOpen ? "Hide Composer" : "What's on your mind?"}
              </button>
            </div>

            {composerOpen && (
              <form onSubmit={handleCreatePost} className="space-y-2.5 pt-1">
                <textarea
                  rows={3}
                  value={draftText}
                  onChange={(e) => setDraftText(e.target.value)}
                  placeholder="Share an update..."
                  className="w-full rounded-xl border border-slate-700 bg-[#050914] p-3 text-sm text-white placeholder-[#94a3b8] outline-none focus:border-[#06b6d4]"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="submit"
                    disabled={!canPost}
                    className="rounded-xl bg-[#06b6d4] px-4 py-2 text-xs font-black text-[#050914] transition hover:bg-[#67e8f9] disabled:opacity-40"
                  >
                    Publish
                  </button>
                </div>
              </form>
            )}
          </section>

          {loading ? (
            <section className="rounded-2xl border border-slate-800 bg-[#0b1628] p-6 text-center text-xs text-[#94a3b8]">
              Loading feed...
            </section>
          ) : posts.length === 0 ? (
            <section className="rounded-2xl border border-slate-800 bg-[#0b1628] p-6 text-center text-xs text-[#94a3b8]">
              No posts yet. Tap + Post to share the first update.
            </section>
          ) : (
            posts.map((post) => (
              <article
                key={post.id}
                className="space-y-3 rounded-2xl border border-slate-800 bg-[#0b1628] p-3.5 sm:p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <AvatarCircle
                      name={post.authorName}
                      avatarUrl={post.authorAvatarUrl}
                      sizeClassName="h-9 w-9"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-black text-white">
                        {post.authorName}
                      </p>
                      <p className="truncate text-[11px] text-[#94a3b8]">
                        {post.authorHandle}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-3 text-[11px] text-[#94a3b8]">
                    <span>{post.timeLabel}</span>
                    {currentUserId && post.authorId === currentUserId && (
                      <button
                        type="button"
                        onClick={() => setPendingDeleteId(post.id)}
                        className="rounded-lg border border-slate-700 bg-[#050914] px-2.5 py-1 text-xs font-bold text-rose-300 transition hover:border-rose-400"
                      >
                        Delete
                      </button>
                    )}
                  </div>
                </div>

                {post.body && (
                  <p className="whitespace-pre-wrap break-words text-sm text-slate-100">
                    {post.body}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-2.5 text-xs text-slate-300">
                  <span>Like ({post.likesCount})</span>
                  <span>Comment ({post.commentsCount})</span>
                  <Link
                    href="/messages"
                    className="font-bold text-[#06b6d4] hover:underline"
                  >
                    Message
                  </Link>
                </div>
              </article>
            ))
          )}
        </div>

        <aside className="min-w-0 space-y-3 rounded-2xl border border-slate-800 bg-[#0b1628] p-3.5 sm:p-4 lg:col-span-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-black uppercase tracking-wider text-white">
              People on POJAX
            </h2>
            <Link
              href="/explore"
              className="text-xs font-bold text-[#06b6d4] hover:underline"
            >
              See all
            </Link>
          </div>

          <div className="space-y-2">
            {people.map((person) => (
              <div
                key={person.userId}
                className="flex items-center justify-between gap-3 rounded-xl bg-[#050914] px-3 py-2"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <AvatarCircle
                    name={person.name}
                    avatarUrl={person.avatarUrl}
                    sizeClassName="h-8 w-8"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-white">
                      {person.name}
                    </p>
                    <p className="truncate text-[11px] text-[#94a3b8]">
                      {person.handle}
                    </p>
                  </div>
                </div>

                <Link
                  href="/messages"
                  className="shrink-0 rounded-lg bg-[#06b6d4] px-2.5 py-1 text-[11px] font-black text-[#050914] transition hover:bg-[#67e8f9]"
                >
                  Chat
                </Link>
              </div>
            ))}
          </div>
        </aside>
      </div>

      <ConfirmDeleteModal
        open={Boolean(pendingDeleteId)}
        itemLabel="Delete this post?"
        onConfirmYes={() => void handleConfirmDelete()}
        onCancelNo={() => setPendingDeleteId(null)}
      />
    </PojaxMobileShell>
  );
}