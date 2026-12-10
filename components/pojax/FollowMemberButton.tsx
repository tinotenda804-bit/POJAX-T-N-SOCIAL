"use client";

import React, { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase";
import ConfirmDeleteModal from "@/components/pojax/ConfirmDeleteModal";
import {
  FollowState,
  getMemberFollowState,
  removeMemberFollow,
  sendMemberFollow,
} from "@/lib/pojaxFollow";

type FollowMemberButtonProps = {
  targetUserId: string;
  targetName?: string;
};

export default function FollowMemberButton({
  targetUserId,
  targetName = "this member",
}: FollowMemberButtonProps) {
  const [supabase] = useState(() => createClient());
  const [followState, setFollowState] = useState<FollowState>("none");
  const [loading, setLoading] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [confirmUnfollowOpen, setConfirmUnfollowOpen] = useState(false);

  const syncFollowState = useCallback(async () => {
    if (!targetUserId) return;

    const res = await getMemberFollowState(targetUserId);
    let resolvedState: FollowState = res.state;

    // Fallback check against member_follows and user_follows so Reels/Connections follows stay synced
    if (resolvedState === "none") {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (user?.id && user.id !== targetUserId) {
        const [{ data: mf }, { data: uf }] = await Promise.all([
          supabase
            .from("member_follows")
            .select("status")
            .eq("follower_id", user.id)
            .eq("followed_id", targetUserId)
            .maybeSingle(),
          supabase
            .from("user_follows")
            .select("following_id")
            .eq("follower_id", user.id)
            .eq("following_id", targetUserId)
            .maybeSingle(),
        ]);

        if (mf || uf) {
          resolvedState =
            mf?.status === "pending" ? "pending" : "accepted";
        }
      }
    }

    setFollowState(resolvedState);
    if (res.errorMessage) {
      setStatusError(res.errorMessage);
    }
  }, [supabase, targetUserId]);

  useEffect(() => {
    let active = true;
    async function load() {
      await syncFollowState();
      if (!active) return;
    }
    void load();

    const channel = supabase
      .channel(`follow-btn-${targetUserId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "member_follows" },
        () => {
          if (active) void syncFollowState();
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "user_follows" },
        () => {
          if (active) void syncFollowState();
        }
      )
      .subscribe();

    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, [supabase, syncFollowState, targetUserId]);

  async function handleFollowClick() {
    if (loading) return;
    if (followState !== "none") {
      setConfirmUnfollowOpen(true);
      return;
    }

    setLoading(true);
    setStatusError(null);

    const {
      data: { user },
    } = await supabase.auth.getUser();

    const res = await sendMemberFollow(targetUserId);
    if (user?.id && user.id !== targetUserId) {
      await Promise.all([
        supabase.from("member_follows").upsert(
          {
            follower_id: user.id,
            followed_id: targetUserId,
            status: res.state === "pending" ? "pending" : "accepted",
          },
          { onConflict: "follower_id,followed_id" }
        ),
        supabase.from("user_follows").upsert(
          { follower_id: user.id, following_id: targetUserId },
          { onConflict: "follower_id,following_id", ignoreDuplicates: true }
        ),
      ]);
    }

    setLoading(false);

    if (res.errorMessage) {
      setStatusError(res.errorMessage);
      return;
    }
    setFollowState(res.state === "none" ? "accepted" : res.state);
  }

  async function handleConfirmUnfollowYes() {
    setConfirmUnfollowOpen(false);
    setLoading(true);
    setStatusError(null);

    const {
      data: { user },
    } = await supabase.auth.getUser();

    const res = await removeMemberFollow(targetUserId);
    if (user?.id && user.id !== targetUserId) {
      await Promise.all([
        supabase
          .from("member_follows")
          .delete()
          .eq("follower_id", user.id)
          .eq("followed_id", targetUserId),
        supabase
          .from("user_follows")
          .delete()
          .eq("follower_id", user.id)
          .eq("following_id", targetUserId),
      ]);
    }

    setLoading(false);

    if (res.errorMessage) {
      setStatusError(res.errorMessage);
      return;
    }
    setFollowState("none");
  }

  const label =
    followState === "accepted"
      ? "Following"
      : followState === "pending"
      ? "Requested"
      : "Follow";

  return (
    <div className="inline-flex flex-col items-start gap-1">
      <button
        type="button"
        disabled={loading}
        onClick={() => void handleFollowClick()}
        className={`rounded-full px-4 py-1.5 text-xs font-black transition disabled:opacity-50 ${
          followState === "none"
            ? "bg-[#06b6d4] text-[#050914] hover:bg-[#67e8f9]"
            : "border border-slate-700 bg-[#050914] text-white hover:border-[#06b6d4]"
        }`}
      >
        {loading ? "Please wait..." : label}
      </button>

      {statusError && (
        <p className="max-w-xs text-[11px] text-rose-300">{statusError}</p>
      )}

      <ConfirmDeleteModal
        open={confirmUnfollowOpen}
        itemLabel={`Unfollow ${targetName}?`}
        onConfirmYes={() => void handleConfirmUnfollowYes()}
        onCancelNo={() => setConfirmUnfollowOpen(false)}
      />
    </div>
  );
}