"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";

const FOLLOW_LIST_KEY = "pojax_followed_handles";

export default function FollowingPage() {
  const [handles, setHandles] = useState<string[]>([]);
  const [inputHandle, setInputHandle] = useState("");

  useEffect(() => {
    try {
      const raw = localStorage.getItem(FOLLOW_LIST_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as string[];
        if (Array.isArray(parsed)) {
          setHandles(parsed);
        }
      }
    } catch {
      setHandles([]);
    }
  }, []);

  function saveHandles(next: string[]) {
    setHandles(next);
    try {
      localStorage.setItem(FOLLOW_LIST_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }

  function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = inputHandle.trim().replace(/^@+/, "");
    if (!cleaned) return;
    if (!handles.includes(cleaned)) {
      saveHandles([cleaned, ...handles]);
    }
    setInputHandle("");
  }

  function handleUnfollow(target: string) {
    saveHandles(handles.filter((h) => h !== target));
  }

  return (
    <main className="min-h-screen bg-[#050914] px-4 py-8 text-white">
      <div className="mx-auto max-w-2xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-[#0b1628] p-4">
          <div>
            <h1 className="text-xl font-black tracking-tight text-white">
              FOLLOWING <span className="text-[#06b6d4]">LIST</span>
            </h1>
            <p className="text-xs text-slate-400">
              Track creator handles you follow and jump straight to their profiles.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/explore"
              className="rounded-full bg-[#06b6d4] px-4 py-1.5 text-xs font-black text-[#050914] hover:bg-[#67e8f9]"
            >
              Explore
            </Link>
            <Link
              href="/reels"
              className="rounded-full border border-slate-700 bg-[#050914] px-4 py-1.5 text-xs font-bold text-slate-200 hover:border-[#06b6d4]"
            >
              Reels
            </Link>
          </div>
        </header>

        <form
          onSubmit={handleAdd}
          className="flex flex-col gap-2 rounded-2xl border border-slate-800 bg-[#0b1628] p-4 sm:flex-row"
        >
          <input
            type="text"
            value={inputHandle}
            onChange={(e) => setInputHandle(e.target.value)}
            placeholder="Enter creator name or user ID..."
            className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-[#050914] px-4 py-2.5 text-sm text-white placeholder-slate-400 outline-none focus:border-[#06b6d4]"
          />
          <button
            type="submit"
            className="rounded-xl bg-[#06b6d4] px-5 py-2.5 text-xs font-black text-[#050914] transition hover:bg-[#67e8f9]"
          >
            Follow
          </button>
        </form>

        <section className="space-y-3">
          <h2 className="text-sm font-bold text-slate-300">
            Following ({handles.length})
          </h2>

          {handles.length === 0 ? (
            <div className="rounded-2xl border border-slate-800 bg-[#0b1628] p-6 text-center text-sm text-slate-400">
              You are not following anyone in this list yet. Add a creator above.
            </div>
          ) : (
            handles.map((handle) => (
              <div
                key={handle}
                className="flex items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-[#0b1628] p-4"
              >
                <div>
                  <p className="text-sm font-bold text-white">@{handle}</p>
                  <p className="text-xs text-slate-400">POJAX Creator</p>
                </div>
                <div className="flex items-center gap-2">
                  <Link
                    href={`/member/${encodeURIComponent(handle)}`}
                    className="rounded-lg bg-[#06b6d4]/15 px-3 py-1.5 text-xs font-bold text-[#06b6d4] hover:bg-[#06b6d4]/25"
                  >
                    Profile
                  </Link>
                  <button
                    type="button"
                    onClick={() => handleUnfollow(handle)}
                    className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-bold text-slate-300 hover:border-rose-400 hover:text-rose-300"
                  >
                    Unfollow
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