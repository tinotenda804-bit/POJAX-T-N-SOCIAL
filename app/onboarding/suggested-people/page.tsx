"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase";

export default function SuggestedPeoplePage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    async function checkUser() {
      const supabase = createClient();
      const { data } = await supabase.auth.getUser();

      if (!active) return;

      if (!data.user) {
        router.replace("/login");
        return;
      }

      setLoading(false);
    }

    checkUser();

    return () => {
      active = false;
    };
  }, [router]);

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#061426] text-white">
        <p className="text-cyan-300">Loading...</p>
      </main>
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#061426] px-4 py-10 text-white">
      <section className="w-full max-w-lg rounded-3xl border border-cyan-900/60 bg-[#0b2038] p-6 text-center shadow-2xl sm:p-10">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-cyan-400/10 text-3xl">
          <span aria-hidden="true">👥</span>
        </div>

        <p className="mt-6 text-xs font-bold tracking-[0.25em] text-cyan-300">
          POJAX SOCIAL
        </p>

        <h1 className="mt-4 text-3xl font-black">
          Discover people.
        </h1>

        <p className="mt-4 text-sm leading-7 text-slate-300">
          Find people to follow, discover new ideas and connect through
          interests you share.
        </p>

        <div className="mt-7 rounded-2xl border border-slate-700 bg-[#07182d] p-5">
          <p className="text-sm font-semibold text-white">
            People recommendations
          </p>
          <p className="mt-2 text-sm leading-6 text-slate-400">
            Your people-discovery experience will appear here when the
            recommendation feature is connected.
          </p>
        </div>

        <button
          type="button"
          onClick={() => router.push("/dashboard")}
          className="mt-8 min-h-12 w-full rounded-xl bg-cyan-400 px-5 py-3 font-bold text-[#061426] transition hover:bg-cyan-300"
        >
          Go to my dashboard
        </button>

        <Link
          href="/onboarding/interests"
          className="mt-5 block text-sm text-slate-400 hover:text-cyan-300"
        >
          Back to interests
        </Link>
      </section>
    </main>
  );
}