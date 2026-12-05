"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";

type DraftEntry = {
  id: string;
  format: "Reel" | "Post";
  caption: string;
  createdAt: string;
};

const DRAFTS_KEY = "pojax_studio_drafts";

export default function CreateDraftStudioPage() {
  const [drafts, setDrafts] = useState<DraftEntry[]>([]);
  const [format, setFormat] = useState<"Reel" | "Post">("Reel");
  const [caption, setCaption] = useState("");

  useEffect(() => {
    try {
      const raw = localStorage.getItem(DRAFTS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as DraftEntry[];
        if (Array.isArray(parsed)) {
          setDrafts(parsed);
        }
      }
    } catch {
      setDrafts([]);
    }
  }, []);

  function saveDrafts(next: DraftEntry[]) {
    setDrafts(next);
    try {
      localStorage.setItem(DRAFTS_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
  }

  function handleSaveDraft(e: React.FormEvent) {
    e.preventDefault();
    const clean = caption.trim();
    if (!clean) return;
    const entry: DraftEntry = {
      id: `${Date.now()}`,
      format,
      caption: clean,
      createdAt: new Date().toLocaleDateString(),
    };
    saveDrafts([entry, ...drafts]);
    setCaption("");
  }

  function handleDeleteDraft(id: string) {
    saveDrafts(drafts.filter((d) => d.id !== id));
  }

  return (
    <main className="min-h-screen bg-[#050914] px-4 py-8 text-white">
      <div className="mx-auto max-w-2xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-[#0b1628] p-4">
          <div>
            <h1 className="text-xl font-black tracking-tight text-white">
              POJAX <span className="text-[#06b6d4]">DRAFT STUDIO</span>
            </h1>
            <p className="text-xs text-slate-400">
              Write captions and ideas ahead of time, then head to Reels to publish.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/reels"
              className="rounded-full bg-[#06b6d4] px-4 py-1.5 text-xs font-black text-[#050914] hover:bg-[#67e8f9]"
            >
              Open Reels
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
          onSubmit={handleSaveDraft}
          className="space-y-4 rounded-2xl border border-slate-800 bg-[#0b1628] p-5"
        >
          <div className="flex items-center gap-2">
            {(["Reel", "Post"] as const).map((typeOption) => (
              <button
                key={typeOption}
                type="button"
                onClick={() => setFormat(typeOption)}
                className={`rounded-full px-4 py-1.5 text-xs font-bold ${
                  format === typeOption
                    ? "bg-[#06b6d4] text-[#050914]"
                    : "bg-[#050914] text-slate-300"
                }`}
              >
                {typeOption} Draft
              </button>
            ))}
          </div>

          <textarea
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            rows={4}
            maxLength={2200}
            placeholder="Write your caption, hooks, or notes..."
            className="w-full rounded-xl border border-slate-700 bg-[#050914] p-3.5 text-sm text-white placeholder-slate-400 outline-none focus:border-[#06b6d4]"
          />

          <button
            type="submit"
            className="w-full rounded-xl bg-[#06b6d4] py-2.5 text-xs font-black text-[#050914] transition hover:bg-[#67e8f9]"
          >
            Save Draft
          </button>
        </form>

        <section className="space-y-3">
          <h2 className="text-sm font-bold text-slate-300">
            Saved Drafts ({drafts.length})
          </h2>

          {drafts.length === 0 ? (
            <div className="rounded-2xl border border-slate-800 bg-[#0b1628] p-6 text-center text-sm text-slate-400">
              No drafts saved yet. Write one above to keep it handy.
            </div>
          ) : (
            drafts.map((draft) => (
              <div
                key={draft.id}
                className="space-y-2 rounded-2xl border border-slate-800 bg-[#0b1628] p-4"
              >
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span className="font-bold text-[#06b6d4]">
                    {draft.format} Draft
                  </span>
                  <span>{draft.createdAt}</span>
                </div>
                <p className="whitespace-pre-wrap text-sm text-white">
                  {draft.caption}
                </p>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => handleDeleteDraft(draft.id)}
                    className="rounded-lg border border-slate-700 px-3 py-1 text-xs font-bold text-slate-300 hover:border-rose-400 hover:text-rose-300"
                  >
                    Delete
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