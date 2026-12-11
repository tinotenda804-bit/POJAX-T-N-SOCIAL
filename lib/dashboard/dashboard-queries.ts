import { createClient } from "@/lib/supabase";
import type {
  DashboardUserProfile,
  SuggestedGroupItem,
  SuggestedMemberItem,
} from "./dashboard-types";

function isPlaceholderLabel(val: string | null | undefined): boolean {
  if (!val) return true;
  const clean = val.trim().toLowerCase();
  return (
    !clean ||
    clean === "pojax user" ||
    clean === "pojax member" ||
    clean === "member" ||
    clean === "user"
  );
}

function pickNameFromSources(params: {
  id: string;
  candidates: (string | null | undefined)[];
  username?: string | null;
  email?: string | null;
}): string {
  const { id, candidates, username, email } = params;

  for (const candidate of candidates) {
    if (!isPlaceholderLabel(candidate)) {
      return candidate!.trim();
    }
  }

  if (username && username.trim()) {
    const clean = username.trim().replace(/^@+/, "");
    if (!isPlaceholderLabel(clean)) return clean;
  }

  if (email && email.includes("@")) {
    return email.split("@")[0];
  }

  return `Account ${id.slice(0, 6)}`;
}

async function fetchLatestProfilePhotoAvatars(
  supabase: ReturnType<typeof createClient>,
  userIds: string[]
): Promise<Record<string, string>> {
  const result: Record<string, string> = {};
  const uniqueIds = Array.from(new Set(userIds.filter(Boolean)));
  if (uniqueIds.length === 0) return result;

  const { data: photoRows } = await supabase
    .from("profile_photos")
    .select("user_id,image_url,avatar_crop_url,is_current_avatar,created_at")
    .in("user_id", uniqueIds)
    .order("created_at", { ascending: false });

  for (const row of (photoRows ?? []) as Record<string, unknown>[]) {
    const uid = String(row.user_id || "").trim();
    if (!uid) continue;
    const url = String(row.avatar_crop_url || row.image_url || "").trim();
    if (!url) continue;
    if (Boolean(row.is_current_avatar) || !result[uid]) {
      result[uid] = url;
    }
  }

  return result;
}

export async function fetchAuthenticatedDashboardUser(): Promise<DashboardUserProfile | null> {
  const supabase = createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();

  if (authError || !authData.user) {
    return null;
  }

  const authUser = authData.user;

  const [privRes, pubRes, photoAvatars] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", authUser.id).maybeSingle(),
    supabase
      .from("member_public_profiles")
      .select("*")
      .eq("user_id", authUser.id)
      .maybeSingle(),
    fetchLatestProfilePhotoAvatars(supabase, [authUser.id]),
  ]);

  const priv = (privRes.data ?? {}) as Record<string, unknown>;
  const pub = (pubRes.data ?? {}) as Record<string, unknown>;

  const resolvedName = pickNameFromSources({
    id: authUser.id,
    candidates: [
      priv.full_name as string | undefined,
      priv.display_name as string | undefined,
      pub.full_name as string | undefined,
      pub.display_name as string | undefined,
      authUser.user_metadata?.display_name as string | undefined,
      authUser.user_metadata?.full_name as string | undefined,
      authUser.user_metadata?.name as string | undefined,
    ],
    username: String(priv.username || pub.username || ""),
    email: authUser.email,
  });

  const rawAvatar =
    (typeof priv.avatar_url === "string" && priv.avatar_url.trim()) ||
    (typeof pub.avatar_url === "string" && pub.avatar_url.trim()) ||
    photoAvatars[authUser.id] ||
    null;

  return {
    id: authUser.id,
    email: authUser.email ?? "",
    displayName: resolvedName,
    username:
      typeof (priv.username ?? pub.username) === "string"
        ? String(priv.username ?? pub.username)
        : null,
    avatarUrl: rawAvatar,
    country: typeof priv.country === "string" ? priv.country : null,
    currentLocation:
      typeof priv.current_location === "string" ? priv.current_location : null,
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

  const [{ data: members }, { data: memberFollowRows }, { data: userFollowRows }] =
    await Promise.all([
      supabase
        .from("member_public_profiles")
        .select("*")
        .neq("user_id", currentUserId)
        .limit(6),
      supabase
        .from("member_follows")
        .select("followed_id,status")
        .eq("follower_id", currentUserId),
      supabase
        .from("user_follows")
        .select("following_id")
        .eq("follower_id", currentUserId),
    ]);

  if (!members || members.length === 0) {
    return [];
  }

  const followingSet = new Set<string>([
    ...(memberFollowRows ?? [])
      .filter(
        (row) =>
          String(row.status || "accepted") !== "declined" &&
          String(row.status || "accepted") !== "blocked"
      )
      .map((row) => String(row.followed_id || "").trim()),
    ...(userFollowRows ?? []).map((row) => String(row.following_id || "").trim()),
  ]);

  const candidateIds = (members as Record<string, unknown>[])
    .map((m) => String(m.user_id || m.id || "").trim())
    .filter(Boolean);

  const photoAvatars = await fetchLatestProfilePhotoAvatars(
    supabase,
    candidateIds
  );

  return (members as Record<string, unknown>[]).map((member) => {
    const uid = String(member.user_id || member.id || "");
    const name = pickNameFromSources({
      id: uid,
      candidates: [
        member.display_name as string | undefined,
        member.full_name as string | undefined,
        member.name as string | undefined,
      ],
      username: member.username as string | undefined,
    });

    const avatarUrl =
      (typeof member.avatar_url === "string" && member.avatar_url.trim()) ||
      photoAvatars[uid] ||
      null;

    return {
      id: uid,
      displayName: name,
      username:
        typeof member.username === "string" ? member.username : null,
      avatarUrl,
      subtitle: name,
      isFollowing: followingSet.has(uid),
    };
  });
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
    name: group.name || "Community",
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
    const [resA, resB] = await Promise.all([
      supabase
        .from("member_follows")
        .delete()
        .eq("follower_id", currentUserId)
        .eq("followed_id", targetUserId),
      supabase
        .from("user_follows")
        .delete()
        .eq("follower_id", currentUserId)
        .eq("following_id", targetUserId),
    ]);

    return !resA.error || !resB.error;
  }

  const [resA, resB] = await Promise.all([
    supabase.from("member_follows").upsert(
      {
        follower_id: currentUserId,
        followed_id: targetUserId,
        status: "accepted",
      },
      { onConflict: "follower_id,followed_id" }
    ),
    supabase.from("user_follows").upsert(
      {
        follower_id: currentUserId,
        following_id: targetUserId,
      },
      { onConflict: "follower_id,following_id", ignoreDuplicates: true }
    ),
  ]);

  return !resA.error || !resB.error;
}