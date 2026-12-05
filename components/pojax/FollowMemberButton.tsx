"use client";

import React, { useEffect, useState } from "react";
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
  const [followState, setFollowState] = useState<FollowState>("none");
  const [loading, setLoading] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [confirmUnfollowOpen, setConfirmUnfollowOpen] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      const res = await getMemberFollowState(targetUserId);
      if (!active) return;
      setFollowState(res.state);
      if (res.errorMessage) {
        setStatusError(res.errorMessage);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [targetUserId]);

  async function handleFollowClick() {
    if (loading) return;
    if (followState !== "none") {
      setConfirmUnfollowOpen(true);
      return;
    }

    setLoading(true);
    setStatusError(null);
    const res = await sendMemberFollow(targetUserId);
    setLoading(false);

    if (res.errorMessage) {
      setStatusError(res.errorMessage);
      return;
    }
    setFollowState(res.state);
  }

  async function handleConfirmUnfollowYes() {
    setConfirmUnfollowOpen(false);
    setLoading(true);
    setStatusError(null);
    const res = await removeMemberFollow(targetUserId);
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