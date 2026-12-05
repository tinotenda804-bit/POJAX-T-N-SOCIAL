"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase";

type RegistrationDetails = {
  fullName?: string;
  email?: string;
  phone?: string;
  countryName?: string;
  countryCode?: string;
};

export default function VerifyEmailPage() {
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [message, setMessage] = useState("");
  const [infoMessage, setInfoMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    try {
      const savedDetails = sessionStorage.getItem("pojax_registration_details");
      if (savedDetails) {
        const parsed = JSON.parse(savedDetails) as RegistrationDetails;
        if (parsed.email) {
          setEmail(parsed.email);
        }
      }
    } catch {
      // User can still type their email manually if session storage was cleared
    }
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  async function handleVerify(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setMessage("");
    setInfoMessage("");

    const cleanEmail = email.trim().toLowerCase();
    const cleanCode = code.replace(/\D/g, "");

    if (!cleanEmail) {
      setMessage("Please enter the email address you registered with.");
      return;
    }

    if (cleanCode.length !== 6) {
      setMessage("Please enter the 6-digit verification code sent to your email.");
      return;
    }

    setLoading(true);

    try {
      const supabase = createClient();

      const { data, error } = await supabase.auth.verifyOtp({
        email: cleanEmail,
        token: cleanCode,
        type: "signup",
      });

      if (error) {
        setMessage(error.message);
        return;
      }

      // Ensure profile fields (especially date_of_birth) are persisted on profiles
      const userId = data.user?.id;
      if (userId) {
        let parsedDetails: RegistrationDetails = {};
        let savedDob: string | null = null;

        try {
          const rawDetails = sessionStorage.getItem("pojax_registration_details");
          if (rawDetails) {
            parsedDetails = JSON.parse(rawDetails) as RegistrationDetails;
          }
          savedDob = sessionStorage.getItem("pojax_date_of_birth");
        } catch {
          // Ignore storage read errors and fall back to user metadata
        }

        const meta = (data.user?.user_metadata || {}) as Record<string, string>;

        const profileUpdates: Record<string, string> = {};
        const fullName = parsedDetails.fullName || meta.full_name;
        const phone = parsedDetails.phone || meta.phone;
        const country = parsedDetails.countryName || meta.country;
        const dateOfBirth = savedDob || meta.date_of_birth;

        if (fullName) profileUpdates.full_name = fullName;
        if (phone) profileUpdates.phone = phone;
        if (country) profileUpdates.country = country;
        if (dateOfBirth) profileUpdates.date_of_birth = dateOfBirth;

        if (Object.keys(profileUpdates).length > 0) {
          await supabase
            .from("profiles")
            .update(profileUpdates)
            .eq("id", userId);
        }
      }

      // Clean up temporary registration storage
      try {
        sessionStorage.removeItem("pojax_registration_details");
        sessionStorage.removeItem("pojax_date_of_birth");
      } catch {
        // Safe to ignore
      }

      router.push("/onboarding/welcome");
    } catch {
      setMessage("Verification failed. Please check your code and try again.");
    } finally {
      setLoading(false);
    }
  }

  async function handleResendCode() {
    setMessage("");
    setInfoMessage("");

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) {
      setMessage("Enter your email address first so we can resend your code.");
      return;
    }

    setResending(true);

    try {
      const supabase = createClient();
      const { error } = await supabase.auth.resend({
        type: "signup",
        email: cleanEmail,
      });

      if (error) {
        setMessage(error.message);
        return;
      }

      setInfoMessage("A new 6-digit verification code has been sent to your email.");
      setCooldown(60);
    } catch {
      setMessage("Could not resend the verification code. Please try again.");
    } finally {
      setResending(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#050914] px-4 py-10 text-white">
      <div className="w-full max-w-lg rounded-2xl border border-cyan-500/30 bg-[#0b1628] p-6 shadow-2xl shadow-cyan-950/30 sm:p-8">
        <h1 className="text-center text-3xl font-bold tracking-wide text-cyan-400">
          POJAX T-N
        </h1>

        <h2 className="mt-4 text-center text-2xl font-semibold">
          Verify Your Email
        </h2>

        <p className="mt-2 text-center text-sm leading-6 text-slate-400">
          We sent a 6-digit verification code to{" "}
          <span className="font-medium text-white">
            {email || "your email address"}
          </span>
          . Enter the code below to activate your account.
        </p>

        <form onSubmit={handleVerify} className="mt-8 space-y-5">
          {!email && (
            <div>
              <label className="mb-2 block text-sm font-medium">
                Email Address
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoComplete="email"
                className="w-full rounded-lg border border-slate-700 bg-[#050914] p-3 text-white outline-none transition focus:border-cyan-400"
                placeholder="Enter your registered email"
              />
            </div>
          )}

          <div>
            <label className="mb-2 block text-sm font-medium">
              6-Digit Verification Code
            </label>
            <input
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              required
              className="w-full rounded-lg border border-slate-700 bg-[#050914] p-3.5 text-center font-mono text-2xl tracking-[0.5em] text-cyan-300 outline-none transition focus:border-cyan-400"
              placeholder="000000"
            />
          </div>

          <button
            type="submit"
            disabled={loading || code.length !== 6}
            className="w-full rounded-lg bg-cyan-500 p-3 font-bold text-[#050914] transition hover:bg-cyan-300 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? "Verifying Code..." : "Verify & Continue"}
          </button>

          <div className="pt-1 text-center">
            <button
              type="button"
              onClick={handleResendCode}
              disabled={resending || cooldown > 0}
              className="text-sm font-medium text-cyan-400 transition hover:text-cyan-300 disabled:cursor-not-allowed disabled:text-slate-500"
            >
              {resending
                ? "Sending new code..."
                : cooldown > 0
                ? `Resend code in ${cooldown}s`
                : "Didn't receive a code? Resend code"}
            </button>
          </div>

          {infoMessage && (
            <p className="break-words text-center text-sm text-cyan-300">
              {infoMessage}
            </p>
          )}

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