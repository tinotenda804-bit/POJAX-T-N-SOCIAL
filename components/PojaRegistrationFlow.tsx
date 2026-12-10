"use client";

import React, { useMemo, useState } from "react";
import { createClient } from "@/lib/supabase";
import {
  AccountCategory,
  evaluateAgeFromDob,
  validateAndNormalizeName,
} from "@/lib/pojoxRegistration";

type StepNumber = 1 | 2 | 3;

export default function PojaRegistrationFlow() {
  const supabase = useMemo(() => createClient(), []);

  const [step, setStep] = useState<StepNumber>(1);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const [dateOfBirth, setDateOfBirth] = useState("");
  const [country, setCountry] = useState("Malawi");
  const [location, setLocation] = useState("");

  const [accountType, setAccountType] = useState<AccountCategory>("personal");
  const [businessOrProfessionName, setBusinessOrProfessionName] = useState("");

  const [errorMsg, setErrorMsg] = useState("");
  const [infoMsg, setInfoMsg] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [completedEmail, setCompletedEmail] = useState<string | null>(null);

  async function handleStage1Next(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg("");
    setInfoMsg("");

    const nameCheck = validateAndNormalizeName(fullName);
    if (!nameCheck.valid) {
      setErrorMsg(nameCheck.error || "Invalid name.");
      return;
    }

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes("@")) {
      setErrorMsg("Please enter a valid email address.");
      return;
    }

    if (password.length < 8) {
      setErrorMsg("Password must be at least 8 characters.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/check-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: cleanEmail }),
      });
      const checkData = await res.json();

      if (!checkData?.allowed) {
        setErrorMsg(checkData?.message || "This email is already used.");
        return;
      }

      setFullName(nameCheck.normalized);
      setEmail(cleanEmail);
      setStep(2);
    } catch {
      setErrorMsg("Unable to verify email availability right now.");
    } finally {
      setSubmitting(false);
    }
  }

  function handleStage2Next(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg("");
    setInfoMsg("");

    const ageInfo = evaluateAgeFromDob(dateOfBirth);
    if (!ageInfo.validDate) {
      setErrorMsg(ageInfo.error || "Invalid date of birth.");
      return;
    }

    if (!ageInfo.meets17With6MonthGrace) {
      setErrorMsg(
        "Registration requires being at least 18 years old (or 17 turning 18 within 6 months where permitted)."
      );
      return;
    }

    if (ageInfo.turns18Within6Months) {
      setInfoMsg(
        "Age calculated from date of birth: 17 (turning 18 within 6 months)."
      );
    }

    setStep(3);
  }

  async function handleStage3Submit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;

    setErrorMsg("");
    setInfoMsg("");

    const nameCheck = validateAndNormalizeName(fullName);
    if (!nameCheck.valid) {
      setErrorMsg(nameCheck.error || "Invalid name.");
      setStep(1);
      return;
    }

    const ageInfo = evaluateAgeFromDob(dateOfBirth);
    if (!ageInfo.validDate || !ageInfo.meets17With6MonthGrace) {
      setErrorMsg(ageInfo.error || "Date of birth does not meet age eligibility.");
      setStep(2);
      return;
    }

    if (
      (accountType === "business" || accountType === "professional") &&
      !businessOrProfessionName.trim()
    ) {
      setErrorMsg(
        `Please enter your ${
          accountType === "business" ? "business" : "professional"
        } name.`
      );
      return;
    }

    setSubmitting(true);
    try {
      const checkRes = await fetch("/api/auth/check-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const checkData = await checkRes.json();
      if (!checkData?.allowed) {
        setErrorMsg(checkData?.message || "This email is already used.");
        setStep(1);
        return;
      }

      const redirectTo =
        typeof window !== "undefined"
          ? `${window.location.origin}/auth/callback`
          : undefined;

      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: redirectTo,
          data: {
            full_name: nameCheck.normalized,
            date_of_birth: dateOfBirth,
            account_type: accountType,
            country: country.trim() || null,
            location: location.trim() || null,
            business_or_profession_name:
              businessOrProfessionName.trim() || null,
          },
        },
      });

      if (error) {
        setErrorMsg(error.message);
        return;
      }

      if (data.user?.id) {
        await supabase.from("profiles").upsert(
          {
            id: data.user.id,
            full_name: nameCheck.normalized,
            date_of_birth: dateOfBirth,
            account_type: accountType,
            country: country.trim() || null,
            location: location.trim() || null,
          },
          { onConflict: "id" }
        );
      }

      setCompletedEmail(email);
    } finally {
      setSubmitting(false);
    }
  }

  if (completedEmail) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-sky-500/40 bg-[#0f172a] p-6 text-white shadow-xl">
        <h2 className="text-lg font-extrabold text-sky-300">
          Confirm Your Email for PojaX T-N
        </h2>
        <p className="mt-2 text-xs leading-relaxed text-slate-300">
          We sent a confirmation link/code to{" "}
          <strong className="text-white">{completedEmail}</strong>. Please confirm
          your email within <strong>4 hours</strong>—unconfirmed accounts are
          automatically rejected and removed after 4 hours.
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md rounded-2xl border border-slate-800 bg-[#0f172a] p-5 text-white shadow-xl">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h1 className="text-lg font-extrabold text-white">PojaX T-N</h1>
          <p className="text-xs text-slate-400">
            Stage {step} of 3:{" "}
            {step === 1
              ? "Basic Registration"
              : step === 2
              ? "Personal Details & Age"
              : "Account Type & Details"}
          </p>
        </div>
        <span className="rounded-full bg-sky-500/15 px-2.5 py-1 text-[11px] font-bold text-sky-300">
          {step}/3
        </span>
      </div>

      {errorMsg && (
        <p className="mb-3 rounded-xl border border-rose-500/40 bg-rose-950/70 p-2.5 text-xs text-rose-200">
          {errorMsg}
        </p>
      )}

      {infoMsg && (
        <p className="mb-3 rounded-xl border border-sky-500/30 bg-sky-950/50 p-2.5 text-xs text-sky-200">
          {infoMsg}
        </p>
      )}

      {step === 1 && (
        <form onSubmit={handleStage1Next} className="space-y-3.5">
          <div>
            <label className="block text-xs font-bold text-slate-300">
              Full Name
            </label>
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g. Tinotenda Chigumula or Dr. Chigumula"
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white outline-none focus:border-sky-400"
            />
            <p className="mt-1 text-[11px] text-slate-400">
              Up to 3 name parts; optional title (Dr., Prof., Mr., Mrs., Ms.,
              Rev.) at the start only; no emojis.
            </p>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-300">
              Email Address
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white outline-none focus:border-sky-400"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-300">
              Password
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 8 characters"
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white outline-none focus:border-sky-400"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-xl bg-sky-400 py-2.5 text-xs font-black text-slate-950 hover:bg-sky-300 disabled:opacity-50"
          >
            {submitting ? "Checking Email..." : "Continue to Stage 2"}
          </button>
        </form>
      )}

      {step === 2 && (
        <form onSubmit={handleStage2Next} className="space-y-3.5">
          <div>
            <label className="block text-xs font-bold text-slate-300">
              Date of Birth
            </label>
            <input
              type="date"
              value={dateOfBirth}
              onChange={(e) => setDateOfBirth(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white outline-none focus:border-sky-400"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-bold text-slate-300">
                Country
              </label>
              <input
                type="text"
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white outline-none focus:border-sky-400"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-300">
                City / Area
              </label>
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="e.g. Lilongwe"
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white outline-none focus:border-sky-400"
              />
            </div>
          </div>

          <div className="flex gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="w-1/3 rounded-xl border border-slate-700 bg-slate-800 py-2.5 text-xs font-bold text-slate-200 hover:bg-slate-700"
            >
              Back
            </button>
            <button
              type="submit"
              className="w-2/3 rounded-xl bg-sky-400 py-2.5 text-xs font-black text-slate-950 hover:bg-sky-300"
            >
              Continue to Stage 3
            </button>
          </div>
        </form>
      )}

      {step === 3 && (
        <form onSubmit={handleStage3Submit} className="space-y-3.5">
          <div>
            <label className="block text-xs font-bold text-slate-300">
              Account Type
            </label>
            <div className="mt-1.5 grid grid-cols-3 gap-2">
              {(
                [
                  { id: "personal", label: "Personal" },
                  { id: "business", label: "Business" },
                  { id: "professional", label: "Professional" },
                ] as { id: AccountCategory; label: string }[]
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setAccountType(item.id)}
                  className={`rounded-xl py-2 text-xs font-bold ${
                    accountType === item.id
                      ? "bg-sky-400 text-slate-950"
                      : "bg-slate-800 text-slate-200 hover:bg-slate-700"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {(accountType === "business" || accountType === "professional") && (
            <div>
              <label className="block text-xs font-bold text-slate-300">
                {accountType === "business"
                  ? "Business Name"
                  : "Profession / Specialty"}
              </label>
              <input
                type="text"
                value={businessOrProfessionName}
                onChange={(e) => setBusinessOrProfessionName(e.target.value)}
                placeholder={
                  accountType === "business"
                    ? "Enter your business name"
                    : "e.g. Author, Educator, Developer"
                }
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white outline-none focus:border-sky-400"
              />
            </div>
          )}

          <div className="flex gap-2.5 pt-1">
            <button
              type="button"
              disabled={submitting}
              onClick={() => setStep(2)}
              className="w-1/3 rounded-xl border border-slate-700 bg-slate-800 py-2.5 text-xs font-bold text-slate-200 hover:bg-slate-700 disabled:opacity-50"
            >
              Back
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="w-2/3 rounded-xl bg-sky-400 py-2.5 text-xs font-black text-slate-950 hover:bg-sky-300 disabled:opacity-50"
            >
              {submitting ? "Creating Account..." : "Complete Registration"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}