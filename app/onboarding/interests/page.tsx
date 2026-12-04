"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase";

const INTERESTS = [
  "Technology",
  "Programming",
  "Cybersecurity",
  "Music",
  "Entertainment",
  "Sports",
  "Football",
  "Education",
  "Business",
  "News",
  "Photography",
  "Writing",
  "Gaming",
  "Fashion",
  "Science",
  "Art and Design",
];

export default function InterestsPage() {
  const router = useRouter();

  const [selected, setSelected] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [checking, setChecking] = useState(true);
  const [error, setError] = useState("");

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

      setChecking(false);
    }

    checkUser();

    return () => {
      active = false;
    };
  }, [router]);

  function toggleInterest(interest: string) {
    setSelected((current) =>
      current.includes(interest)
        ? current.filter((item) => item !== interest)
        : [...current, interest]
    );
  }

  async function saveInterests() {
    setError("");

    if (selected.length === 0) {
      setError("Please select at least one interest.");
      return;
    }

    setLoading(true);

    try {
      const supabase = createClient();
      const { data: userData, error: userError } =
        await supabase.auth.getUser();

      if (userError || !userData.user) {
        router.replace("/login");
        return;
      }

      const { error: updateError } = await supabase
        .from("profiles")
        .update({ interests: selected })
        .eq("id", userData.user.id);

      if (updateError) {
        setError(updateError.message);
        return;
      }

      router.push("/onboarding/suggested-people");
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  if (checking) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#061426] text-white">
        <p className="text-cyan-300">Loading...</p>
      </main>
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#061426] px-4 py-8 text-white">
      <section className="w-full max-w-2xl rounded-3xl border border-cyan-900/60 bg-[#0b2038] p-5 shadow-2xl sm:p-9">
        <p className="text-xs font-bold tracking-[0.25em] text-cyan-300">
          POJAX SOCIAL
        </p>

        <h1 className="mt-4 text-3xl font-black">Choose your interests.</h1>

        <p className="mt-3 text-sm leading-6 text-slate-300">
          Select the topics you enjoy. You can change your interests later.
        </p>

        <div className="mt-7 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {INTERESTS.map((interest) => {
            const active = selected.includes(interest);

            return (
              <button
                key={interest}
                type="button"
                aria-pressed={active}
                onClick={() => toggleInterest(interest)}
                className={`min-h-12 rounded-xl border px-3 py-3 text-sm font-semibold transition ${
                  active
                    ? "border-cyan-300 bg-cyan-400 text-[#061426]"
                    : "border-slate-700 bg-[#07182d] text-slate-200 hover:border-cyan-500"
                }`}
              >
                {active ? "✓ " : ""}
                {interest}
              </button>
            );
          })}
        </div>

        <p className="mt-5 text-sm text-slate-400">
          {selected.length} selected
        </p>

        {error && (
          <p className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">
            {error}
          </p>
        )}

        <button
          type="button"
          onClick={saveInterests}
          disabled={loading}
          className="mt-7 min-h-12 w-full rounded-xl bg-cyan-400 px-5 py-3 font-bold text-[#061426] transition hover:bg-cyan-300 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading ? "Saving..." : "Save and continue"}
        </button>

        <button
          type="button"
          onClick={() => router.push("/onboarding/location")}
          className="mt-4 min-h-10 w-full text-sm text-slate-400 hover:text-cyan-300"
        >
          Back
        </button>
      </section>
    </main>
  );
}