"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase";

export default function LocationPage() {
  const router = useRouter();

  const [city, setCity] = useState("");
  const [country, setCountry] = useState("");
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

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    if (!city.trim() || !country.trim()) {
      setError("Please enter both your city and country.");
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

      const location = `${city.trim()}, ${country.trim()}`;

      const { error: updateError } = await supabase
        .from("profiles")
        .update({
          home_location: location,
          current_location: location,
        })
        .eq("id", userData.user.id);

      if (updateError) {
        setError(updateError.message);
        return;
      }

      router.push("/onboarding/interests");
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
      <section className="w-full max-w-lg rounded-3xl border border-cyan-900/60 bg-[#0b2038] p-5 shadow-2xl sm:p-9">
        <p className="text-xs font-bold tracking-[0.25em] text-cyan-300">
          POJAX SOCIAL
        </p>

        <h1 className="mt-4 text-3xl font-black">Where are you based?</h1>

        <p className="mt-3 text-sm leading-6 text-slate-300">
          Add your home location to help make relevant people and content
          easier to discover.
        </p>

        <form onSubmit={handleSubmit} className="mt-8 space-y-5">
          <div>
            <label htmlFor="city" className="mb-2 block text-sm font-semibold">
              City or town
            </label>
            <input
              id="city"
              value={city}
              onChange={(event) => setCity(event.target.value)}
              placeholder="For example, Lilongwe"
              autoComplete="address-level2"
              required
              className="min-h-12 w-full rounded-xl border border-slate-700 bg-[#07182d] px-4 py-3 text-base text-white outline-none focus:border-cyan-400"
            />
          </div>

          <div>
            <label
              htmlFor="country"
              className="mb-2 block text-sm font-semibold"
            >
              Country
            </label>
            <input
              id="country"
              value={country}
              onChange={(event) => setCountry(event.target.value)}
              placeholder="For example, Malawi"
              autoComplete="country-name"
              required
              className="min-h-12 w-full rounded-xl border border-slate-700 bg-[#07182d] px-4 py-3 text-base text-white outline-none focus:border-cyan-400"
            />
          </div>

          {error && (
            <p className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="min-h-12 w-full rounded-xl bg-cyan-400 px-5 py-3 font-bold text-[#061426] transition hover:bg-cyan-300 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? "Saving..." : "Save and continue"}
          </button>
        </form>

        <Link
          href="/onboarding/welcome"
          className="mt-5 block text-center text-sm text-slate-400 hover:text-cyan-300"
        >
          Back
        </Link>
      </section>
    </main>
  );
}
