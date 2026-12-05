"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

export default function HomeRedirectPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace("/dashboard");
  }, [router]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#050914] px-4 text-white">
      <div className="max-w-md space-y-3 rounded-2xl border border-slate-700 bg-[#0b1628] p-6 text-center">
        <h1 className="text-lg font-black text-white">
          POJAX <span className="text-[#06b6d4]">T-N</span>
        </h1>
        <p className="text-xs text-[#94a3b8]">
          Taking you to your POJAX SOCIAL Dashboard...
        </p>
        <Link
          href="/dashboard"
          className="inline-block rounded-full bg-[#06b6d4] px-5 py-2 text-xs font-black text-[#050914] hover:bg-[#67e8f9]"
        >
          Go to Dashboard
        </Link>
      </div>
    </main>
  );
}