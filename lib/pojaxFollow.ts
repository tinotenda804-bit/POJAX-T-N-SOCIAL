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

  const { data, error } = await supabase
    .from("member_follows")
    .select("status")
    .eq("follower_id", user.id)
    .eq("followed_id", targetUserId)
    .maybeSingle();

  if (error) {
    return { state: "none", errorMessage: error.message };
  }

  if (!data) {
    return { state: "none", errorMessage: null };
  }

  return {
    state: data.status === "pending" ? "pending" : "accepted",
    errorMessage: null,
  };
}

export async function sendMemberFollow(
  targetUserId: string
): Promise<{ state: FollowState; errorMessage: string | null }> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { state: "none", errorMessage: "Please log in to follow members." };
  }

  if (user.id === targetUserId) {
    return { state: "none", errorMessage: "You cannot follow your own account." };
  }

  const { data: targetProfile, error: profileError } = await supabase
    .from("member_public_profiles")
    .select("is_private, allow_follow_requests")
    .eq("user_id", targetUserId)
    .maybeSingle();

  if (profileError) {
    return { state: "none", errorMessage: profileError.message };
  }

  if (targetProfile && targetProfile.allow_follow_requests === false) {
    return {
      state: "none",
      errorMessage: "This member is not accepting follow requests.",
    };
  }

  const nextStatus: "pending" | "accepted" = targetProfile?.is_private
    ? "pending"
    : "accepted";

  const { error: insertError } = await supabase.from("member_follows").insert({
    follower_id: user.id,
    followed_id: targetUserId,
    status: nextStatus,
  });

  if (insertError) {
    return { state: "none", errorMessage: insertError.message };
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

  const { error } = await supabase
    .from("member_follows")
    .delete()
    .eq("follower_id", user.id)
    .eq("followed_id", targetUserId);

  return { errorMessage: error ? error.message : null };
}