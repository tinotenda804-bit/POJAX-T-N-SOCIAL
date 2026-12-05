"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";

type BookmarkItem = {
  id: string;
  title: string;
  targetPath: string;
};

const BOOKMARKS_KEY = "pojax_quick_bookmarks";

const STARTER_BOOKMARKS: BookmarkItem[] = [
  { id: "b-hub", title: "POJAX Social Hub", targetPath: "/hub" },
  { id: "b-explore", title: "Explore Feed", targetPath: "/explore" },
  { id: "b-saved", title: "Saved Items", targetPath: "/saved" },
];

export default function BookmarksPage() {
  const [bookmarks, setBookmarks] = useState<BookmarkItem[]>([]);
  const [title, setTitle] = useState("");
  const [targetPath, setTargetPath] = useState("/explore");

  useEffect(() => {
    try {
      const raw = localStorage.getItem(BOOKMARKS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as BookmarkItem[];
        if (Array.isArray(parsed)) {
          setBookmarks(parsed);
          return;
        }
      }
    } catch {
      // Fall back to starter bookmarks
    }
    setBookmarks(STARTER_BOOKMARKS);
  }, []);

  function persist(next: BookmarkItem[]) {
    setBookmarks(next);
    try {
      localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
  }

  function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    const cleanTitle = title.trim();
    const rawPath = targetPath.trim() || "/";
    const normalizedPath = rawPath.startsWith("/") ? rawPath : `/${rawPath}`;
    if (!cleanTitle) return;

    const item: BookmarkItem = {
      id: `${Date.now()}`,
      title: cleanTitle,
      targetPath: normalizedPath,
    };
    persist([item, ...bookmarks]);
    setTitle("");
    setTargetPath("/explore");
  }

  function handleRemove(id: string) {
    persist(bookmarks.filter((item) => item.id !== id));
  }

  return (
    <main className="min-h-screen bg-[#050914] px-4 py-8 text-white">
      <div className="mx-auto max-w-2xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-[#0b1628] p-4">
          <div>
            <h1 className="text-xl font-black tracking-tight text-white">
              QUICK <span className="text-[#06b6d4]">BOOKMARKS</span>
            </h1>
            <p className="text-xs text-slate-400">
              Pin your favorite POJAX SOCIAL routes for instant access.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/hub"
              className="rounded-full bg-[#06b6d4] px-4 py-1.5 text-xs font-black text-[#050914] hover:bg-[#67e8f9]"
            >
              Social Hub
            </Link>
            <Link
              href="/explore"
              className="rounded-full border border-slate-700 bg-[#050914] px-4 py-1.5 text-xs font-bold text-slate-200 hover:border-[#06b6d4]"
            >
              Explore
            </Link>
          </div>
        </header>

        <form
          onSubmit={handleAdd}
          className="space-y-3 rounded-2xl border border-slate-800 bg-[#0b1628] p-4"
        >
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Bookmark label (e.g. Weekend Reels)"
            className="w-full rounded-xl border border-slate-700 bg-[#050914] px-4 py-2.5 text-sm text-white placeholder-slate-400 outline-none focus:border-[#06b6d4]"
          />
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              value={targetPath}
              onChange={(e) => setTargetPath(e.target.value)}
              placeholder="/reels or /groups"
              className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-[#050914] px-4 py-2.5 text-sm text-white placeholder-slate-400 outline-none focus:border-[#06b6d4]"
            />
            <button
              type="submit"
              className="rounded-xl bg-[#06b6d4] px-5 py-2.5 text-xs font-black text-[#050914] transition hover:bg-[#67e8f9]"
            >
              Pin Link
            </button>
          </div>
        </form>

        <section className="space-y-3">
          <h2 className="text-sm font-bold text-slate-300">
            Pinned ({bookmarks.length})
          </h2>

          {bookmarks.length === 0 ? (
            <div className="rounded-2xl border border-slate-800 bg-[#0b1628] p-6 text-center text-sm text-slate-400">
              No bookmarks pinned yet. Add one above.
            </div>
          ) : (
            bookmarks.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-[#0b1628] p-4"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-white">
                    {item.title}
                  </p>
                  <p className="truncate font-mono text-xs text-[#06b6d4]">
                    {item.targetPath}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Link
                    href={item.targetPath}
                    className="rounded-lg bg-[#06b6d4] px-3 py-1.5 text-xs font-black text-[#050914] hover:bg-[#67e8f9]"
                  >
                    Visit
                  </Link>
                  <button
                    type="button"
                    onClick={() => handleRemove(item.id)}
                    className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-bold text-slate-300 hover:border-rose-400 hover:text-rose-300"
                  >
                    Remove
                  </button>
                </div>
              </div>
            ))
          )}
        </section>
      </div>
    </main>
  );
}