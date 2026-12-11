"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase";
import AvatarCircle from "@/components/pojax/AvatarCircle";
import ConfirmDeleteModal from "@/components/pojax/ConfirmDeleteModal";
import { POJAX_SYNC_EVENT } from "@/lib/pojaxFollow";

type ConnectionPerson = {
  userId: string;
  displayName: string;
  username: string;
  avatarUrl: string | null;
  status: string;
  followsYouBack?: boolean;
};

type ConnectionTab = "following" | "followers" | "friends" | "find_people";

export default function ConnectionsPage() {
  const [supabase] = useState(() => createClient());
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ConnectionTab>("following");

  const [followingList, setFollowingList] = useState<ConnectionPerson[]>([]);
  const [followersList, setFollowersList] = useState<ConnectionPerson[]>([]);
  const [friendsList, setFriendsList] = useState<ConnectionPerson[]>([]);
  const [findPeopleList, setFindPeopleList] = useState<ConnectionPerson[]>([]);

  const [loading, setLoading] = useState(true);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [pendingRemoval, setPendingRemoval] = useState<{
    targetUserId: string;
    label: string;
    direction: "outgoing" | "incoming";
  } | null>(null);

  const loadConnections = useCallback(async () => {
    setLoading(true);
    setStatusMessage(null);

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        setCurrentUserId(null);
        setFollowingList([]);
        setFollowersList([]);
        setFriendsList([]);
        setFindPeopleList([]);
        setStatusMessage("Log in to view your connections and find people.");
        setLoading(false);
        return;
      }

      setCurrentUserId(user.id);

      const [
        { data: outgoingRows, error: outErr },
        { data: incomingRows, error: inErr },
        { data: allPublicProfiles, error: profErr },
        { data: allPrivateProfiles },
        { data: allProfilePhotos },
      ] = await Promise.all([
        supabase
          .from("member_follows")
          .select("followed_id, status")
          .eq("follower_id", user.id),
        supabase
          .from("member_follows")
          .select("follower_id, status")
          .eq("followed_id", user.id),
        supabase.from("member_public_profiles").select("*").limit(200),
        supabase.from("profiles").select("*").limit(200),
        supabase
          .from("profile_photos")
          .select("user_id,image_url,avatar_crop_url,is_current_avatar,created_at")
          .order("created_at", { ascending: false })
          .limit(400),
      ]);

      if (outErr || inErr || profErr) {
        setStatusMessage(
          outErr?.message ||
            inErr?.message ||
            profErr?.message ||
            "Could not load connections."
        );
        setLoading(false);
        return;
      }

      // Deduplicate IDs strictly so one person is never double-counted
      const outgoingStatusByUser = new Map<string, string>();
      for (const r of outgoingRows || []) {
        const uid = String(r.followed_id || "").trim();
        if (!uid || uid === user.id) continue;
        if (!outgoingStatusByUser.has(uid)) {
          outgoingStatusByUser.set(uid, String(r.status || "accepted"));
        }
      }

      const incomingStatusByUser = new Map<string, string>();
      for (const r of incomingRows || []) {
        const uid = String(r.follower_id || "").trim();
        if (!uid || uid === user.id) continue;
        if (!incomingStatusByUser.has(uid)) {
          incomingStatusByUser.set(uid, String(r.status || "accepted"));
        }
      }

      const pubByUserId = new Map<string, Record<string, unknown>>();
      for (const row of allPublicProfiles || []) {
        const r = row as Record<string, unknown>;
        const uid = String(r.user_id || r.id || "").trim();
        if (uid && !pubByUserId.has(uid)) {
          pubByUserId.set(uid, r);
        }
      }

      const privByUserId = new Map<string, Record<string, unknown>>();
      for (const row of allPrivateProfiles || []) {
        const r = row as Record<string, unknown>;
        const uid = String(r.id || r.user_id || "").trim();
        if (uid && !privByUserId.has(uid)) {
          privByUserId.set(uid, r);
        }
      }

      const photoUrlByUserId = new Map<string, string>();
      for (const row of allProfilePhotos || []) {
        const r = row as Record<string, unknown>;
        const uid = String(r.user_id || "").trim();
        if (!uid) continue;
        const candidateUrl = String(
          r.avatar_crop_url || r.image_url || ""
        ).trim();
        if (!candidateUrl) continue;
        if (Boolean(r.is_current_avatar) || !photoUrlByUserId.has(uid)) {
          photoUrlByUserId.set(uid, candidateUrl);
        }
      }

      const allKnownIds = new Set<string>([
        ...pubByUserId.keys(),
        ...privByUserId.keys(),
        ...photoUrlByUserId.keys(),
        ...outgoingStatusByUser.keys(),
        ...incomingStatusByUser.keys(),
      ]);

      const profileMap = new Map<
        string,
        { displayName: string; username: string; avatarUrl: string | null }
      >();

      for (const uid of allKnownIds) {
        if (!uid) continue;
        const pub = pubByUserId.get(uid) ?? {};
        const priv = privByUserId.get(uid) ?? {};

        const username = String(pub.username || priv.username || "")
          .trim()
          .replace(/^@+/, "");

        const rawName = String(
          pub.display_name ||
            pub.full_name ||
            pub.name ||
            priv.full_name ||
            priv.display_name ||
            priv.name ||
            username ||
            "User"
        ).trim();

        const resolvedAvatar =
          (typeof priv.avatar_url === "string" && priv.avatar_url.trim()) ||
          (typeof pub.avatar_url === "string" && pub.avatar_url.trim()) ||
          photoUrlByUserId.get(uid) ||
          null;

        profileMap.set(uid, {
          displayName: rawName,
          username,
          avatarUrl: resolvedAvatar,
        });
      }

      const buildPerson = (
        uid: string,
        status: string,
        followsYouBack = false
      ): ConnectionPerson => {
        const info = profileMap.get(uid);
        return {
          userId: uid,
          displayName: info?.displayName || "User",
          username: info?.username || "",
          avatarUrl: info?.avatarUrl || null,
          status,
          followsYouBack,
        };
      };

      const nextFollowing: ConnectionPerson[] = [];
      for (const [uid, st] of outgoingStatusByUser.entries()) {
        nextFollowing.push(
          buildPerson(uid, st, incomingStatusByUser.has(uid))
        );
      }

      const nextFollowers: ConnectionPerson[] = [];
      for (const [uid, st] of incomingStatusByUser.entries()) {
        if (st !== "declined" && st !== "blocked") {
          nextFollowers.push(
            buildPerson(uid, st, outgoingStatusByUser.has(uid))
          );
        }
      }

      // Friends = mutual follow (you follow them AND they follow you)
      const nextFriends: ConnectionPerson[] = [];
      for (const [uid] of outgoingStatusByUser.entries()) {
        if (incomingStatusByUser.has(uid)) {
          nextFriends.push(buildPerson(uid, "friends", true));
        }
      }

      // Find People = everyone else not yet in outgoing following list
      const nextFindPeople: ConnectionPerson[] = [];
      for (const [uid] of profileMap.entries()) {
        if (uid === user.id) continue;
        if (outgoingStatusByUser.has(uid)) continue;
        nextFindPeople.push(
          buildPerson(uid, "suggested", incomingStatusByUser.has(uid))
        );
      }

      // Put people who already follow you at the front of Find People
      nextFindPeople.sort(
        (a, b) =>
          Number(Boolean(b.followsYouBack)) - Number(Boolean(a.followsYouBack))
      );

      setFollowingList(nextFollowing);
      setFollowersList(nextFollowers);
      setFriendsList(nextFriends);
      setFindPeopleList(nextFindPeople);
    } catch (err) {
      setStatusMessage(
        err instanceof Error ? err.message : "Failed to load connections."
      );
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => {
    void loadConnections();

    const handleSync = () => {
      void loadConnections();
    };
    window.addEventListener(POJAX_SYNC_EVENT, handleSync);

    const channel = supabase
      .channel("pojax-connections-sync")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "member_follows" },
        () => {
          void loadConnections();
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "profile_photos" },
        () => {
          void loadConnections();
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "profiles" },
        () => {
          void loadConnections();
        }
      )
      .subscribe();

    return () => {
      window.removeEventListener(POJAX_SYNC_EVENT, handleSync);
      void supabase.removeChannel(channel);
    };
  }, [loadConnections, supabase]);

  async function handleFollowPerson(targetUserId: string) {
    if (!currentUserId || busyUserId) return;
    setBusyUserId(targetUserId);
    setStatusMessage(null);

    const { error } = await supabase.from("member_follows").upsert(
      {
        follower_id: currentUserId,
        followed_id: targetUserId,
        status: "accepted",
      },
      { onConflict: "follower_id,followed_id" }
    );

    setBusyUserId(null);

    if (error) {
      setStatusMessage(error.message);
      return;
    }

    try {
      window.dispatchEvent(
        new CustomEvent(POJAX_SYNC_EVENT, {
          detail: { actorId: currentUserId, targetUserId, following: true },
        })
      );
    } catch {
      // Ignore event dispatch errors
    }

    await loadConnections();
  }

  async function handleConfirmRemoveYes() {
    if (!pendingRemoval || !currentUserId) {
      setPendingRemoval(null);
      return;
    }

    const target = pendingRemoval;
    setPendingRemoval(null);
    setStatusMessage(null);

    const query =
      target.direction === "outgoing"
        ? supabase
            .from("member_follows")
            .delete()
            .eq("follower_id", currentUserId)
            .eq("followed_id", target.targetUserId)
        : supabase
            .from("member_follows")
            .delete()
            .eq("follower_id", target.targetUserId)
            .eq("followed_id", currentUserId);

    const { error } = await query;
    if (error) {
      setStatusMessage(error.message);
      return;
    }

    try {
      window.dispatchEvent(
        new CustomEvent(POJAX_SYNC_EVENT, {
          detail: {
            actorId: currentUserId,
            targetUserId: target.targetUserId,
            following: false,
          },
        })
      );
    } catch {
      // Ignore event dispatch errors
    }

    await loadConnections();
  }

  const activeItems = useMemo(() => {
    if (activeTab === "following") return followingList;
    if (activeTab === "followers") return followersList;
    if (activeTab === "friends") return friendsList;
    return findPeopleList;
  }, [activeTab, followingList, followersList, friendsList, findPeopleList]);

  return (
    <main className="min-h-screen bg-[#050914] px-4 py-6 text-white">
      <div className="mx-auto max-w-2xl space-y-4">
        <div className="rounded-2xl border border-slate-700 bg-[#0b1628] p-4">
          <h1 className="text-xl font-black tracking-tight text-white">
            <span className="text-[#06b6d4]">Connections</span>
          </h1>
        </div>

        <div className="space-y-2">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setActiveTab("following")}
              className={`rounded-full px-4 py-1.5 text-xs font-bold transition ${
                activeTab === "following"
                  ? "bg-[#06b6d4] text-[#050914]"
                  : "bg-[#0b1628] text-[#94a3b8] hover:text-[#67e8f9]"
              }`}
            >
              Following
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("followers")}
              className={`rounded-full px-4 py-1.5 text-xs font-bold transition ${
                activeTab === "followers"
                  ? "bg-[#06b6d4] text-[#050914]"
                  : "bg-[#0b1628] text-[#94a3b8] hover:text-[#67e8f9]"
              }`}
            >
              Followers
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("friends")}
              className={`rounded-full px-4 py-1.5 text-xs font-bold transition ${
                activeTab === "friends"
                  ? "bg-[#06b6d4] text-[#050914]"
                  : "bg-[#0b1628] text-[#94a3b8] hover:text-[#67e8f9]"
              }`}
            >
              Friends
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("find_people")}
              className={`rounded-full px-4 py-1.5 text-xs font-bold transition ${
                activeTab === "find_people"
                  ? "bg-[#06b6d4] text-[#050914]"
                  : "bg-[#0b1628] text-[#94a3b8] hover:text-[#67e8f9]"
              }`}
            >
              Find People
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3 px-1 text-xs font-bold text-[#94a3b8]">
            <span
              className={
                activeTab === "following" ? "text-[#67e8f9]" : "text-slate-300"
              }
            >
              Following: {followingList.length}
            </span>
            <span>•</span>
            <span
              className={
                activeTab === "followers" ? "text-[#67e8f9]" : "text-slate-300"
              }
            >
              Followers: {followersList.length}
            </span>
            <span>•</span>
            <span
              className={
                activeTab === "friends" ? "text-[#67e8f9]" : "text-slate-300"
              }
            >
              Friends: {friendsList.length}
            </span>
          </div>
        </div>

        {statusMessage && (
          <div className="rounded-2xl border border-rose-500/30 bg-[#0b1628] p-4 text-xs text-rose-300">
            {statusMessage}
          </div>
        )}

        {loading ? (
          <div className="rounded-2xl border border-slate-700 bg-[#0b1628] p-6 text-center text-xs text-[#94a3b8]">
            Loading connections...
          </div>
        ) : activeItems.length === 0 ? (
          <div className="rounded-2xl border border-slate-700 bg-[#0b1628] p-6 text-center text-xs text-[#94a3b8]">
            No users in this tab yet.
          </div>
        ) : (
          <section className="space-y-3">
            {activeItems.map((person) => (
              <article
                key={`${activeTab}-${person.userId}`}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-700 bg-[#0b1628] p-4"
              >
                <Link
                  href={`/member/${encodeURIComponent(person.userId)}`}
                  className="flex min-w-0 flex-1 items-center gap-3"
                >
                  <AvatarCircle
                    name={person.displayName}
                    avatarUrl={person.avatarUrl}
                    sizeClassName="h-11 w-11"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-white hover:text-[#67e8f9]">
                      {person.displayName}
                    </p>
                    {person.username && (
                      <p className="truncate text-xs text-[#06b6d4]">
                        @{person.username}
                      </p>
                    )}
                    {activeTab === "friends" && (
                      <p className="text-[11px] text-[#67e8f9]">Friends</p>
                    )}
                  </div>
                </Link>

                <div className="flex items-center gap-2">
                  {activeTab === "find_people" ? (
                    <button
                      type="button"
                      disabled={busyUserId === person.userId}
                      onClick={() => void handleFollowPerson(person.userId)}
                      className="rounded-full bg-[#06b6d4] px-3.5 py-1.5 text-xs font-black text-[#050914] hover:bg-[#67e8f9] disabled:opacity-50"
                    >
                      {person.followsYouBack ? "Follow Back" : "Follow"}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        setPendingRemoval({
                          targetUserId: person.userId,
                          label: person.displayName,
                          direction:
                            activeTab === "followers" ? "incoming" : "outgoing",
                        })
                      }
                      className="rounded-full border border-slate-700 bg-[#050914] px-3.5 py-1.5 text-xs font-bold text-slate-200 hover:border-rose-400 hover:text-rose-300"
                    >
                      {activeTab === "followers" ? "Remove" : "Unfollow"}
                    </button>
                  )}
                </div>
              </article>
            ))}
          </section>
        )}

        <ConfirmDeleteModal
          open={Boolean(pendingRemoval)}
          itemLabel={pendingRemoval?.label}
          onConfirmYes={() => void handleConfirmRemoveYes()}
          onCancelNo={() => setPendingRemoval(null)}
        />
      </div>
    </main>
  );
}