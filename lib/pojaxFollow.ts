import { createClient } from "@/lib/supabase";

export type FollowState = "none" | "pending" | "accepted";

export async function getMemberFollowState(
  targetUserId: string
): Promise<{ state: FollowState; errorMessage: string | null }> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || !targetUserId || user.id === targetUserId) {
    return { state: "none", errorMessage: null };
  }

  const [memberRes, userRes] = await Promise.all([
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

  if (memberRes.error && userRes.error) {
    return { state: "none", errorMessage: memberRes.error.message };
  }

  if (memberRes.data) {
    const status = String(memberRes.data.status || "accepted");
    if (status === "declined" || status === "blocked") {
      return { state: "none", errorMessage: null };
    }
    return {
      state: status === "pending" ? "pending" : "accepted",
      errorMessage: null,
    };
  }

  if (userRes.data) {
    return { state: "accepted", errorMessage: null };
  }

  return { state: "none", errorMessage: null };
}

export async function sendMemberFollow(
  targetUserId: string
): Promise<{ state: FollowState; errorMessage: string | null }> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { state: "none", errorMessage: "Please log in to follow users." };
  }

  if (user.id === targetUserId) {
    return { state: "none", errorMessage: "You cannot follow your own account." };
  }

  const [publicRes, profileRes] = await Promise.all([
    supabase
      .from("member_public_profiles")
      .select("is_private, allow_follow_requests")
      .eq("user_id", targetUserId)
      .maybeSingle(),
    supabase
      .from("profiles")
      .select("is_private")
      .eq("id", targetUserId)
      .maybeSingle(),
  ]);

  if (publicRes.error && profileRes.error) {
    return { state: "none", errorMessage: publicRes.error.message };
  }

  if (publicRes.data && publicRes.data.allow_follow_requests === false) {
    return {
      state: "none",
      errorMessage: "This user is not accepting follow requests.",
    };
  }

  const isPrivate = Boolean(
    publicRes.data?.is_private ?? profileRes.data?.is_private ?? false
  );

  const nextStatus: "pending" | "accepted" = isPrivate
    ? "pending"
    : "accepted";

  const { error: upsertError } = await supabase
    .from("member_follows")
    .upsert(
      {
        follower_id: user.id,
        followed_id: targetUserId,
        status: nextStatus,
      },
      { onConflict: "follower_id,followed_id" }
    );

  if (upsertError) {
    return { state: "none", errorMessage: upsertError.message };
  }

  if (nextStatus === "accepted") {
    await supabase.from("user_follows").upsert(
      {
        follower_id: user.id,
        following_id: targetUserId,
      },
      { onConflict: "follower_id,following_id", ignoreDuplicates: true }
    );
  }

  return { state: nextStatus, errorMessage: null };
}

export async function removeMemberFollow(
  targetUserId: string
): Promise<{ errorMessage: string | null }> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { errorMessage: "Please log in first." };
  }

  const [memberDel, userDel] = await Promise.all([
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

  const err = memberDel.error || userDel.error;
  return { errorMessage: err ? err.message : null };
}