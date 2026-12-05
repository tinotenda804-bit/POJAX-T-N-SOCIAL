"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase";

type RegistrationDetails = {
  fullName: string;
  email: string;
  phone: string;
  countryName: string;
  countryCode: string;
};

export default function PasswordPage() {
  const router = useRouter();

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setMessage("");

    if (password.length < 8) {
      setMessage("Your password must contain at least 8 characters.");
      return;
    }

    if (password !== confirmPassword) {
      setMessage("Your passwords do not match.");
      return;
    }

    let details: RegistrationDetails;
    let dateOfBirth: string;

    try {
      const savedDetails = sessionStorage.getItem("pojax_registration_details");
      const savedDate = sessionStorage.getItem("pojax_date_of_birth");

      if (!savedDetails || !savedDate) {
        setMessage(
          "Your registration details are missing. Please return to the beginning."
        );
        return;
      }

      details = JSON.parse(savedDetails) as RegistrationDetails;
      dateOfBirth = savedDate;

      if (
        !details.fullName ||
        !details.email ||
        !details.phone ||
        !details.countryName
      ) {
        setMessage(
          "Some personal details are missing. Please check your registration."
        );
        return;
      }
    } catch {
      setMessage("Unable to read your registration details. Please try again.");
      return;
    }

    setLoading(true);

    try {
      const supabase = createClient();

      const { error } = await supabase.auth.signUp({
        email: details.email,
        password,
        options: {
          data: {
            full_name: details.fullName,
            phone: details.phone,
            country: details.countryName,
            country_code: details.countryCode,
            date_of_birth: dateOfBirth,
          },
        },
      });

      if (error) {
        setMessage(error.message);
        return;
      }

      router.push("/verify-email");
    } catch {
      setMessage("Registration could not be completed. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  const inputClass =
    "w-full rounded-lg border border-slate-700 bg-[#050914] p-3 text-white outline-none transition focus:border-cyan-400";

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#050914] px-4 py-10 text-white">
      <div className="w-full max-w-lg rounded-2xl border border-cyan-500/30 bg-[#0b1628] p-6 shadow-2xl shadow-cyan-950/30 sm:p-8">
        <h1 className="text-center text-3xl font-bold tracking-wide text-cyan-400">
          POJAX T-N
        </h1>

        <h2 className="mt-4 text-center text-2xl font-semibold">
          Secure Your Account
        </h2>

        <p className="mt-2 text-center text-sm leading-6 text-slate-400">
          Create a strong password to protect your POJAX account.
        </p>

        <div className="mt-6 flex justify-center gap-2">
          <span className="h-1.5 w-10 rounded-full bg-cyan-400" />
          <span className="h-1.5 w-10 rounded-full bg-cyan-400" />
          <span className="h-1.5 w-10 rounded-full bg-cyan-400" />
        </div>

        <p className="mt-2 text-center text-xs text-slate-500">
          Step 3 of registration
        </p>

        <form onSubmit={handleSubmit} className="mt-8 space-y-5">
          <div>
            <label className="mb-2 block text-sm font-medium">
              Create Password
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={8}
              autoComplete="new-password"
              className={inputClass}
              placeholder="Create a password"
            />
            <p className="mt-2 text-xs text-slate-400">
              Use at least 8 characters. Avoid passwords that are easy to guess.
            </p>
          </div>

          <div>
            <label className="mb-2 block text-sm font-medium">
              Confirm Password
            </label>
            <input
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
              minLength={8}
              autoComplete="new-password"
              className={inputClass}
              placeholder="Enter your password again"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-cyan-500 p-3 font-bold text-[#050914] transition hover:bg-cyan-300 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? "Creating Account..." : "Create Your POJAX Account"}
          </button>

          {message && (
            <p className="break-words text-center text-sm text-rose-300">
              {message}
            </p>
          )}
        </form>
      </div>
    </main>
  );
}