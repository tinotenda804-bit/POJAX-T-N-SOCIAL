"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase";
import AvatarCircle from "@/components/pojax/AvatarCircle";
import ConfirmDeleteModal from "@/components/pojax/ConfirmDeleteModal";
import PojaxNavBar from "@/components/pojax/PojaxNavBar";

type ConnectionPerson = {
  userId: string;
  displayName: string;
  username: string;
  avatarUrl: string | null;
  status: string;
};

type ConnectionTab = "following" | "followers" | "requests";

export default function ConnectionsPage() {
  const [supabase] = useState(() => createClient());
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ConnectionTab>("following");
  const [followingList, setFollowingList] = useState<ConnectionPerson[]>([]);
  const [followersList, setFollowersList] = useState<ConnectionPerson[]>([]);
  const [requestsList, setRequestsList] = useState<ConnectionPerson[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [pendingRemoval, setPendingRemoval] = useState<{
    targetUserId: string;
    label: string;
    direction: "outgoing" | "incoming";
  } | null>(null);

  async function loadConnections() {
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
        setRequestsList([]);
        setStatusMessage(
          "Log in to view your followers, following, and requests."
        );
        setLoading(false);
        return;
      }

      setCurrentUserId(user.id);

      const [
        { data: outgoingRows, error: outErr },
        { data: incomingRows, error: inErr },
      ] = await Promise.all([
        supabase
          .from("member_follows")
          .select("followed_id, status")
          .eq("follower_id", user.id),
        supabase
          .from("member_follows")
          .select("follower_id, status")
          .eq("followed_id", user.id),
      ]);

      if (outErr || inErr) {
        setStatusMessage(
          outErr?.message || inErr?.message || "Could not load follows."
        );
        setLoading(false);
        return;
      }

      const outgoing = outgoingRows || [];
      const incoming = incomingRows || [];

      const relatedIds = Array.from(
        new Set([
          ...outgoing.map((r) => String(r.followed_id)),
          ...incoming.map((r) => String(r.follower_id)),
        ])
      ).filter(Boolean);

      const profileMap = new Map<
        string,
        { displayName: string; username: string; avatarUrl: string | null }
      >();

      if (relatedIds.length > 0) {
        const { data: profiles } = await supabase
          .from("member_public_profiles")
          .select("*")
          .in("user_id", relatedIds);

        for (const row of profiles || []) {
          const r = row as Record<string, unknown>;
          const uid = String(r.user_id || r.id || "").trim();
          if (!uid) continue;
          profileMap.set(uid, {
            displayName: String(
              r.display_name ||
                r.full_name ||
                r.name ||
                r.username ||
                "POJAX Account"
            ).trim(),
            username: String(r.username || "")
              .trim()
              .replace(/^@+/, ""),
            avatarUrl:
              typeof r.avatar_url === "string" && r.avatar_url.trim()
                ? r.avatar_url.trim()
                : null,
          });
        }
      }

      const mapPerson = (uid: string, status: string): ConnectionPerson => {
        const info = profileMap.get(uid);
        return {
          userId: uid,
          displayName: info?.displayName || "POJAX Account",
          username: info?.username || "",
          avatarUrl: info?.avatarUrl || null,
          status,
        };
      };

      setFollowingList(
        outgoing.map((r) => mapPerson(String(r.followed_id), String(r.status)))
      );
      setFollowersList(
        incoming
          .filter((r) => r.status === "accepted")
          .map((r) => mapPerson(String(r.follower_id), String(r.status)))
      );
      setRequestsList(
        incoming
          .filter((r) => r.status === "pending")
          .map((r) => mapPerson(String(r.follower_id), String(r.status)))
      );
    } catch (err) {
      setStatusMessage(
        err instanceof Error ? err.message : "Failed to load connections."
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadConnections();
  }, []);

  async function handleAcceptRequest(followerId: string) {
    if (!currentUserId) return;
    setStatusMessage(null);

    const { error } = await supabase
      .from("member_follows")
      .update({ status: "accepted" })
      .eq("follower_id", followerId)
      .eq("followed_id", currentUserId);

    if (error) {
      setStatusMessage(error.message);
      return;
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

    await loadConnections();
  }

  const activeItems =
    activeTab === "following"
      ? followingList
      : activeTab === "followers"
      ? followersList
      : requestsList;

  return (
    <main className="min-h-screen bg-[#050914] px-4 py-6 text-white">
      <div className="mx-auto max-w-2xl space-y-5">
        <PojaxNavBar />

        <div className="rounded-2xl border border-slate-700 bg-[#0b1628] p-4">
          <h1 className="text-xl font-black tracking-tight text-white">
            Member <span className="text-[#06b6d4]">Connections</span>
          </h1>
          <p className="text-xs text-[#94a3b8]">
            Manage following, followers, and follow requests
          </p>
        </div>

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
            Following ({followingList.length})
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
            Followers ({followersList.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("requests")}
            className={`rounded-full px-4 py-1.5 text-xs font-bold transition ${
              activeTab === "requests"
                ? "bg-[#06b6d4] text-[#050914]"
                : "bg-[#0b1628] text-[#94a3b8] hover:text-[#67e8f9]"
            }`}
          >
            Requests ({requestsList.length})
          </button>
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
            No members in this tab yet.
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
                    {person.status === "pending" && (
                      <p className="text-[11px] text-[#94a3b8]">
                        Pending approval
                      </p>
                    )}
                  </div>
                </Link>

                <div className="flex items-center gap-2">
                  {activeTab === "requests" && (
                    <button
                      type="button"
                      onClick={() => void handleAcceptRequest(person.userId)}
                      className="rounded-full bg-[#06b6d4] px-3.5 py-1.5 text-xs font-black text-[#050914] hover:bg-[#67e8f9]"
                    >
                      Accept
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() =>
                      setPendingRemoval({
                        targetUserId: person.userId,
                        label: person.displayName,
                        direction:
                          activeTab === "following" ? "outgoing" : "incoming",
                      })
                    }
                    className="rounded-full border border-slate-700 bg-[#050914] px-3.5 py-1.5 text-xs font-bold text-slate-200 hover:border-rose-400 hover:text-rose-300"
                  >
                    {activeTab === "following" ? "Unfollow" : "Remove"}
                  </button>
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