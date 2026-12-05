"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase";
import AvatarCircle from "@/components/pojax/AvatarCircle";

type SearchableMember = {
  id: string;
  fullName: string;
  username: string;
  avatarUrl: string | null;
};

const FALLBACK_MEMBERS: SearchableMember[] = [
  {
    id: "pojax-tn",
    fullName: "Tinotenda Banda",
    username: "tinobanda",
    avatarUrl: null,
  },
  {
    id: "emmaculate-demo",
    fullName: "Emmaculate Phiri",
    username: "emmaphiri",
    avatarUrl: null,
  },
  {
    id: "benson-demo",
    fullName: "Benson Kamanga",
    username: "bensonk",
    avatarUrl: null,
  },
];

function matchesNameParts(member: SearchableMember, rawQuery: string): boolean {
  const q = rawQuery.trim().toLowerCase().replace(/^@+/, "");
  if (!q) return false;

  const parts = member.fullName
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);

  const matchesFirstMiddleOrSurname = parts.some((part) => part.startsWith(q));
  const matchesFull = member.fullName.toLowerCase().includes(q);
  const matchesUsername = member.username.toLowerCase().startsWith(q);

  return matchesFirstMiddleOrSurname || matchesFull || matchesUsername;
}

export default function LiveUserSearchBox() {
  const [supabase] = useState(() => createClient());
  const [query, setQuery] = useState("");
  const [members, setMembers] = useState<SearchableMember[]>(FALLBACK_MEMBERS);

  useEffect(() => {
    let active = true;

    async function loadMembers() {
      try {
        const { data } = await supabase
          .from("member_public_profiles")
          .select("*")
          .limit(50);

        if (!active || !Array.isArray(data) || data.length === 0) return;

        const mapped: SearchableMember[] = data
          .map((row, idx) => {
            const r = row as Record<string, unknown>;
            const id = String(r.user_id || r.id || `member-${idx}`).trim();
            const fullName = String(
              r.display_name || r.full_name || r.name || r.username || "Member"
            ).trim();
            const username = String(r.username || "")
              .trim()
              .replace(/^@+/, "");
            const avatarUrl =
              typeof r.avatar_url === "string" && r.avatar_url.trim()
                ? r.avatar_url.trim()
                : null;
            return { id, fullName, username, avatarUrl };
          })
          .filter((m) => Boolean(m.id));

        if (mapped.length > 0) {
          setMembers(mapped);
        }
      } catch {
        // Keep fallback directory if table query is restricted
      }
    }

    void loadMembers();
    return () => {
      active = false;
    };
  }, [supabase]);

  const suggestions = useMemo(() => {
    if (!query.trim()) return [];
    return members.filter((m) => matchesNameParts(m, query)).slice(0, 6);
  }, [members, query]);

  return (
    <div className="relative w-full">
      <form
        onSubmit={(e) => e.preventDefault()}
        className="flex items-center gap-2"
      >
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search names (e.g. Ba) or @username..."
          aria-label="Live member search"
          className="w-full rounded-xl border border-slate-700 bg-[#050914] px-3.5 py-2 text-xs text-white placeholder-[#94a3b8] outline-none focus:border-[#06b6d4]"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery("")}
            className="rounded-xl border border-slate-700 bg-[#050914] px-2.5 py-2 text-xs font-bold text-[#94a3b8] hover:text-white"
          >
            Clear
          </button>
        )}
      </form>

      {query.trim().length > 0 && (
        <div className="absolute left-0 right-0 top-full z-40 mt-2 rounded-2xl border border-cyan-500/30 bg-[#0b1628] p-2 shadow-2xl">
          {suggestions.length === 0 ? (
            <p className="px-3 py-2 text-xs text-[#94a3b8]">
              No matching users starting with &ldquo;{query.trim()}&rdquo;.
            </p>
          ) : (
            <ul className="space-y-1">
              {suggestions.map((person) => (
                <li key={person.id}>
                  <Link
                    href={`/member/${encodeURIComponent(person.id)}`}
                    onClick={() => setQuery("")}
                    className="flex items-center justify-between gap-3 rounded-xl px-3 py-2 transition hover:bg-[#050914]"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <AvatarCircle
                        name={person.fullName}
                        avatarUrl={person.avatarUrl}
                        sizeClassName="h-8 w-8"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-white">
                          {person.fullName}
                        </p>
                        {person.username && (
                          <p className="truncate text-[11px] text-[#06b6d4]">
                            @{person.username}
                          </p>
                        )}
                      </div>
                    </div>
                    <span className="text-[11px] font-bold text-[#94a3b8]">
                      View -&gt;
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}