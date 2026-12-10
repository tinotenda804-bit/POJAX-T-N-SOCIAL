"use client";

import React, { Suspense } from "react";
import { useParams } from "next/navigation";
import PojaXProfileView from "@/components/PojaXProfileView";

function UserProfileInner() {
  const params = useParams<{ userId: string }>();
  const target = typeof params?.userId === "string" ? params.userId : "";

  return <PojaXProfileView requestedUserIdOrHandle={target} />;
}

export default function UserProfileRoutePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen w-full bg-[#0b1324] p-4 text-white">
          <div className="mx-auto w-full max-w-4xl rounded-2xl border border-slate-800 bg-[#0f172a] p-6 text-sm text-slate-300">
            Loading PojaX T-N profile...
          </div>
        </div>
      }
    >
      <UserProfileInner />
    </Suspense>
  );
}