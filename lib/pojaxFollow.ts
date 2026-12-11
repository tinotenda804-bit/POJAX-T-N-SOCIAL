"use client";

import { createClient } from "@/lib/supabase";

export type FollowState = "none" | "pending" | "accepted";

export type FollowActionResult = {
  ok: boolean;
  state: FollowState;
  errorMessage?: string | null;
};

export const POJAX_SYNC_EVENT = "pojax:follow-or-profile-sync";

export type FollowSyncDetail = {
  actorId?: string;
  targetUserId?: string;
  followState?: FollowState;
  avatarUrl?: string | null;
};

export function emitPojaXSync(detail: FollowSyncDetail = {}) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<FollowSyncDetail>(POJAX_SYNC_EVENT, { detail })
  );
}

export async function getMemberFollowState(
  targetUserId: string
): Promise<FollowActionResult> {
  if (!targetUserId) {
    return { ok: true, state: "none", errorMessage: null };
  }

  const supabase = createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { ok: true, state: "none", errorMessage: null };
  }

  if (user.id === targetUserId) {
    return { ok: true, state: "none", errorMessage: null };
  }

  const [memberRes, userFollowRes] = await Promise.all([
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

  if (memberRes.error && userFollowRes.error) {
    return {
      ok: false,
      state: "none",
      errorMessage: memberRes.error.message || userFollowRes.error.message,
    };
  }

  const rawStatus = String(memberRes.data?.status || "").toLowerCase();
  if (rawStatus === "pending") {
    return { ok: true, state: "pending", errorMessage: null };
  }
  if (
    memberRes.data &&
    rawStatus !== "declined" &&
    rawStatus !== "blocked"
  ) {
    return { ok: true, state: "accepted", errorMessage: null };
  }
  if (userFollowRes.data) {
    return { ok: true, state: "accepted", errorMessage: null };
  }

  return { ok: true, state: "none", errorMessage: null };
}

export async function sendMemberFollow(
  targetUserId: string
): Promise<FollowActionResult> {
  if (!targetUserId) {
    return { ok: false, state: "none", errorMessage: "Missing target user." };
  }

  const supabase = createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      ok: false,
      state: "none",
      errorMessage: "Sign in to follow users on POJAX.",
    };
  }

  if (user.id === targetUserId) {
    return { ok: false, state: "none", errorMessage: null };
  }

  const [memberRes, userFollowRes] = await Promise.all([
    supabase.from("member_follows").upsert(
      {
        follower_id: user.id,
        followed_id: targetUserId,
        status: "accepted",
      },
      { onConflict: "follower_id,followed_id" }
    ),
    supabase.from("user_follows").upsert(
      {
        follower_id: user.id,
        following_id: targetUserId,
      },
      { onConflict: "follower_id,following_id", ignoreDuplicates: true }
    ),
  ]);

  if (memberRes.error && userFollowRes.error) {
    return {
      ok: false,
      state: "none",
      errorMessage: memberRes.error.message || userFollowRes.error.message,
    };
  }

  emitPojaXSync({
    actorId: user.id,
    targetUserId,
    followState: "accepted",
  });

  return { ok: true, state: "accepted", errorMessage: null };
}

export async function removeMemberFollow(
  targetUserId: string
): Promise<FollowActionResult> {
  if (!targetUserId) {
    return { ok: false, state: "none", errorMessage: "Missing target user." };
  }

  const supabase = createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      ok: false,
      state: "none",
      errorMessage: "Sign in to update follow status.",
    };
  }

  const [memberDel, userFollowDel] = await Promise.all([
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

  if (memberDel.error && userFollowDel.error) {
    return {
      ok: false,
      state: "accepted",
      errorMessage: memberDel.error.message || userFollowDel.error.message,
    };
  }

  emitPojaXSync({
    actorId: user.id,
    targetUserId,
    followState: "none",
  });

  return { ok: true, state: "none", errorMessage: null };
}