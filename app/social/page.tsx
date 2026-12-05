"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import FeedTimeline from "@/components/dashboard/FeedTimeline";
import PostComposerModal from "@/components/dashboard/PostComposerModal";
import { fetchAuthenticatedDashboardUser } from "@/lib/dashboard/dashboard-queries";
import type { DashboardUserProfile } from "@/lib/dashboard/dashboard-types";

export default function FeedsLatestPage() {
  const router = useRouter();
  const [user, setUser] = useState<DashboardUserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [composerOpen, setComposerOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;
    async function init() {
      const currentUser = await fetchAuthenticatedDashboardUser();
      if (!active) return;
      if (!currentUser) {
        router.replace("/login");
        return;
      }
      setUser(currentUser);
      setLoading(false);
    }
    init();
    return () => {
      active = false;
    };
  }, [router]);

  if (loading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#050914] text-cyan-400">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-slate-800 border-t-cyan-400" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#050914] pb-16 text-white">
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-[#0b1628]/95 px-4 py-3.5 backdrop-blur-xl">
        <div className="mx-auto flex max-w-2xl items-center justify-between">
          <Link
            href="/dashboard"
            className="flex items-center gap-2 text-base font-black text-white hover:text-cyan-300"
          >
            <span className="text-cyan-400">&lt;</span>
            <span>FEEDS · LATEST</span>
          </Link>

          <button
            type="button"
            onClick={() => setComposerOpen(true)}
            className="rounded-full bg-cyan-500 px-4 py-1.5 text-xs font-black text-[#050914]"
          >
            + New Post
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-2xl space-y-4 px-4 pt-5">
        <p className="text-xs text-slate-400">
          Showing newest posts first across POJAX T-N.
        </p>

        {/* mixOrder={false} keeps FEEDS strictly newest-first */}
        <FeedTimeline
          currentUserId={user.id}
          currentUserName={user.displayName}
          refreshTrigger={refreshKey}
          mixOrder={false}
        />
      </main>

      <PostComposerModal
        open={composerOpen}
        initialTab="text"
        onClose={() => setComposerOpen(false)}
        userId={user.id}
        userName={user.displayName}
        onPostCreated={() => setRefreshKey((k) => k + 1)}
      />
    </div>
  );
}