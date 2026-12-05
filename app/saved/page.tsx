"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";

type SavedEntry = {
  id: string;
  label: string;
  savedAt: string;
};

const STORAGE_KEY = "pojax_saved_items";

export default function SavedPage() {
  const [items, setItems] = useState<SavedEntry[]>([]);
  const [newLabel, setNewLabel] = useState("");

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as SavedEntry[];
        if (Array.isArray(parsed)) {
          setItems(parsed);
        }
      }
    } catch {
      setItems([]);
    }
  }, []);

  function persist(next: SavedEntry[]) {
    setItems(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }

  function handleAddBookmark(e: React.FormEvent) {
    e.preventDefault();
    const clean = newLabel.trim();
    if (!clean) return;
    const entry: SavedEntry = {
      id: `${Date.now()}`,
      label: clean,
      savedAt: new Date().toLocaleDateString(),
    };
    persist([entry, ...items]);
    setNewLabel("");
  }

  function handleRemove(id: string) {
    persist(items.filter((item) => item.id !== id));
  }

  function handleClearAll() {
    persist([]);
  }

  return (
    <main className="min-h-screen bg-[#050914] px-4 py-8 text-white">
      <div className="mx-auto max-w-2xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-[#0b1628] p-4">
          <div>
            <h1 className="text-xl font-black tracking-tight text-white">
              SAVED <span className="text-[#06b6d4]">ITEMS</span>
            </h1>
            <p className="text-xs text-slate-400">
              Keep quick video notes or bookmarks in your browser storage.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/reels"
              className="rounded-full bg-[#06b6d4] px-4 py-1.5 text-xs font-black text-[#050914] hover:bg-[#67e8f9]"
            >
              Go to Reels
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
          onSubmit={handleAddBookmark}
          className="flex flex-col gap-2 rounded-2xl border border-slate-800 bg-[#0b1628] p-4 sm:flex-row"
        >
          <input
            type="text"
            value={newLabel}
            onChange={(e) => setNewLabel(e.target.value)}
            placeholder="Save a video title or reminder..."
            className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-[#050914] px-4 py-2.5 text-sm text-white placeholder-slate-400 outline-none focus:border-[#06b6d4]"
          />
          <button
            type="submit"
            className="rounded-xl bg-[#06b6d4] px-5 py-2.5 text-xs font-black text-[#050914] transition hover:bg-[#67e8f9]"
          >
            Save Item
          </button>
        </form>

        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-300">
              Saved ({items.length})
            </h2>
            {items.length > 0 && (
              <button
                type="button"
                onClick={handleClearAll}
                className="text-xs font-bold text-rose-400 hover:underline"
              >
                Clear All
              </button>
            )}
          </div>

          {items.length === 0 ? (
            <div className="rounded-2xl border border-slate-800 bg-[#0b1628] p-6 text-center text-sm text-slate-400">
              No saved items yet. Add one above or head to{" "}
              <Link href="/reels" className="font-bold text-[#06b6d4] underline">
                Reels
              </Link>
              .
            </div>
          ) : (
            items.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-[#0b1628] p-4"
              >
                <div>
                  <p className="text-sm font-semibold text-white">{item.label}</p>
                  <p className="text-xs text-slate-400">Saved {item.savedAt}</p>
                </div>
                <button
                  type="button"
                  onClick={() => handleRemove(item.id)}
                  className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-bold text-slate-300 hover:border-rose-400 hover:text-rose-300"
                >
                  Remove
                </button>
              </div>
            ))
          )}
        </section>
      </div>
    </main>
  );
}