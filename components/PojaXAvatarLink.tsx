"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase";

const avatarCache = new Map<
  string,
  { avatarUrl: string | null; fullName: string; username: string }
>();

export function clearPojaXAvatarCache(userId?: string) {
  if (userId) {
    avatarCache.delete(userId);
  } else {
    avatarCache.clear();
  }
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
  const cached = avatarCache.get(userId);

  const [resolvedAvatar, setResolvedAvatar] = useState<string | null>(
    avatarUrl !== undefined ? avatarUrl : cached?.avatarUrl ?? null
  );
  const [resolvedName, setResolvedName] = useState<string>(
    name || cached?.fullName || "PojaX User"
  );
  const [resolvedUsername, setResolvedUsername] = useState<string>(
    username || cached?.username || ""
  );

  useEffect(() => {
    if (avatarUrl !== undefined) {
      setResolvedAvatar(avatarUrl);
    }
    if (name) {
      setResolvedName(name);
    }
    if (username) {
      setResolvedUsername(username);
    }
  }, [avatarUrl, name, username]);

  useEffect(() => {
    let active = true;
    if (!userId) return;
    if (avatarUrl !== undefined && name) return;

    if (avatarCache.has(userId)) {
      const hit = avatarCache.get(userId)!;
      setResolvedAvatar(hit.avatarUrl);
      if (!name) setResolvedName(hit.fullName);
      if (!username) setResolvedUsername(hit.username);
      return;
    }

    async function fetchLatestProfile() {
      const { data } = await supabase
        .from("profiles")
        .select("full_name,username,avatar_url")
        .eq("id", userId)
        .maybeSingle();

      if (!active || !data) return;

      const nextName = String(
        data.full_name || name || `User ${userId.slice(0, 6)}`
      );
      const nextHandle = String(data.username || username || "");
      const nextAvatar = (data.avatar_url as string | null) ?? null;

      avatarCache.set(userId, {
        avatarUrl: nextAvatar,
        fullName: nextName,
        username: nextHandle,
      });

      setResolvedAvatar(nextAvatar);
      if (!name) setResolvedName(nextName);
      if (!username) setResolvedUsername(nextHandle);
    }

    void fetchLatestProfile();

    return () => {
      active = false;
    };
  }, [userId, avatarUrl, name, username, supabase]);

  const profileHref = `/profile/${encodeURIComponent(userId)}`;

  return (
    <Link
      href={profileHref}
      onClick={onNavigate}
      className="inline-flex min-w-0 items-center gap-2.5 group"
    >
      <span
        className={`relative inline-flex shrink-0 overflow-hidden rounded-full border border-slate-700 bg-slate-800 ${sizeClass}`}
      >
        {resolvedAvatar ? (
          <img
            src={resolvedAvatar}
            alt={resolvedName}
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