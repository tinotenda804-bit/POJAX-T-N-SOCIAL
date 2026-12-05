"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase";
import AvatarCircle from "@/components/pojax/AvatarCircle";
import FollowMemberButton from "@/components/pojax/FollowMemberButton";
import LiveUserSearchBox from "@/components/pojax/LiveUserSearchBox";

type ExploreMember = {
  userId: string;
  displayName: string;
  username: string;
  bio: string;
  avatarUrl: string | null;
};

export default function ExploreMembersPage() {
  const [supabase] = useState(() => createClient());
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [members, setMembers] = useState<ExploreMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadNote, setLoadNote] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function loadDirectory() {
      setLoading(true);
      setLoadNote(null);

      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (active) {
          setCurrentUserId(user?.id ?? null);
        }

        const { data, error } = await supabase
          .from("member_public_profiles")
          .select("*")
          .limit(30);

        if (!active) return;

        if (error) {
          setLoadNote(error.message);
          setMembers([]);
          setLoading(false);
          return;
        }

        const mapped: ExploreMember[] = (data || [])
          .map((row) => {
            const r = row as Record<string, unknown>;
            const userId = String(r.user_id || r.id || "").trim();
            const displayName = String(
              r.display_name || r.full_name || r.name || r.username || "POJAX Member"
            ).trim();
            const username = String(r.username || "")
              .trim()
              .replace(/^@+/, "");
            const bio = String(r.bio || "").trim();
            const avatarUrl =
              typeof r.avatar_url === "string" && r.avatar_url.trim()
                ? r.avatar_url.trim()
                : null;
            return { userId, displayName, username, bio, avatarUrl };
          })
          .filter((m) => Boolean(m.userId));

        setMembers(mapped);
      } catch (err) {
        if (active) {
          setLoadNote(
            err instanceof Error ? err.message : "Could not load members."
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void loadDirectory();
    return () => {
      active = false;
    };
  }, [supabase]);

  return (
    <main className="min-h-screen bg-[#050914] px-4 py-8 text-white">
      <div className="mx-auto max-w-2xl space-y-6">
        <header className="space-y-4 rounded-2xl border border-slate-700 bg-[#0b1628] p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-xl font-black tracking-tight text-white">
                Explore <span className="text-[#06b6d4]">Members</span>
              </h1>
              <p className="text-xs text-[#94a3b8]">
                Type any first name, middle name, surname, or @username for instant suggestions
              </p>
            </div>

            <div className="flex items-center gap-2">
              <Link
                href="/dashboard"
                className="rounded-full bg-[#06b6d4] px-4 py-1.5 text-xs font-black text-[#050914] hover:bg-[#67e8f9]"
              >
                Dashboard
              </Link>
              <Link
                href="/see-mi"
                className="rounded-full border border-slate-700 bg-[#050914] px-4 py-1.5 text-xs font-bold text-slate-200 hover:border-[#06b6d4]"
              >
                SEE MI
              </Link>
            </div>
          </div>

          <LiveUserSearchBox />
        </header>

        {loadNote && (
          <div className="rounded-2xl border border-rose-500/30 bg-[#0b1628] p-4 text-xs text-rose-300">
            {loadNote}
          </div>
        )}

        {loading ? (
          <div className="rounded-2xl border border-slate-700 bg-[#0b1628] p-6 text-center text-xs text-[#94a3b8]">
            Loading POJAX SOCIAL members...
          </div>
        ) : members.length === 0 ? (
          <div className="rounded-2xl border border-slate-700 bg-[#0b1628] p-6 text-center text-xs text-[#94a3b8]">
            No public member profiles returned yet. Use the search box above or check your Supabase read policy on member_public_profiles.
          </div>
        ) : (
          <section className="space-y-3">
            {members.map((member) => {
              const isSelf = currentUserId === member.userId;
              return (
                <article
                  key={member.userId}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-700 bg-[#0b1628] p-4"
                >
                  <Link
                    href={`/member/${encodeURIComponent(member.userId)}`}
                    className="flex min-w-0 flex-1 items-center gap-3"
                  >
                    <AvatarCircle
                      name={member.displayName}
                      avatarUrl={member.avatarUrl}
                      sizeClassName="h-12 w-12"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-white hover:text-[#67e8f9]">
                        {member.displayName}
                      </p>
                      {member.username && (
                        <p className="truncate text-xs text-[#06b6d4]">
                          @{member.username}
                        </p>
                      )}
                      {member.bio && (
                        <p className="mt-0.5 truncate text-xs text-[#94a3b8]">
                          {member.bio}
                        </p>
                      )}
                    </div>
                  </Link>

                  {isSelf ? (
                    <span className="rounded-full border border-slate-700 bg-[#050914] px-3 py-1 text-[11px] font-bold text-[#94a3b8]">
                      You
                    </span>
                  ) : (
                    <FollowMemberButton
                      targetUserId={member.userId}
                      targetName={member.displayName}
                    />
                  )}
                </article>
              );
            })}
          </section>
        )}
      </div>
    </main>
  );
}