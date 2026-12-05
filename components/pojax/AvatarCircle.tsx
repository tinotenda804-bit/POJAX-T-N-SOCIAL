"use client";

import React from "react";

type AvatarCircleProps = {
  name: string;
  avatarUrl?: string | null;
  sizeClassName?: string;
  ringClassName?: string;
};

export default function AvatarCircle({
  name,
  avatarUrl,
  sizeClassName = "h-11 w-11",
  ringClassName = "border border-slate-700",
}: AvatarCircleProps) {
  const initial = (name || "P").trim().charAt(0).toUpperCase() || "P";

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#050914] text-sm font-black text-white ${sizeClassName} ${ringClassName}`}
    >
      {avatarUrl ? (
        <img
          src={avatarUrl}
          alt={name || "User profile"}
          className="h-full w-full object-cover"
        />
      ) : (
        <span>{initial}</span>
      )}
    </span>
  );
}