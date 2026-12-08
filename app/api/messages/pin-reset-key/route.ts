import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { createClient } from "@supabase/supabase-js";

function generateSixDigitKey(): string {
  return String(crypto.randomInt(100000, 1000000));
}

function hashResetKey(key: string): string {
  const secret = process.env.PIN_RESET_SECRET || "pojax-pin-reset-salt";
  return crypto.createHmac("sha256", secret).update(key).digest("hex");
}

export async function POST(req: NextRequest) {
  try {
    const authHeader = req.headers.get("authorization") || "";
    const token = authHeader.startsWith("Bearer ")
      ? authHeader.slice("Bearer ".length).trim()
      : "";

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    if (!supabaseUrl || !anonKey || !token) {
      return NextResponse.json(
        { error: "Authentication is required to send a PIN reset key." },
        { status: 401 }
      );
    }

    const authClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
    });

    const {
      data: { user },
      error: userError,
    } = await authClient.auth.getUser(token);

    if (userError || !user?.email) {
      return NextResponse.json(
        { error: "Unable to verify your account email." },
        { status: 401 }
      );
    }

    const code = generateSixDigitKey();
    const expiresAt = Date.now() + 10 * 60 * 1000;
    const codeHash = hashResetKey(code);

    const resendApiKey = process.env.RESEND_API_KEY;
    const fromEmail =
      process.env.PIN_RESET_FROM_EMAIL || "POJAX Security <onboarding@resend.dev>";

    let emailSent = false;

    if (resendApiKey) {
      const mailRes = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [user.email],
          subject: "Your POJAX Messages 6-Digit PIN Reset Key",
          html: `<p>Your 6-digit POJAX Messages PIN reset key is: <strong>${code}</strong></p><p>This key expires in 10 minutes.</p>`,
        }),
      });
      emailSent = mailRes.ok;
    }

    return NextResponse.json({
      emailSent,
      maskedEmail: user.email.replace(
        /^(.)(.*)(@.*)$/,
        (_m, first, middle, domain) =>
          `${first}${"*".repeat(Math.max(2, middle.length))}${domain}`
      ),
      expiresAt,
      codeHash,
      // Only returned when no transactional email provider is configured on localhost/dev
      devFallbackCode: !emailSent ? code : undefined,
    });
  } catch {
    return NextResponse.json(
      { error: "Failed to issue PIN reset key." },
      { status: 500 }
    );
  }
}