import type { SupabaseClient } from "@supabase/supabase-js";

export type NotificationTargetKind = "post" | "reels" | "comment" | "SEE MI";

export type ReactionKind =
  | "like"
  | "love"
  | "care"
  | "haha"
  | "wow"
  | "sad"
  | "angry";

export const REACTION_CHOICES: {
  id: ReactionKind;
  emoji: string;
  label: string;
}[] = [
  { id: "like", emoji: "👍", label: "Like" },
  { id: "love", emoji: "❤️", label: "Love" },
  { id: "care", emoji: "🥰", label: "Care" },
  { id: "haha", emoji: "😂", label: "Haha" },
  { id: "wow", emoji: "😮", label: "Wow" },
  { id: "sad", emoji: "😢", label: "Sad" },
  { id: "angry", emoji: "😡", label: "Angry" },
];

export function formatChronologicalLikerSummary(
  orderedNames: string[],
  targetLabel: NotificationTargetKind
): string {
  if (orderedNames.length === 0) {
    return `Someone likes your ${targetLabel}`;
  }
  if (orderedNames.length === 1) {
    return `${orderedNames[0]} likes your ${targetLabel}`;
  }
  if (orderedNames.length === 2) {
    return `${orderedNames[0]} and ${orderedNames[1]} likes your ${targetLabel}`;
  }
  const remaining = orderedNames.length - 2;
  return `${orderedNames[0]}, ${orderedNames[1]} and ${remaining} other ${
    remaining === 1 ? "person" : "people"
  } likes your ${targetLabel}`;
}

export async function syncGroupedLikeNotification(params: {
  supabase: SupabaseClient;
  ownerId: string;
  itemId: string;
  targetLabel: NotificationTargetKind;
  likerUserId: string;
  likerDisplayName: string;
  isAddingLike: boolean;
}): Promise<void> {
  const {
    supabase,
    ownerId,
    itemId,
    targetLabel,
    likerUserId,
    likerDisplayName,
    isAddingLike,
  } = params;

  if (!ownerId || !likerUserId || ownerId === likerUserId) return;

  const storageKey = `pojax_grouped_like_${targetLabel}_${ownerId}_${itemId}`;
  let state: {
    orderedLikers: { id: string; name: string }[];
    everNotifiedIds: string[];
  } = { orderedLikers: [], everNotifiedIds: [] };

  if (typeof window !== "undefined") {
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<typeof state>;
        state = {
          orderedLikers: Array.isArray(parsed.orderedLikers)
            ? parsed.orderedLikers
            : [],
          everNotifiedIds: Array.isArray(parsed.everNotifiedIds)
            ? parsed.everNotifiedIds
            : [],
        };
      }
    } catch {
      // Ignore storage read errors
    }
  }

  const alreadyEverNotified = state.everNotifiedIds.includes(likerUserId);

  if (isAddingLike) {
    if (!state.orderedLikers.some((entry) => entry.id === likerUserId)) {
      state.orderedLikers.push({
        id: likerUserId,
        name: likerDisplayName.trim() || `Account ${likerUserId.slice(0, 6)}`,
      });
    }
    if (!alreadyEverNotified) {
      state.everNotifiedIds.push(likerUserId);
    }
  } else {
    state.orderedLikers = state.orderedLikers.filter(
      (entry) => entry.id !== likerUserId
    );
  }

  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(state));
    } catch {
      // Ignore storage write errors
    }
  }

  // Never emit a second notification if this user already triggered one for their first like
  if (isAddingLike && alreadyEverNotified) {
    return;
  }

  if (!isAddingLike && state.orderedLikers.length === 0) {
    return;
  }

  const orderedNames = state.orderedLikers.map((entry) => entry.name);
  const summaryMessage = formatChronologicalLikerSummary(
    orderedNames,
    targetLabel
  );

  const markerTag = `[item:${targetLabel}:${itemId}]`;
  const persistedMessage = `${summaryMessage} ${markerTag}`;

  const { data: existingRows } = await supabase
    .from("member_notifications")
    .select("id")
    .eq("recipient_id", ownerId)
    .eq("notification_type", "like")
    .ilike("message", `%${markerTag}%`)
    .limit(1);

  const existingId = (existingRows?.[0] as { id?: string } | undefined)?.id;

  if (existingId) {
    await supabase
      .from("member_notifications")
      .update({
        actor_id: likerUserId,
        message: persistedMessage,
        is_read: false,
      })
      .eq("id", existingId);
  } else {
    await supabase.from("member_notifications").insert({
      recipient_id: ownerId,
      actor_id: likerUserId,
      notification_type: "like",
      message: persistedMessage,
      is_read: false,
    });
  }
}