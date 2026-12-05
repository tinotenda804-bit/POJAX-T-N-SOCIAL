import { createClient } from "@/lib/supabase";
import type {
  DashboardUserProfile,
  SuggestedGroupItem,
  SuggestedMemberItem,
} from "./dashboard-types";

export async function fetchAuthenticatedDashboardUser(): Promise<DashboardUserProfile | null> {
  const supabase = createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();

  if (authError || !authData.user) {
    return null;
  }

  const authUser = authData.user;

  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name, username, avatar_url, country, current_location")
    .eq("id", authUser.id)
    .maybeSingle();

  const metadataName =
    profile?.full_name ||
    authUser.user_metadata?.display_name ||
    authUser.user_metadata?.full_name ||
    authUser.user_metadata?.name;

  const emailPrefix = authUser.email?.split("@")[0] || "POJAX Member";

  return {
    id: authUser.id,
    email: authUser.email ?? "",
    displayName:
      typeof metadataName === "string" && metadataName.trim()
        ? metadataName.trim()
        : emailPrefix,
    username: profile?.username ?? null,
    avatarUrl: profile?.avatar_url ?? null,
    country: profile?.country ?? null,
    currentLocation: profile?.current_location ?? null,
  };
}

export async function fetchUnreadNotificationCount(
  userId: string
): Promise<number> {
  const supabase = createClient();

  const { count, error } = await supabase
    .from("member_notifications")
    .select("id", { count: "exact", head: true })
    .eq("recipient_id", userId)
    .eq("is_read", false);

  if (error) {
    return 0;
  }

  return count ?? 0;
}

export async function fetchSuggestedMembers(
  currentUserId: string
): Promise<SuggestedMemberItem[]> {
  const supabase = createClient();

  const [{ data: members }, { data: followingRows }] = await Promise.all([
    supabase
      .from("member_public_profiles")
      .select("user_id, display_name")
      .neq("user_id", currentUserId)
      .limit(6),
    supabase
      .from("member_follows")
      .select("following_id")
      .eq("follower_id", currentUserId),
  ]);

  if (!members || members.length === 0) {
    return [];
  }

  const followingSet = new Set(
    (followingRows ?? []).map((row) => row.following_id)
  );

  return members.map((member) => ({
    id: member.user_id,
    displayName: member.display_name?.trim() || "POJAX Member",
    username: null,
    avatarUrl: null,
    subtitle: "POJAX Member",
    isFollowing: followingSet.has(member.user_id),
  }));
}

export async function fetchSuggestedGroups(): Promise<SuggestedGroupItem[]> {
  const supabase = createClient();

  const { data: groups, error } = await supabase
    .from("groups")
    .select("id, name, category")
    .limit(4);

  if (error || !groups) {
    return [];
  }

  return groups.map((group) => ({
    id: group.id,
    name: group.name || "POJAX Community",
    memberCount: 0,
    category: group.category ?? null,
  }));
}

export async function toggleFollowMember(
  currentUserId: string,
  targetUserId: string,
  currentlyFollowing: boolean
): Promise<boolean> {
  const supabase = createClient();

  if (currentlyFollowing) {
    const { error } = await supabase
      .from("member_follows")
      .delete()
      .eq("follower_id", currentUserId)
      .eq("following_id", targetUserId);

    return !error;
  }

  const { error } = await supabase.from("member_follows").insert({
    follower_id: currentUserId,
    following_id: targetUserId,
  });

  return !error;
}