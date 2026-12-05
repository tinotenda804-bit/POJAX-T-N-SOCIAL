"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";

type BuildNote = {
  id: string;
  text: string;
  done: boolean;
};

const NOTES_KEY = "pojax_social_build_notes";

export default function ActivityNotesPage() {
  const [notes, setNotes] = useState<BuildNote[]>([]);
  const [input, setInput] = useState("");

  useEffect(() => {
    try {
      const raw = localStorage.getItem(NOTES_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as BuildNote[];
        if (Array.isArray(parsed)) {
          setNotes(parsed);
        }
      }
    } catch {
      setNotes([]);
    }
  }, []);

  function saveNotes(next: BuildNote[]) {
    setNotes(next);
    try {
      localStorage.setItem(NOTES_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
  }

  function handleAddNote(e: React.FormEvent) {
    e.preventDefault();
    const clean = input.trim();
    if (!clean) return;
    const nextItem: BuildNote = {
      id: `${Date.now()}`,
      text: clean,
      done: false,
    };
    saveNotes([nextItem, ...notes]);
    setInput("");
  }

  function toggleDone(id: string) {
    saveNotes(
      notes.map((n) => (n.id === id ? { ...n, done: !n.done } : n))
    );
  }

  function removeNote(id: string) {
    saveNotes(notes.filter((n) => n.id !== id));
  }

  return (
    <main className="min-h-screen bg-[#050914] px-4 py-8 text-white">
      <div className="mx-auto max-w-2xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-[#0b1628] p-4">
          <div>
            <h1 className="text-xl font-black tracking-tight text-white">
              POJAX <span className="text-[#06b6d4]">BUILD NOTES</span>
            </h1>
            <p className="text-xs text-slate-400">
              Track test checks, ideas, and feedback across POJAX SOCIAL batches.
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
              href="/notifications"
              className="rounded-full border border-slate-700 bg-[#050914] px-4 py-1.5 text-xs font-bold text-slate-200 hover:border-[#06b6d4]"
            >
              Activity
            </Link>
          </div>
        </header>

        <form
          onSubmit={handleAddNote}
          className="flex flex-col gap-2 rounded-2xl border border-slate-800 bg-[#0b1628] p-4 sm:flex-row"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Write a test note or feature idea..."
            className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-[#050914] px-4 py-2.5 text-sm text-white placeholder-slate-400 outline-none focus:border-[#06b6d4]"
          />
          <button
            type="submit"
            className="rounded-xl bg-[#06b6d4] px-5 py-2.5 text-xs font-black text-[#050914] transition hover:bg-[#67e8f9]"
          >
            Add Note
          </button>
        </form>

        <section className="space-y-3">
          <h2 className="text-sm font-bold text-slate-300">
            Notes ({notes.length})
          </h2>

          {notes.length === 0 ? (
            <div className="rounded-2xl border border-slate-800 bg-[#0b1628] p-6 text-center text-sm text-slate-400">
              No build notes yet. Add one above to track your progress.
            </div>
          ) : (
            notes.map((note) => (
              <div
                key={note.id}
                className="flex items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-[#0b1628] p-4"
              >
                <button
                  type="button"
                  onClick={() => toggleDone(note.id)}
                  className="min-w-0 flex-1 text-left"
                >
                  <p
                    className={`text-sm font-semibold ${
                      note.done ? "text-slate-500 line-through" : "text-white"
                    }`}
                  >
                    {note.text}
                  </p>
                  <p className="text-xs text-slate-400">
                    {note.done ? "Completed" : "Open"}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => removeNote(note.id)}
                  className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-bold text-slate-300 hover:border-rose-400 hover:text-rose-300"
                >
                  Delete
                </button>
              </div>
            ))
          )}
        </section>
      </div>
    </main>
  );
}