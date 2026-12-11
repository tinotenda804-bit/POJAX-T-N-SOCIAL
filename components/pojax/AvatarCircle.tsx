"use client";

import React, { useEffect, useState } from "react";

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
  const [imgFailed, setImgFailed] = useState(false);

  const normalizedUrl =
    typeof avatarUrl === "string" && avatarUrl.trim().length > 0
      ? avatarUrl.trim()
      : null;

  useEffect(() => {
    setImgFailed(false);
  }, [normalizedUrl]);

  const cleanName = (name || "").trim();
  const initial =
    cleanName && cleanName.toLowerCase() !== "pojax member"
      ? cleanName.charAt(0).toUpperCase()
      : "U";

  const showImage = Boolean(normalizedUrl) && !imgFailed;

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#050914] text-sm font-black text-white ${sizeClassName} ${ringClassName}`}
    >
      {showImage ? (
        <img
          src={normalizedUrl!}
          alt={cleanName || "User profile"}
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <span>{initial}</span>
      )}
    </span>
  );
}