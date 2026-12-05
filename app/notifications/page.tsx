"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";

type NotificationItem = {
  id: string;
  title: string;
  detail: string;
  read: boolean;
  createdAt: string;
};

const NOTIF_STORAGE_KEY = "pojax_local_notifications";

export default function NotificationsPage() {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [draftTitle, setDraftTitle] = useState("");
  const [filterMode, setFilterMode] = useState<"all" | "unread">("all");

  useEffect(() => {
    try {
      const raw = localStorage.getItem(NOTIF_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as NotificationItem[];
        if (Array.isArray(parsed)) {
          setItems(parsed);
        }
      }
    } catch {
      setItems([]);
    }
  }, []);

  function saveItems(next: NotificationItem[]) {
    setItems(next);
    try {
      localStorage.setItem(NOTIF_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
  }

  function handleAddAlert(e: React.FormEvent) {
    e.preventDefault();
    const clean = draftTitle.trim();
    if (!clean) return;
    const entry: NotificationItem = {
      id: `${Date.now()}`,
      title: clean,
      detail: "Saved in your POJAX activity log",
      read: false,
      createdAt: new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      }),
    };
    saveItems([entry, ...items]);
    setDraftTitle("");
  }

  function toggleRead(id: string) {
    saveItems(
      items.map((item) =>
        item.id === id ? { ...item, read: !item.read } : item
      )
    );
  }

  function markAllRead() {
    saveItems(items.map((item) => ({ ...item, read: true })));
  }

  function clearAll() {
    saveItems([]);
  }

  const visibleItems =
    filterMode === "unread" ? items.filter((item) => !item.read) : items;

  return (
    <main className="min-h-screen bg-[#050914] px-4 py-8 text-white">
      <div className="mx-auto max-w-2xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-[#0b1628] p-4">
          <div>
            <h1 className="text-xl font-black tracking-tight text-white">
              POJAX <span className="text-[#06b6d4]">ACTIVITY</span>
            </h1>
            <p className="text-xs text-slate-400">
              Track alerts, reminders, and updates across your session.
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
              href="/settings"
              className="rounded-full border border-slate-700 bg-[#050914] px-4 py-1.5 text-xs font-bold text-slate-200 hover:border-[#06b6d4]"
            >
              Settings
            </Link>
          </div>
        </header>

        <form
          onSubmit={handleAddAlert}
          className="flex flex-col gap-2 rounded-2xl border border-slate-800 bg-[#0b1628] p-4 sm:flex-row"
        >
          <input
            type="text"
            value={draftTitle}
            onChange={(e) => setDraftTitle(e.target.value)}
            placeholder="Add a reminder or activity note..."
            className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-[#050914] px-4 py-2.5 text-sm text-white placeholder-slate-400 outline-none focus:border-[#06b6d4]"
          />
          <button
            type="submit"
            className="rounded-xl bg-[#06b6d4] px-5 py-2.5 text-xs font-black text-[#050914] transition hover:bg-[#67e8f9]"
          >
            Add Alert
          </button>
        </form>

        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setFilterMode("all")}
                className={`rounded-full px-3.5 py-1 text-xs font-bold ${
                  filterMode === "all"
                    ? "bg-[#06b6d4] text-[#050914]"
                    : "bg-[#0b1628] text-slate-300"
                }`}
              >
                All ({items.length})
              </button>
              <button
                type="button"
                onClick={() => setFilterMode("unread")}
                className={`rounded-full px-3.5 py-1 text-xs font-bold ${
                  filterMode === "unread"
                    ? "bg-[#06b6d4] text-[#050914]"
                    : "bg-[#0b1628] text-slate-300"
                }`}
              >
                Unread ({items.filter((i) => !i.read).length})
              </button>
            </div>

            <div className="flex items-center gap-3 text-xs font-bold">
              {items.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={markAllRead}
                    className="text-[#06b6d4] hover:underline"
                  >
                    Mark All Read
                  </button>
                  <button
                    type="button"
                    onClick={clearAll}
                    className="text-rose-400 hover:underline"
                  >
                    Clear All
                  </button>
                </>
              )}
            </div>
          </div>

          {visibleItems.length === 0 ? (
            <div className="rounded-2xl border border-slate-800 bg-[#0b1628] p-6 text-center text-sm text-slate-400">
              No activity items in this view yet.
            </div>
          ) : (
            visibleItems.map((item) => (
              <div
                key={item.id}
                className={`flex items-center justify-between gap-3 rounded-2xl border p-4 ${
                  item.read
                    ? "border-slate-800/80 bg-[#0b1628]/70"
                    : "border-[#06b6d4]/50 bg-[#0b1628]"
                }`}
              >
                <div>
                  <p className="text-sm font-bold text-white">{item.title}</p>
                  <p className="text-xs text-slate-400">
                    {item.detail} · {item.createdAt}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => toggleRead(item.id)}
                  className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-bold text-slate-200 hover:border-[#06b6d4]"
                >
                  {item.read ? "Mark Unread" : "Mark Read"}
                </button>
              </div>
            ))
          )}
        </section>
      </div>
    </main>
  );
}