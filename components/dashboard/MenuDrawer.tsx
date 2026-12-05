"use client";

import { useState } from "react";
import Link from "next/link";
import type { DashboardUserProfile } from "@/lib/dashboard/dashboard-types";

type MenuDrawerProps = {
  open: boolean;
  onClose: () => void;
  user: DashboardUserProfile;
  signingOut: boolean;
  onSignOut: (mode: "switch_account" | "remove_device") => void;
};

type MenuSectionId =
  | "main"
  | "account_status"
  | "hobbies"
  | "vacancies"
  | "businesses"
  | "pojax_ai"
  | "save"
  | "my_device"
  | "invite";

const AVAILABLE_HOBBIES = [
  { id: "football", label: "Football & Live Scores", status: "Active" },
  { id: "music", label: "Music & Dancehall", status: "Active" },
  { id: "tech", label: "Technology & Coding", status: "Active" },
  { id: "business", label: "Business & Finance", status: "Active" },
  { id: "makeup", label: "Makeup & Fashion", status: "Growing" },
  { id: "food", label: "Foods & Cooking", status: "Growing" },
  { id: "education", label: "Books & Education", status: "Active" },
  { id: "gaming", label: "Mobile & PC Gaming", status: "Active" },
];

export default function MenuDrawer({
  open,
  onClose,
  user,
  signingOut,
  onSignOut,
}: MenuDrawerProps) {
  const [section, setSection] = useState<MenuSectionId>("main");
  const [graphRange, setGraphRange] = useState<"30d" | "7d" | "1d">("7d");
  const [selectedHobbies, setSelectedHobbies] = useState<string[]>([
    "football",
    "tech",
  ]);
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiMessages, setAiMessages] = useState<
    { role: "user" | "ai"; text: string }[]
  >([
    {
      role: "ai",
      text: "Hello! I am Pojax AI. Ask me anything about POJAX T-N features, or add knowledge notes to train me.",
    },
  ]);
  const [hardFinderEnabled, setHardFinderEnabled] = useState(false);
  const [gpsEnabled, setGpsEnabled] = useState(true);
  const [inviteCopied, setInviteCopied] = useState(false);
  const [logoutChoiceOpen, setLogoutChoiceOpen] = useState(false);

  if (!open) return null;

  const initial = user.displayName.charAt(0).toUpperCase() || "P";

  const statsByRange = {
    "30d": { followers: 128, viewers: 1420, likes: 390, comments: 84 },
    "7d": { followers: 34, viewers: 410, likes: 112, comments: 27 },
    "1d": { followers: 6, viewers: 78, likes: 19, comments: 5 },
  }[graphRange];

  function toggleHobby(id: string) {
    setSelectedHobbies((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  function handleAskPojaxAi(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = aiPrompt.trim();
    if (!trimmed) return;
    setAiMessages((prev) => [
      ...prev,
      { role: "user", text: trimmed },
      {
        role: "ai",
        text: `Pojax AI received: "${trimmed}". Your guidance has been noted for POJAX SOCIAL.`,
      },
    ]);
    setAiPrompt("");
  }

  function handleCopyInvite() {
    const link = `${window.location.origin}/signup?ref=${encodeURIComponent(
      user.id
    )}`;
    navigator.clipboard?.writeText(link);
    setInviteCopied(true);
    setTimeout(() => setInviteCopied(false), 2500);
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="POJAX Menu"
      className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-sm"
    >
      <div className="flex h-full w-full max-w-md flex-col border-l border-cyan-500/30 bg-[#050914] text-white shadow-2xl">
        {/* Top Bar: < MENU */}
        <div className="flex items-center justify-between border-b border-slate-800 bg-[#0b1628] px-4 py-3.5">
          <button
            type="button"
            onClick={() => {
              if (section !== "main") {
                setSection("main");
              } else {
                onClose();
              }
            }}
            className="flex items-center gap-2 text-sm font-black tracking-wide text-cyan-300 hover:text-white"
          >
            <span>&lt;</span>
            <span>{section === "main" ? "MENU" : "BACK TO MENU"}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs font-semibold text-slate-300 hover:border-cyan-400 hover:text-white"
          >
            Close
          </button>
        </div>

        {/* Drawer Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {section === "main" && (
            <>
              {/* 1. My Profile Card */}
              <Link
                href="/profile"
                onClick={onClose}
                className="flex items-center gap-3 rounded-2xl border border-cyan-500/30 bg-[#0b1628] p-3.5 transition hover:border-cyan-400"
              >
                {user.avatarUrl ? (
                  <img
                    src={user.avatarUrl}
                    alt={user.displayName}
                    className="h-12 w-12 rounded-full object-cover"
                  />
                ) : (
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-cyan-500/20 text-base font-black text-cyan-300">
                    {initial}
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-cyan-400">
                    My Profile
                  </p>
                  <p className="truncate text-sm font-black text-white">
                    {user.displayName}
                  </p>
                  <p className="truncate text-xs text-slate-400">
                    Edit profile photo, bio &amp; personal details
                  </p>
                </div>
              </Link>

              {/* Menu Items 2–13 from Menu Dashboard.pdf */}
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => setSection("account_status")}
                  className="flex w-full items-center justify-between rounded-xl border border-slate-800 bg-[#0b1628] px-4 py-3 text-left text-sm font-bold hover:border-cyan-500/40"
                >
                  <span>Account Status</span>
                  <span className="text-xs text-emerald-400">Healthy &gt;</span>
                </button>

                <button
                  type="button"
                  onClick={() => setSection("hobbies")}
                  className="flex w-full items-center justify-between rounded-xl border border-slate-800 bg-[#0b1628] px-4 py-3 text-left text-sm font-bold hover:border-cyan-500/40"
                >
                  <span>My Hobbies</span>
                  <span className="text-xs text-cyan-400">
                    {selectedHobbies.length} selected &raquo;
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setSection("vacancies")}
                  className="flex w-full items-center justify-between rounded-xl border border-slate-800 bg-[#0b1628] px-4 py-3 text-left text-sm font-bold hover:border-cyan-500/40"
                >
                  <span>Vacancies / Jobs</span>
                  <span className="text-xs text-slate-400">PojaRed &gt;</span>
                </button>

                <button
                  type="button"
                  onClick={() => setSection("businesses")}
                  className="flex w-full items-center justify-between rounded-xl border border-slate-800 bg-[#0b1628] px-4 py-3 text-left text-sm font-bold hover:border-cyan-500/40"
                >
                  <span>Businesses</span>
                  <span className="text-xs text-slate-400">Escrow &gt;</span>
                </button>

                <button
                  type="button"
                  onClick={() => setSection("pojax_ai")}
                  className="flex w-full items-center justify-between rounded-xl border border-slate-800 bg-[#0b1628] px-4 py-3 text-left text-sm font-bold hover:border-cyan-500/40"
                >
                  <span>Pojax AI</span>
                  <span className="text-xs text-cyan-400">Assistant &gt;</span>
                </button>

                <button
                  type="button"
                  onClick={() => setSection("save")}
                  className="flex w-full items-center justify-between rounded-xl border border-slate-800 bg-[#0b1628] px-4 py-3 text-left text-sm font-bold hover:border-cyan-500/40"
                >
                  <span>Save (Offline &amp; Cloud)</span>
                  <span className="text-xs text-slate-400">&gt;</span>
                </button>

                <button
                  type="button"
                  onClick={() => setSection("my_device")}
                  className="flex w-full items-center justify-between rounded-xl border border-slate-800 bg-[#0b1628] px-4 py-3 text-left text-sm font-bold hover:border-cyan-500/40"
                >
                  <span>My Device (Hard Phone Finder)</span>
                  <span className="text-xs text-cyan-400">GPS &gt;</span>
                </button>

                <button
                  type="button"
                  onClick={() => setSection("invite")}
                  className="flex w-full items-center justify-between rounded-xl border border-slate-800 bg-[#0b1628] px-4 py-3 text-left text-sm font-bold hover:border-cyan-500/40"
                >
                  <span>Invite Friends</span>
                  <span className="text-xs text-slate-400">Share &gt;</span>
                </button>

                <Link
                  href="/settings"
                  onClick={onClose}
                  className="flex w-full items-center justify-between rounded-xl border border-slate-800 bg-[#0b1628] px-4 py-3 text-sm font-bold hover:border-cyan-500/40"
                >
                  <span>Account Settings</span>
                  <span className="text-xs text-slate-400">&gt;</span>
                </Link>

                <Link
                  href="/privacy"
                  onClick={onClose}
                  className="flex w-full items-center justify-between rounded-xl border border-slate-800 bg-[#0b1628] px-4 py-3 text-sm font-bold hover:border-cyan-500/40"
                >
                  <span>Account Privacy</span>
                  <span className="text-xs text-slate-400">&gt;</span>
                </Link>

                <Link
                  href="/about"
                  onClick={onClose}
                  className="flex w-full items-center justify-between rounded-xl border border-slate-800 bg-[#0b1628] px-4 py-3 text-sm font-bold hover:border-cyan-500/40"
                >
                  <span>About &amp; Report a Problem</span>
                  <span className="text-xs text-slate-400">&gt;</span>
                </Link>

                {/* 13. Log Out with 2 Exact Options */}
                <button
                  type="button"
                  onClick={() => setLogoutChoiceOpen((prev) => !prev)}
                  className="flex w-full items-center justify-between rounded-xl border border-rose-500/40 bg-rose-950/25 px-4 py-3 text-left text-sm font-black text-rose-300 hover:bg-rose-950/45"
                >
                  <span>Log Out</span>
                  <span>&rarr;</span>
                </button>

                {logoutChoiceOpen && (
                  <div className="space-y-2 rounded-xl border border-rose-500/30 bg-[#0b1628] p-3">
                    <button
                      type="button"
                      disabled={signingOut}
                      onClick={() => onSignOut("switch_account")}
                      className="w-full rounded-xl border border-slate-700 bg-[#050914] p-2.5 text-left text-xs hover:border-cyan-400"
                    >
                      <span className="block font-bold text-white">
                        1. Log Out to add another account
                      </span>
                      <span className="text-slate-400">
                        Quick switch (password required again after 24 hours).
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={signingOut}
                      onClick={() => onSignOut("remove_device")}
                      className="w-full rounded-xl border border-rose-500/40 bg-rose-950/30 p-2.5 text-left text-xs hover:bg-rose-950/50"
                    >
                      <span className="block font-bold text-rose-300">
                        2. Log out and remove account on this device
                      </span>
                      <span className="text-slate-400">
                        Removes saved account session immediately.
                      </span>
                    </button>
                  </div>
                )}
              </div>
            </>
          )}

          {/* Account Status & 30d / 7d / 1d Activity Graph */}
          {section === "account_status" && (
            <div className="space-y-4 rounded-2xl border border-slate-800 bg-[#0b1628] p-4">
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-3">
                <p className="text-xs font-bold text-emerald-300">
                  Account Standing: Good &amp; Active
                </p>
                <p className="mt-1 text-xs text-slate-300">
                  No community guideline violations or restrictions. Your account
                  is secure.
                </p>
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between">
                  <p className="text-xs font-bold uppercase text-slate-400">
                    Activity Graph
                  </p>
                  <div className="flex gap-1">
                    {(["30d", "7d", "1d"] as const).map((range) => (
                      <button
                        key={range}
                        type="button"
                        onClick={() => setGraphRange(range)}
                        className={`rounded-lg px-2.5 py-1 text-xs font-bold ${
                          graphRange === range
                            ? "bg-cyan-500 text-[#050914]"
                            : "bg-[#050914] text-slate-400"
                        }`}
                      >
                        {range === "30d"
                          ? "30 Days"
                          : range === "7d"
                          ? "7 Days"
                          : "Per Day"}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="rounded-xl bg-[#050914] p-3">
                    <p className="text-[11px] text-slate-400">Followers</p>
                    <p className="text-lg font-black text-cyan-300">
                      +{statsByRange.followers}
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#050914] p-3">
                    <p className="text-[11px] text-slate-400">Viewers</p>
                    <p className="text-lg font-black text-white">
                      {statsByRange.viewers}
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#050914] p-3">
                    <p className="text-[11px] text-slate-400">Likes</p>
                    <p className="text-lg font-black text-cyan-300">
                      {statsByRange.likes}
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#050914] p-3">
                    <p className="text-[11px] text-slate-400">Comments</p>
                    <p className="text-lg font-black text-white">
                      {statsByRange.comments}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* My Hobbies */}
          {section === "hobbies" && (
            <div className="space-y-3 rounded-2xl border border-slate-800 bg-[#0b1628] p-4">
              <p className="text-xs text-slate-300">
                Choose multiple hobbies to personalize your POJAX feed, football
                results, and news. New hobby categories expand continuously.
              </p>
              <div className="space-y-2">
                {AVAILABLE_HOBBIES.map((hobby) => {
                  const active = selectedHobbies.includes(hobby.id);
                  return (
                    <button
                      key={hobby.id}
                      type="button"
                      onClick={() => toggleHobby(hobby.id)}
                      className={`flex w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-left text-xs font-bold ${
                        active
                          ? "border-cyan-400 bg-cyan-500/15 text-cyan-200"
                          : "border-slate-700 bg-[#050914] text-slate-300"
                      }`}
                    >
                      <span>{hobby.label}</span>
                      <span>{active ? "Selected" : hobby.status}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Vacancies / Jobs */}
          {section === "vacancies" && (
            <div className="space-y-3 rounded-2xl border border-slate-800 bg-[#0b1628] p-4 text-xs">
              <h3 className="text-sm font-black text-cyan-300">
                POJAX Vacancies &amp; Global Jobs
              </h3>
              <p className="leading-relaxed text-slate-300">
                • <strong>Viewing &amp; Creating Vacancies:</strong> Employers
                must verify their National ID, official documents, and{" "}
                <strong>PojaRed Badge</strong> before publishing a vacancy.
              </p>
              <p className="leading-relaxed text-slate-300">
                • <strong>Applying for Jobs:</strong> Free for job seekers.
                Submit your official documents plus 3–4 verified testimonies
                privately to the employer.
              </p>
            </div>
          )}

          {/* Businesses */}
          {section === "businesses" && (
            <div className="space-y-3 rounded-2xl border border-slate-800 bg-[#0b1628] p-4 text-xs">
              <h3 className="text-sm font-black text-cyan-300">
                POJAX Trusted Business Room
              </h3>
              <p className="leading-relaxed text-slate-300">
                Buy and sell high-value items in private trust rooms. Both
                parties lock non-editable agreement documents and capture 2
                camera-verified signatures each for dispute protection.
              </p>
            </div>
          )}

          {/* Pojax AI */}
          {section === "pojax_ai" && (
            <div className="space-y-3 rounded-2xl border border-slate-800 bg-[#0b1628] p-4">
              <h3 className="text-sm font-black text-cyan-300">
                Pojax AI Assistant &amp; Knowledge Feeder
              </h3>
              <div className="max-h-60 space-y-2 overflow-y-auto rounded-xl bg-[#050914] p-3">
                {aiMessages.map((m, idx) => (
                  <div
                    key={idx}
                    className={`rounded-xl px-3 py-2 text-xs ${
                      m.role === "ai"
                        ? "bg-[#0b1628] text-cyan-200"
                        : "bg-cyan-500/20 text-white"
                    }`}
                  >
                    <strong>{m.role === "ai" ? "Pojax AI: " : "You: "}</strong>
                    {m.text}
                  </div>
                ))}
              </div>
              <form onSubmit={handleAskPojaxAi} className="flex gap-2">
                <input
                  type="text"
                  value={aiPrompt}
                  onChange={(e) => setAiPrompt(e.target.value)}
                  placeholder="Ask Pojax AI or teach it platform info..."
                  className="h-9 flex-1 rounded-full border border-slate-700 bg-[#050914] px-3.5 text-xs text-white"
                />
                <button
                  type="submit"
                  className="rounded-full bg-cyan-500 px-4 text-xs font-black text-[#050914]"
                >
                  Send
                </button>
              </form>
            </div>
          )}

          {/* Save */}
          {section === "save" && (
            <div className="space-y-3 rounded-2xl border border-slate-800 bg-[#0b1628] p-4 text-xs">
              <h3 className="text-sm font-black text-cyan-300">Saved Items</h3>
              <p className="text-slate-300">
                • <strong>Save Inside POJAX (Cloud):</strong> Syncs across all
                devices whenever you log in with internet access.
              </p>
              <p className="text-slate-300">
                • <strong>Save Locally:</strong> Keeps a local offline copy on
                this device so you can watch even without mobile data.
              </p>
              <Link
                href="/social#saved"
                onClick={onClose}
                className="inline-block rounded-full bg-cyan-500 px-4 py-2 font-black text-[#050914]"
              >
                Open Saved Posts
              </Link>
            </div>
          )}

          {/* My Device */}
          {section === "my_device" && (
            <div className="space-y-3 rounded-2xl border border-slate-800 bg-[#0b1628] p-4 text-xs">
              <h3 className="text-sm font-black text-cyan-300">
                My Device &amp; Pojax Hard Phone Finder
              </h3>
              <p className="text-slate-300">
                Protect your smartphone against theft. Even if a thief factory
                resets the phone and reinstalls POJAX T-N, Hard Phone Finder
                matches the device hardware serial and alerts your account with
                GPS location.
              </p>
              <div className="flex items-center justify-between rounded-xl bg-[#050914] p-3">
                <span className="font-bold">GPS Location Reporting</span>
                <button
                  type="button"
                  onClick={() => setGpsEnabled((p) => !p)}
                  className={`rounded-full px-3 py-1 font-bold ${
                    gpsEnabled
                      ? "bg-cyan-500 text-[#050914]"
                      : "bg-slate-700 text-slate-300"
                  }`}
                >
                  {gpsEnabled ? "ON" : "OFF"}
                </button>
              </div>
              <div className="flex items-center justify-between rounded-xl bg-[#050914] p-3">
                <span className="font-bold">Pojax Hard Phone Finder</span>
                <button
                  type="button"
                  onClick={() => setHardFinderEnabled((p) => !p)}
                  className={`rounded-full px-3 py-1 font-bold ${
                    hardFinderEnabled
                      ? "bg-emerald-500 text-[#050914]"
                      : "border border-cyan-500/40 text-cyan-300"
                  }`}
                >
                  {hardFinderEnabled ? "Protected" : "Activate"}
                </button>
              </div>
            </div>
          )}

          {/* Invite Friends */}
          {section === "invite" && (
            <div className="space-y-3 rounded-2xl border border-slate-800 bg-[#0b1628] p-4 text-xs">
              <h3 className="text-sm font-black text-cyan-300">
                Invite Friends to POJAX T-N
              </h3>
              <p className="text-slate-300">
                Copy your personal invite link and share via WhatsApp, Facebook,
                or SMS.
              </p>
              <button
                type="button"
                onClick={handleCopyInvite}
                className="w-full rounded-full bg-cyan-500 py-2.5 font-black text-[#050914]"
              >
                {inviteCopied ? "Invite Link Copied!" : "Copy Invite Link"}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}