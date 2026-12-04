"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase";

export default function WelcomePage() {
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
        <p className="text-cyan-300">Preparing your experience...</p>
      </main>
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#061426] px-4 py-10 text-white">
      <section className="w-full max-w-lg rounded-3xl border border-cyan-900/60 bg-[#0b2038] p-6 text-center shadow-2xl sm:p-10">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-cyan-400/10 text-3xl font-black text-cyan-300">
          P
        </div>

        <p className="mt-6 text-sm font-bold tracking-[0.3em] text-cyan-300">
          POJAX SOCIAL
        </p>

        <h1 className="mt-4 text-3xl font-black sm:text-4xl">
          Welcome to your new experience.
        </h1>

        <p className="mt-4 text-sm leading-7 text-slate-300 sm:text-base">
          Connect, share, create, learn and grow. Set up a few details so your
          POJAX experience can become more relevant to you.
        </p>

        <div className="mt-8 space-y-3 text-left text-sm text-slate-300">
          <p>✓ Set your location</p>
          <p>✓ Choose your interests</p>
          <p>✓ Continue to your dashboard</p>
        </div>

        <Link
          href="/onboarding/location"
          className="mt-9 flex min-h-12 w-full items-center justify-center rounded-xl bg-cyan-400 px-5 py-3 text-center font-bold text-[#061426] transition hover:bg-cyan-300"
        >
          Continue
        </Link>

        <p className="mt-5 text-xs text-slate-500">
          You can review your account settings later.
        </p>
      </section>
    </main>
  );
}