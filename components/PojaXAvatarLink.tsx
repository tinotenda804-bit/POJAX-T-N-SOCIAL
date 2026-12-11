"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase";

type CachedProfileEntry = {
  avatarUrl: string | null;
  fullName: string;
  username: string;
};

const avatarCache: Record<string, CachedProfileEntry> = {};

export function clearPojaXAvatarCache(userId?: string) {
  if (userId) {
    delete avatarCache[userId];
  } else {
    for (const key of Object.keys(avatarCache)) {
      delete avatarCache[key];
    }
  }
}

function formatFallbackName(userId: string, name?: string, username?: string): string {
  const cleanName = (name || "").trim();
  if (
    cleanName &&
    cleanName.toLowerCase() !== "pojax user" &&
    cleanName.toLowerCase() !== "pojax member" &&
    cleanName.toLowerCase() !== "member"
  ) {
    return cleanName;
  }
  const cleanHandle = (username || "").trim().replace(/^@+/, "");
  if (cleanHandle) return cleanHandle;
  return `User ${userId.slice(0, 6)}`;
}

export default function PojaXAvatarLink({
  userId,
  name,
  username,
  avatarUrl,
  sizeClass = "h-10 w-10",
  showName = false,
  subLabel,
  onNavigate,
}: {
  userId: string;
  name?: string;
  username?: string;
  avatarUrl?: string | null;
  sizeClass?: string;
  showName?: boolean;
  subLabel?: string;
  onNavigate?: () => void;
}) {
  const supabase = useMemo(() => createClient(), []);
  const cached = userId ? avatarCache[userId] : undefined;

  const initialAvatar =
    typeof avatarUrl === "string" && avatarUrl.trim()
      ? avatarUrl.trim()
      : cached?.avatarUrl ?? null;

  const [resolvedAvatar, setResolvedAvatar] = useState<string | null>(
    initialAvatar
  );
  const [imgFailed, setImgFailed] = useState(false);
  const [resolvedName, setResolvedName] = useState<string>(
    cached?.fullName || formatFallbackName(userId, name, username)
  );
  const [resolvedUsername, setResolvedUsername] = useState<string>(
    (username || cached?.username || "").replace(/^@+/, "")
  );

  useEffect(() => {
    setImgFailed(false);
    if (typeof avatarUrl === "string" && avatarUrl.trim()) {
      setResolvedAvatar(avatarUrl.trim());
    } else if (avatarUrl === null && cached?.avatarUrl) {
      setResolvedAvatar(cached.avatarUrl);
    } else if (avatarUrl === null) {
      setResolvedAvatar(null);
    }

    if (name) {
      setResolvedName(formatFallbackName(userId, name, username));
    }
    if (username !== undefined) {
      setResolvedUsername(username.replace(/^@+/, ""));
    }
  }, [userId, avatarUrl, name, username, cached?.avatarUrl]);

  useEffect(() => {
    let active = true;
    if (!userId) return;

    const hasExplicitAvatar =
      typeof avatarUrl === "string" && avatarUrl.trim().length > 0;
    const hit = avatarCache[userId];

    if (hasExplicitAvatar && name) {
      avatarCache[userId] = {
        avatarUrl: avatarUrl!.trim(),
        fullName: formatFallbackName(userId, name, username),
        username: (username || hit?.username || "").replace(/^@+/, ""),
      };
      return;
    }

    if (hit?.avatarUrl && !hasExplicitAvatar) {
      setResolvedAvatar(hit.avatarUrl);
      if (!name) setResolvedName(hit.fullName);
      if (!username && hit.username) setResolvedUsername(hit.username);
    }

    async function fetchLatestProfile() {
      const [privRes, pubRes, photoRes] = await Promise.all([
        supabase
          .from("profiles")
          .select("full_name,username,avatar_url")
          .eq("id", userId)
          .maybeSingle(),
        supabase
          .from("member_public_profiles")
          .select("display_name,full_name,username,avatar_url")
          .eq("user_id", userId)
          .maybeSingle(),
        supabase
          .from("profile_photos")
          .select("image_url,avatar_crop_url,is_current_avatar,created_at")
          .eq("user_id", userId)
          .order("created_at", { ascending: false })
          .limit(5),
      ]);

      if (!active) return;

      const priv = (privRes.data ?? {}) as Record<string, unknown>;
      const pub = (pubRes.data ?? {}) as Record<string, unknown>;
      const photos = (photoRes.data ?? []) as Record<string, unknown>[];

      let latestPhotoUrl: string | null = null;
      for (const ph of photos) {
        const candidateUrl = String(
          ph.avatar_crop_url || ph.image_url || ""
        ).trim();
        if (!candidateUrl) continue;
        if (Boolean(ph.is_current_avatar) || !latestPhotoUrl) {
          latestPhotoUrl = candidateUrl;
        }
      }

      const nextAvatar =
        (typeof priv.avatar_url === "string" && priv.avatar_url.trim()) ||
        (typeof pub.avatar_url === "string" && pub.avatar_url.trim()) ||
        latestPhotoUrl ||
        (hasExplicitAvatar ? avatarUrl!.trim() : null);

      const rawName = String(
        priv.full_name ||
          pub.display_name ||
          pub.full_name ||
          name ||
          ""
      ).trim();

      const nextHandle = String(
        priv.username || pub.username || username || ""
      ).replace(/^@+/, "");

      const nextName = formatFallbackName(userId, rawName, nextHandle);

      avatarCache[userId] = {
        avatarUrl: nextAvatar,
        fullName: nextName,
        username: nextHandle,
      };

      setImgFailed(false);
      setResolvedAvatar(nextAvatar);
      if (!name) setResolvedName(nextName);
      if (!username && nextHandle) setResolvedUsername(nextHandle);
    }

    void fetchLatestProfile();

    return () => {
      active = false;
    };
  }, [userId, avatarUrl, name, username, supabase]);

  const profileHref = `/profile/${encodeURIComponent(userId)}`;
  const showImage = Boolean(resolvedAvatar) && !imgFailed;

  return (
    <Link
      href={profileHref}
      onClick={onNavigate}
      className="inline-flex min-w-0 items-center gap-2.5 group"
    >
      <span
        className={`relative inline-flex shrink-0 overflow-hidden rounded-full border border-slate-700 bg-slate-800 ${sizeClass}`}
      >
        {showImage ? (
          <img
            src={resolvedAvatar!}
            alt={resolvedName}
            onError={() => setImgFailed(true)}
            className="h-full w-full object-cover"
          />
        ) : (
          <span className="flex h-full w-full items-center justify-center text-xs font-medium text-white">
            {resolvedName.charAt(0).toUpperCase()}
          </span>
        )}
      </span>

      {showName && (
        <span className="min-w-0 flex-1">
          <span className="block truncate text-xs font-medium text-white group-hover:underline sm:text-sm">
            {resolvedName}
          </span>
          {subLabel ? (
            <span className="block truncate text-[11px] text-slate-400">
              {subLabel}
            </span>
          ) : resolvedUsername ? (
            <span className="block truncate text-[11px] text-slate-400">
              @{resolvedUsername}
            </span>
          ) : null}
        </span>
      )}
    </Link>
  );
}