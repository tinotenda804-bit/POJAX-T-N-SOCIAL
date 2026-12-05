"use client";

import React, { useEffect, useState } from "react";
import AvatarCircle from "@/components/pojax/AvatarCircle";
import ConfirmDeleteModal from "@/components/pojax/ConfirmDeleteModal";
import PojaxNavBar from "@/components/pojax/PojaxNavBar";

type SeeMiStatusItem = {
  id: string;
  authorName: string;
  handle: string;
  avatarUrl: string | null;
  statusImageUrl: string;
  caption: string;
  viewed: boolean;
  isMine?: boolean;
};

const SEE_MI_KEY = "pojax_see_mi_feed_v2";

const DEFAULT_SEE_MI: SeeMiStatusItem[] = [
  {
    id: "status-1",
    authorName: "POJAX T-N",
    handle: "@pojax",
    avatarUrl: null,
    statusImageUrl:
      "https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=900&q=80",
    caption: "Connect. Share. Create. Learn. Grow on POJAX SOCIAL.",
    viewed: false,
  },
  {
    id: "status-2",
    authorName: "Benson Kamanga",
    handle: "@bensonk",
    avatarUrl: null,
    statusImageUrl:
      "https://images.unsplash.com/photo-1526374965328-7f61d4dc18c5?auto=format&fit=crop&w=900&q=80",
    caption: "Sharing tech notes and community updates in SEE MI.",
    viewed: false,
  },
  {
    id: "status-3",
    authorName: "Emmaculate Phiri",
    handle: "@emmaphiri",
    avatarUrl: null,
    statusImageUrl:
      "https://images.unsplash.com/photo-1504384308090-c894fdcc538d?auto=format&fit=crop&w=900&q=80",
    caption: "Already viewed status shows a cream-white ring.",
    viewed: true,
  },
];

export default function SeeMiPage() {
  const [items, setItems] = useState<SeeMiStatusItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [caption, setCaption] = useState("");
  const [statusImageUrl, setStatusImageUrl] = useState("");
  const [pendingDeleteItem, setPendingDeleteItem] =
    useState<SeeMiStatusItem | null>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(SEE_MI_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as SeeMiStatusItem[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          setItems(parsed);
          return;
        }
      }
    } catch {
      // Ignore storage read errors
    }
    setItems(DEFAULT_SEE_MI);
  }, []);

  function persist(next: SeeMiStatusItem[]) {
    setItems(next);
    try {
      localStorage.setItem(SEE_MI_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage write errors
    }
  }

  function handleOpenStatus(id: string) {
    const updated = items.map((item) =>
      item.id === id ? { ...item, viewed: true } : item
    );
    persist(updated);
    setSelectedId(id);
  }

  function handlePublish(e: React.FormEvent) {
    e.preventDefault();
    const cleanCaption = caption.trim();
    const cleanImg =
      statusImageUrl.trim() ||
      "https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=900&q=80";

    if (!cleanCaption && !statusImageUrl.trim()) return;

    const created: SeeMiStatusItem = {
      id: `status-${Date.now()}`,
      authorName: "POJAX Account",
      handle: "@member",
      avatarUrl: null,
      statusImageUrl: cleanImg,
      caption: cleanCaption || "Shared a SEE MI photo update.",
      viewed: false,
      isMine: true,
    };

    persist([created, ...items]);
    setCaption("");
    setStatusImageUrl("");
  }

  function confirmDeleteYes() {
    if (!pendingDeleteItem) return;
    const remaining = items.filter((i) => i.id !== pendingDeleteItem.id);
    persist(remaining);
    if (selectedId === pendingDeleteItem.id) {
      setSelectedId(null);
    }
    setPendingDeleteItem(null);
  }

  const activeItem = items.find((i) => i.id === selectedId) || null;

  return (
    <main className="min-h-screen bg-[#050914] px-4 py-6 text-white">
      <div className="mx-auto max-w-2xl space-y-5">
        <PojaxNavBar />

        <div className="rounded-2xl border border-slate-700 bg-[#0b1628] p-4">
          <h1 className="text-xl font-black tracking-tight text-white">
            SEE <span className="text-[#06b6d4]">MI</span>
          </h1>
          <p className="text-xs text-[#94a3b8]">
            Blue ring = unseen · Cream-white ring = viewed
          </p>
        </div>

        <section className="rounded-2xl border border-slate-700 bg-[#0b1628] p-4">
          <div className="flex gap-4 overflow-x-auto pb-1">
            {items.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleOpenStatus(item.id)}
                className="group flex shrink-0 flex-col items-center gap-1.5 text-center"
              >
                <span
                  className={`rounded-full p-[3px] transition ${
                    item.viewed
                      ? "bg-[#fef3c7]"
                      : "bg-[#06b6d4] group-hover:bg-[#67e8f9]"
                  }`}
                >
                  <AvatarCircle
                    name={item.authorName}
                    avatarUrl={item.avatarUrl}
                    sizeClassName="h-14 w-14"
                    ringClassName="border-2 border-[#0b1628]"
                  />
                </span>
                <span className="max-w-[76px] truncate text-[11px] font-semibold text-[#94a3b8] group-hover:text-white">
                  {item.authorName}
                </span>
              </button>
            ))}
          </div>
        </section>

        <form
          onSubmit={handlePublish}
          className="space-y-3 rounded-2xl border border-slate-700 bg-[#0b1628] p-4"
        >
          <h2 className="text-sm font-black text-white">Post SEE MI</h2>
          <input
            type="text"
            value={statusImageUrl}
            onChange={(e) => setStatusImageUrl(e.target.value)}
            placeholder="Paste an image URL for your SEE MI status..."
            className="w-full rounded-xl border border-slate-700 bg-[#050914] px-3.5 py-2 text-xs text-white placeholder-[#94a3b8] outline-none focus:border-[#06b6d4]"
          />
          <textarea
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            rows={2}
            placeholder="Write a caption for your SEE MI..."
            className="w-full rounded-xl border border-slate-700 bg-[#050914] p-3 text-sm text-white placeholder-[#94a3b8] outline-none focus:border-[#06b6d4]"
          />
          <div className="flex justify-end">
            <button
              type="submit"
              className="rounded-xl bg-[#06b6d4] px-5 py-2 text-xs font-black text-[#050914] hover:bg-[#67e8f9]"
            >
              Share SEE MI
            </button>
          </div>
        </form>

        <section className="space-y-4">
          {items.map((item) => (
            <article
              key={item.id}
              className="overflow-hidden rounded-2xl border border-slate-700 bg-[#0b1628]"
            >
              <div className="flex items-center justify-between gap-3 p-3.5">
                <button
                  type="button"
                  onClick={() => handleOpenStatus(item.id)}
                  className="flex items-center gap-3 text-left"
                >
                  <span
                    className={`rounded-full p-[2px] ${
                      item.viewed ? "bg-[#fef3c7]" : "bg-[#06b6d4]"
                    }`}
                  >
                    <AvatarCircle
                      name={item.authorName}
                      avatarUrl={item.avatarUrl}
                      sizeClassName="h-10 w-10"
                      ringClassName="border-2 border-[#0b1628]"
                    />
                  </span>
                  <div>
                    <p className="text-sm font-bold text-white">
                      {item.authorName}
                    </p>
                    <p className="text-[11px] text-[#94a3b8]">
                      {item.handle} · {item.viewed ? "Viewed" : "Unseen"}
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setPendingDeleteItem(item)}
                  className="rounded-lg border border-slate-700 bg-[#050914] px-3 py-1.5 text-xs font-bold text-rose-300 hover:border-rose-400"
                >
                  Delete
                </button>
              </div>

              {item.statusImageUrl && (
                <img
                  src={item.statusImageUrl}
                  alt={item.caption}
                  className="max-h-96 w-full object-cover"
                />
              )}

              <div className="p-3.5 text-sm text-slate-100">{item.caption}</div>
            </article>
          ))}
        </section>

        {activeItem && (
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4"
          >
            <div className="w-full max-w-md space-y-3 overflow-hidden rounded-2xl border border-cyan-500/30 bg-[#0b1628] p-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <AvatarCircle
                    name={activeItem.authorName}
                    avatarUrl={activeItem.avatarUrl}
                    sizeClassName="h-9 w-9"
                  />
                  <span className="text-sm font-bold text-white">
                    {activeItem.authorName}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedId(null)}
                  className="rounded-lg border border-slate-700 px-3 py-1 text-xs font-bold text-white"
                >
                  Close
                </button>
              </div>
              {activeItem.statusImageUrl && (
                <img
                  src={activeItem.statusImageUrl}
                  alt={activeItem.caption}
                  className="max-h-80 w-full rounded-xl object-cover"
                />
              )}
              <p className="text-sm text-slate-100">{activeItem.caption}</p>
            </div>
          </div>
        )}

        <ConfirmDeleteModal
          open={Boolean(pendingDeleteItem)}
          itemLabel={pendingDeleteItem?.caption}
          onConfirmYes={() => void confirmDeleteYes()}
          onCancelNo={() => setPendingDeleteItem(null)}
        />
      </div>
    </main>
  );
}