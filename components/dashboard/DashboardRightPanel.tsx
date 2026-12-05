"use client";

import { useState } from "react";
import Link from "next/link";
import { toggleFollowMember } from "@/lib/dashboard/dashboard-queries";
import type {
  SuggestedGroupItem,
  SuggestedMemberItem,
} from "@/lib/dashboard/dashboard-types";

type DashboardRightPanelProps = {
  currentUserId: string;
  initialMembers: SuggestedMemberItem[];
  groups: SuggestedGroupItem[];
};

export default function DashboardRightPanel({
  currentUserId,
  initialMembers,
  groups,
}: DashboardRightPanelProps) {
  const [members, setMembers] = useState<SuggestedMemberItem[]>(initialMembers);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function handleFollowToggle(member: SuggestedMemberItem) {
    if (busyId) return;
    setBusyId(member.id);

    const ok = await toggleFollowMember(
      currentUserId,
      member.id,
      member.isFollowing
    );

    if (ok) {
      setMembers((prev) =>
        prev.map((item) =>
          item.id === member.id
            ? { ...item, isFollowing: !item.isFollowing }
            : item
        )
      );
    }

    setBusyId(null);
  }

  return (
    <aside
      aria-label="Discovery and platform highlights"
      className="hidden w-80 shrink-0 xl:block"
    >
      <div className="sticky top-20 space-y-5">
        {/* People You May Know */}
        <section className="rounded-2xl border border-slate-800 bg-[#0b1628] p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold text-white">
              People you may know
            </h2>
            <Link
              href="/connections"
              className="text-xs font-semibold text-cyan-400 hover:text-cyan-300"
            >
              See all
            </Link>
          </div>

          {members.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-700 px-3 py-4 text-center text-xs text-slate-400">
              New suggestions will appear here.
            </p>
          ) : (
            <ul className="space-y-3">
              {members.map((member) => {
                const initial = member.displayName.charAt(0).toUpperCase();

                return (
                  <li
                    key={member.id}
                    className="flex items-center justify-between gap-2.5"
                  >
                    <Link
                      href={`/member/${member.id}`}
                      className="flex min-w-0 flex-1 items-center gap-2.5 group"
                    >
                      {member.avatarUrl ? (
                        <img
                          src={member.avatarUrl}
                          alt={member.displayName}
                          className="h-9 w-9 shrink-0 rounded-full object-cover"
                        />
                      ) : (
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-cyan-500/30 bg-[#050914] text-xs font-bold text-cyan-300">
                          {initial}
                        </span>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-white group-hover:text-cyan-300">
                          {member.displayName}
                        </p>
                        <p className="truncate text-xs text-slate-400">
                          {member.username
                            ? `@${member.username}`
                            : member.subtitle}
                        </p>
                      </div>
                    </Link>

                    <button
                      type="button"
                      disabled={busyId === member.id}
                      onClick={() => handleFollowToggle(member)}
                      className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-bold transition disabled:opacity-50 ${
                        member.isFollowing
                          ? "border border-slate-600 bg-slate-800/70 text-slate-200 hover:border-rose-400/60 hover:text-rose-300"
                          : "bg-cyan-500 text-[#050914] hover:bg-cyan-300"
                      }`}
                    >
                      {member.isFollowing ? "Following" : "Follow"}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Suggested Groups */}
        <section className="rounded-2xl border border-slate-800 bg-[#0b1628] p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold text-white">Suggested groups</h2>
            <Link
              href="/groups"
              className="text-xs font-semibold text-cyan-400 hover:text-cyan-300"
            >
              Explore
            </Link>
          </div>

          {groups.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-700 px-3 py-4 text-center text-xs text-slate-400">
              Communities you can join will appear here.
            </p>
          ) : (
            <ul className="space-y-2.5">
              {groups.map((group) => (
                <li key={group.id}>
                  <Link
                    href={`/groups/${group.id}`}
                    className="flex items-center justify-between rounded-xl border border-slate-800 bg-[#050914]/70 px-3 py-2.5 transition hover:border-cyan-500/30"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-white">
                        {group.name}
                      </p>
                      <p className="truncate text-xs text-slate-400">
                        {group.category || "POJAX Community"}
                      </p>
                    </div>
                    <span className="ml-2 shrink-0 text-xs font-semibold text-cyan-400">
                      Open
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Official POJAX Platform Card */}
        <section className="rounded-2xl border border-cyan-500/30 bg-[#0b1628] p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-cyan-400">
            POJAX T-N
          </p>
          <h3 className="mt-1 text-sm font-bold text-white">
            Connect. Share. Create. Learn. Grow.
          </h3>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
            Share statuses on SEE MI, publish posts and Reels, and connect with
            communities across Africa and worldwide.
          </p>
        </section>
      </div>
    </aside>
  );
}