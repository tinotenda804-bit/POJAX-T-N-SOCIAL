"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase";

type EmailConfirmationGateProps = {
  children: React.ReactNode;
};

export default function EmailConfirmationGate({
  children,
}: EmailConfirmationGateProps) {
  const supabase = useMemo(() => createClient(), []);

  const [checking, setChecking] = useState(true);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [isConfirmed, setIsConfirmed] = useState(false);
  const [resending, setResending] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  const verifyCurrentSession = useCallback(async () => {
    setChecking(true);
    setErrorMessage("");

    try {
      const {
        data: { user },
        error,
      } = await supabase.auth.getUser();

      if (error || !user) {
        setUserEmail(null);
        setIsConfirmed(false);
        return;
      }

      setUserEmail(user.email ?? null);
      const confirmed = Boolean(user.email_confirmed_at);

      if (!confirmed) {
        // Reject unconfirmed accounts from acting as active platform users
        await supabase.auth.signOut();
        setIsConfirmed(false);
        setErrorMessage(
          "Your email is not confirmed yet. Confirm your email within 4 hours of signing up so your account is not removed."
        );
      } else {
        setIsConfirmed(true);
      }
    } finally {
      setChecking(false);
    }
  }, [supabase]);

  useEffect(() => {
    void verifyCurrentSession();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      const sessionUser = session?.user ?? null;
      if (!sessionUser) {
        setUserEmail(null);
        setIsConfirmed(false);
        return;
      }
      if (!sessionUser.email_confirmed_at) {
        void supabase.auth.signOut();
        setUserEmail(sessionUser.email ?? null);
        setIsConfirmed(false);
        setErrorMessage(
          "Unconfirmed accounts cannot access POJAX. Please confirm your email first."
        );
      } else {
        setUserEmail(sessionUser.email ?? null);
        setIsConfirmed(true);
        setErrorMessage("");
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, [supabase, verifyCurrentSession]);

  async function handleResendConfirmation() {
    if (!userEmail || resending) return;
    setResending(true);
    setStatusMessage("");
    setErrorMessage("");

    try {
      const redirectTo =
        typeof window !== "undefined"
          ? `${window.location.origin}/auth/callback`
          : undefined;

      const { error } = await supabase.auth.resend({
        type: "signup",
        email: userEmail,
        options: redirectTo ? { emailRedirectTo: redirectTo } : undefined,
      });

      if (error) {
        setErrorMessage(error.message);
      } else {
        setStatusMessage(
          `Confirmation email sent to ${userEmail}. Check your Inbox and Spam/Junk folder.`
        );
      }
    } finally {
      setResending(false);
    }
  }

  if (checking) {
    return (
      <div className="flex min-h-[200px] items-center justify-center rounded-2xl border border-slate-800 bg-[#0b1324] p-6 text-sm text-slate-300">
        Checking email confirmation...
      </div>
    );
  }

  if (!isConfirmed && userEmail) {
    return (
      <div className="mx-auto my-6 max-w-md rounded-2xl border border-rose-500/40 bg-[#0f172a] p-5 text-white shadow-xl">
        <h2 className="text-base font-extrabold text-rose-300">
          Email Confirmation Required
        </h2>
        <p className="mt-2 text-xs leading-relaxed text-slate-300">
          The account for <span className="font-bold text-white">{userEmail}</span>{" "}
          is not confirmed yet and cannot use POJAX. Unconfirmed accounts are
          automatically rejected and removed after <strong>4 hours</strong>.
        </p>

        {errorMessage && (
          <p className="mt-3 rounded-xl bg-rose-950/80 p-2.5 text-xs text-rose-200">
            {errorMessage}
          </p>
        )}

        {statusMessage && (
          <p className="mt-3 rounded-xl bg-emerald-950/80 p-2.5 text-xs text-emerald-200">
            {statusMessage}
          </p>
        )}

        <div className="mt-4 flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={resending}
            onClick={() => void handleResendConfirmation()}
            className="rounded-full bg-sky-400 px-4 py-2 text-xs font-black text-slate-950 hover:bg-sky-300 disabled:opacity-50"
          >
            {resending ? "Sending..." : "Resend Confirmation Email"}
          </button>

          <button
            type="button"
            onClick={() => void verifyCurrentSession()}
            className="rounded-full bg-slate-800 px-4 py-2 text-xs font-bold text-slate-200 hover:bg-slate-700"
          >
            I Confirmed My Email
          </button>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}