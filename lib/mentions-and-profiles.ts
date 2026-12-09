"use client";

import type { createClient } from "@/lib/supabase";

type SupabaseLikeClient = ReturnType<typeof createClient>;

export type MentionableProfile = {
  userId: string;
  displayName: string;
  handle: string;
  isPrivate: boolean;
  allowsMentions: boolean;
};

export function getUserProfileHref(userId: string | null | undefined): string {
  const cleanId = (userId || "").trim();
  return cleanId ? `/profile/${encodeURIComponent(cleanId)}` : "/dashboard";
}

export function extractMentionHandles(text: string): string[] {
  const matches = text.match(/@([a-zA-Z0-9_.-]{2,32})/g);
  if (!matches) return [];
  return Array.from(
    new Set(matches.map((m) => m.slice(1).trim().toLowerCase()).filter(Boolean))
  );
}

/**
 * Resolves @handles from text into user IDs ONLY when the target user's
 * privacy settings allow mentions (and respects private account rules).
 */
export async function resolveAllowedMentionUserIds(
  supabase: SupabaseLikeClient,
  params: {
    text: string;
    actorId: string;
    followerIds?: Set<string>;
  }
): Promise<string[]> {
  const handles = extractMentionHandles(params.text);
  if (handles.length === 0) return [];

  const { data, error } = await supabase
    .from("member_public_profiles")
    .select("*")
    .limit(200);

  if (error || !Array.isArray(data)) return [];

  const allowedUserIds: string[] = [];

  for (const raw of data as Record<string, unknown>[]) {
    const uid = String(raw.user_id || raw.id || "").trim();
    if (!uid || uid === params.actorId) continue;

    const fullName = String(raw.full_name || "").trim();
    const displayName = String(raw.display_name || "").trim();
    const username = String(raw.username || "").trim();

    const candidateHandles = [username, displayName, fullName]
      .map((v) => v.toLowerCase().replace(/[^a-z0-9_.-]/g, ""))
      .filter(Boolean);

    const matched = candidateHandles.some((h) =>
      handles.includes(h)
    );
    if (!matched) continue;

    const isPrivate = Boolean(raw.is_private ?? false);
    const mentionPrivacy = String(
      raw.mention_privacy || raw.mentions_privacy || ""
    )
      .trim()
      .toLowerCase();

    const explicitAllowBool =
      typeof raw.allow_mentions === "boolean"
        ? raw.allow_mentions
        : typeof raw.allows_mentions === "boolean"
        ? raw.allows_mentions
        : null;

    if (explicitAllowBool === false || mentionPrivacy === "none" || mentionPrivacy === "off" || mentionPrivacy === "nobody") {
      continue;
    }

    if (mentionPrivacy === "followers" || mentionPrivacy === "friends") {
      const isConnected = params.followerIds?.has(uid) ?? false;
      if (!isConnected) continue;
    } else if (isPrivate && explicitAllowBool !== true) {
      // Respect private profiles unless they explicitly allow mentions
      const isConnected = params.followerIds?.has(uid) ?? false;
      if (!isConnected) continue;
    }

    allowedUserIds.push(uid);
  }

  return Array.from(new Set(allowedUserIds));
}