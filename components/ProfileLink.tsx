"use client";

import React from "react";
import Link from "next/link";

type ProfileLinkProps = {
  userId: string;
  name: string;
  avatarUrl?: string | null;
  handle?: string | null;
  showAvatar?: boolean;
  showName?: boolean;
  showHandle?: boolean;
  avatarSizeClass?: string;
  ringClass?: string;
  className?: string;
  onNavigate?: () => void;
  children?: React.ReactNode;
};

export default function ProfileLink({
  userId,
  name,
  avatarUrl = null,
  handle = null,
  showAvatar = true,
  showName = true,
  showHandle = false,
  avatarSizeClass = "h-8 w-8",
  ringClass = "",
  className = "",
  onNavigate,
  children,
}: ProfileLinkProps) {
  const safeName = name?.trim() || `User ${userId.slice(0, 6)}`;
  const initial = safeName.charAt(0).toUpperCase();

  return (
    <Link
      href={`/profile/${userId}`}
      onClick={onNavigate}
      className={`group inline-flex min-w-0 items-center gap-2 text-left ${className}`}
    >
      {showAvatar && (
        <span
          className={`flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-slate-800 text-xs font-bold text-white ${avatarSizeClass} ${ringClass}`}
        >
          {avatarUrl ? (
            <img
              src={avatarUrl}
              alt={safeName}
              className="h-full w-full object-cover"
            />
          ) : (
            <span>{initial}</span>
          )}
        </span>
      )}

      {children ? (
        children
      ) : (
        <span className="min-w-0">
          {showName && (
            <span className="block truncate font-semibold text-white transition group-hover:text-sky-300 group-hover:underline">
              {safeName}
            </span>
          )}
          {showHandle && handle && (
            <span className="block truncate text-xs text-slate-400">
              {handle.startsWith("@") ? handle : `@${handle}`}
            </span>
          )}
        </span>
      )}
    </Link>
  );
}