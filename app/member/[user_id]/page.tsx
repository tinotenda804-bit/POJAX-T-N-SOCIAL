"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { createClient } from "@/lib/supabase";
import AvatarCircle from "@/components/pojax/AvatarCircle";
import FollowMemberButton from "@/components/pojax/FollowMemberButton";
import PojaxNavBar from "@/components/pojax/PojaxNavBar";

type MemberProfileData = {
  userId: string;
  displayName: string;
  username: string;
  bio: string;
  avatarUrl: string | null;
  isPrivate: boolean;
};

function MemberProfileContent() {
  const params = useParams<{ user_id: string }>();
  const rawUserId =
    typeof params?.user_id === "string" ? decodeURIComponent(params.user_id) : "";

  const [supabase] = useState(() => createClient());
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [profile, setProfile] = useState<MemberProfileData | null>(null);
  const [followerCount, setFollowerCount] = useState<number>(0);
  const [followingCount, setFollowingCount] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [errorNote, setErrorNote] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function loadMember() {
      if (!rawUserId) {
        setLoading(false);
        setErrorNote("Missing member ID.");
        return;
      }

      setLoading(true);
      setErrorNote(null);

      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (active) {
          setCurrentUserId(user?.id ?? null);
        }

        const { data: row, error } = await supabase
          .from("member_public_profiles")
          .select("*")
          .eq("user_id", rawUserId)
          .maybeSingle();

        if (!active) return;

        if (error) {
          setErrorNote(error.message);
          setLoading(false);
          return;
        }

        if (!row) {
          setProfile(null);
          setLoading(false);
          return;
        }

        const r = row as Record<string, unknown>;
        setProfile({
          userId: String(r.user_id || rawUserId).trim(),
          displayName: String(
            r.display_name ||
              r.full_name ||
              r.name ||
              r.username ||
              "POJAX Member"
          ).trim(),
          username: String(r.username || "")
            .trim()
            .replace(/^@+/, ""),
          bio: String(r.bio || "").trim(),
          avatarUrl:
            typeof r.avatar_url === "string" && r.avatar_url.trim()
              ? r.avatar_url.trim()
              : null,
          isPrivate: Boolean(r.is_private),
        });

        const [{ count: followers }, { count: following }] = await Promise.all([
          supabase
            .from("member_follows")
            .select("*", { count: "exact", head: true })
            .eq("followed_id", rawUserId)
            .eq("status", "accepted"),
          supabase
            .from("member_follows")
            .select("*", { count: "exact", head: true })
            .eq("follower_id", rawUserId)
            .eq("status", "accepted"),
        ]);

        if (active) {
          setFollowerCount(followers ?? 0);
          setFollowingCount(following ?? 0);
        }
      } catch (err) {
        if (active) {
          setErrorNote(
            err instanceof Error ? err.message : "Could not load member profile."
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void loadMember();
    return () => {
      active = false;
    };
  }, [rawUserId, supabase]);

  const isOwnProfile = Boolean(
    currentUserId && profile && currentUserId === profile.userId
  );

  return (
    <main className="min-h-screen bg-[#050914] px-4 py-6 text-white">
      <div className="mx-auto max-w-2xl space-y-5">
        <PojaxNavBar />

        {loading ? (
          <div className="rounded-2xl border border-slate-700 bg-[#0b1628] p-6 text-center text-xs text-[#94a3b8]">
            Loading member profile...
          </div>
        ) : errorNote ? (
          <div className="rounded-2xl border border-rose-500/30 bg-[#0b1628] p-5 text-xs text-rose-300">
            {errorNote}
          </div>
        ) : !profile ? (
          <div className="space-y-3 rounded-2xl border border-slate-700 bg-[#0b1628] p-6 text-center">
            <p className="text-sm font-bold text-white">
              Member profile not available
            </p>
            <p className="text-xs text-[#94a3b8]">
              This profile may be private or does not exist yet.
            </p>
            <Link
              href="/explore"
              className="inline-block rounded-full bg-[#06b6d4] px-4 py-1.5 text-xs font-black text-[#050914]"
            >
              Back to Explore
            </Link>
          </div>
        ) : (
          <section className="space-y-4 rounded-2xl border border-slate-700 bg-[#0b1628] p-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <AvatarCircle
                  name={profile.displayName}
                  avatarUrl={profile.avatarUrl}
                  sizeClassName="h-16 w-16"
                />
                <div>
                  <h1 className="text-lg font-black text-white">
                    {profile.displayName}
                  </h1>
                  {profile.username && (
                    <p className="text-xs font-semibold text-[#06b6d4]">
                      @{profile.username}
                    </p>
                  )}
                  <p className="mt-1 text-[11px] text-[#94a3b8]">
                    {profile.isPrivate ? "Private Account" : "Public Account"}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {isOwnProfile ? (
                  <Link
                    href="/profile"
                    className="rounded-full bg-[#06b6d4] px-4 py-1.5 text-xs font-black text-[#050914] hover:bg-[#67e8f9]"
                  >
                    Edit My Profile
                  </Link>
                ) : (
                  <>
                    <FollowMemberButton
                      targetUserId={profile.userId}
                      targetName={profile.displayName}
                    />
                    <Link
                      href="/messages"
                      className="rounded-full border border-slate-700 bg-[#050914] px-4 py-1.5 text-xs font-bold text-slate-200 hover:border-[#06b6d4]"
                    >
                      Message
                    </Link>
                  </>
                )}
              </div>
            </div>

            {profile.bio && (
              <p className="text-sm text-slate-200">{profile.bio}</p>
            )}

            <div className="flex items-center gap-6 border-t border-slate-800 pt-3 text-xs">
              <Link href="/connections" className="hover:text-[#67e8f9]">
                <span className="font-black text-white">{followerCount}</span>{" "}
                <span className="text-[#94a3b8]">Followers</span>
              </Link>
              <Link href="/connections" className="hover:text-[#67e8f9]">
                <span className="font-black text-white">{followingCount}</span>{" "}
                <span className="text-[#94a3b8]">Following</span>
              </Link>
            </div>
          </section>
        )}
      </div>
    </main>
  );
}

export default function MemberPublicProfilePage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center bg-[#050914] px-4 text-xs text-[#94a3b8]">
          Loading member profile...
        </main>
      }
    >
      <MemberProfileContent />
    </Suspense>
  );
}