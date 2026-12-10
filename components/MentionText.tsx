"use client";

import React from "react";
import Link from "next/link";

type MentionTextProps = {
  text: string;
  mentionHrefMap?: Record<string, string>;
  className?: string;
};

const MENTION_REGEX = /(@[a-zA-Z0-9._-]{2,30})/g;

export default function MentionText({
  text,
  mentionHrefMap = {},
  className = "",
}: MentionTextProps) {
  if (!text) return null;

  const parts = text.split(MENTION_REGEX);

  return (
    <span className={className}>
      {parts.map((part, idx) => {
        if (/^@[a-zA-Z0-9._-]{2,30}$/.test(part)) {
          const cleanHandle = part.slice(1).toLowerCase();
          const href =
            mentionHrefMap[cleanHandle] ||
            `/profile/${encodeURIComponent(cleanHandle)}`;

          return (
            <Link
              key={`${cleanHandle}-${idx}`}
              href={href}
              onClick={(e) => e.stopPropagation()}
              className="font-semibold text-sky-300 hover:text-sky-200 hover:underline"
            >
              {part}
            </Link>
          );
        }
        return <React.Fragment key={idx}>{part}</React.Fragment>;
      })}
    </span>
  );
}