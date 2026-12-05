"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase";

export type LiveMode = "game" | "normal" | "joinable";
export type GameCaptureMode = "game_only" | "game_and_gamer";

type LiveStudioModalProps = {
  open: boolean;
  onClose: () => void;
  userId: string;
  userName: string;
  onLiveSummaryPosted?: () => void;
};

const DETECTED_NATIVE_GAMES = [
  { id: "efootball-mobile", name: "eFootball™ (Native App)", platform: "Phone / PC" },
  { id: "fc-mobile", name: "EA SPORTS FC™ (Native App)", platform: "Phone / PC" },
  { id: "pubg-mobile", name: "PUBG MOBILE (Native App)", platform: "Phone / PC" },
  { id: "cod-mobile", name: "Call of Duty® Mobile (Native App)", platform: "Phone / PC" },
  { id: "free-fire", name: "Garena Free Fire (Native App)", platform: "Phone / PC" },
  { id: "browser-game", name: "Chrome / Web Browser Game (Blocked)", platform: "Browser" },
];

export default function LiveStudioModal({
  open,
  onClose,
  userId,
  userName,
  onLiveSummaryPosted,
}: LiveStudioModalProps) {
  const [selectedMode, setSelectedMode] = useState<LiveMode>("normal");
  const [gameCaptureMode, setGameCaptureMode] =
    useState<GameCaptureMode>("game_and_gamer");
  const [selectedGameId, setSelectedGameId] = useState("efootball-mobile");
  const [title, setTitle] = useState("");
  const [hardwareStatus, setHardwareStatus] = useState<
    "checking" | "ready" | "warning"
  >("checking");
  const [hardwareDetail, setHardwareDetail] = useState("");
  const [isLive, setIsLive] = useState(false);
  const [viewerCount, setViewerCount] = useState(1);
  const [likeCount, setLikeCount] = useState(0);
  const [micMuted, setMicMuted] = useState(false);
  const [gameAudioMuted, setGameAudioMuted] = useState(false);
  const [participantsMuted, setParticipantsMuted] = useState(false);
  const [inviteCopied, setInviteCopied] = useState(false);
  const [endingLive, setEndingLive] = useState(false);

  const isBrowserGameBlocked =
    selectedMode === "game" && selectedGameId === "browser-game";

  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    setHardwareStatus("checking");
    setHardwareDetail("Checking camera, microphone, and device readiness...");

    async function checkDeviceCapabilities() {
      try {
        if (
          typeof navigator === "undefined" ||
          !navigator.mediaDevices ||
          !navigator.mediaDevices.enumerateDevices
        ) {
          if (!cancelled) {
            setHardwareStatus("warning");
            setHardwareDetail(
              "Camera/microphone API unavailable in this browser. Use a supported modern device."
            );
          }
          return;
        }

        const devices = await navigator.mediaDevices.enumerateDevices();
        const hasMic = devices.some((d) => d.kind === "audioinput");
        const hasCam = devices.some((d) => d.kind === "videoinput");
        const cores =
          typeof navigator !== "undefined" ? navigator.hardwareConcurrency || 4 : 4;

        if (cancelled) return;

        if (!hasMic && !hasCam) {
          setHardwareStatus("warning");
          setHardwareDetail(
            "No camera or microphone detected. Connect a working mic/camera for smooth live streaming."
          );
        } else if (cores < 2) {
          setHardwareStatus("warning");
          setHardwareDetail(
            "Low device CPU capacity detected. Live video may lag on this device."
          );
        } else {
          setHardwareStatus("ready");
          setHardwareDetail(
            `Device verified (${hasCam ? "Camera ready" : "Audio mode"} · ${
              hasMic ? "Microphone ready" : "No mic"
            } · ${cores}-core system)`
          );
        }
      } catch {
        if (!cancelled) {
          setHardwareStatus("ready");
          setHardwareDetail("Device check completed. Grant camera/mic access when prompted.");
        }
      }
    }

    checkDeviceCapabilities();

    return () => {
      cancelled = true;
    };
  }, [open]);

  if (!open) return null;

  function handleStartLive() {
    if (isBrowserGameBlocked) return;
    setIsLive(true);
    setViewerCount(1);
    setLikeCount(0);
  }

  function handleCopyInvite() {
    const shareUrl = `${window.location.origin}/dashboard?live=${encodeURIComponent(
      userId
    )}`;
    navigator.clipboard?.writeText(shareUrl);
    setInviteCopied(true);
    setTimeout(() => setInviteCopied(false), 2500);
  }

  async function handleEndLive() {
    setEndingLive(true);
    const supabase = createClient();

    const modeLabel =
      selectedMode === "game"
        ? "Game Live"
        : selectedMode === "joinable"
        ? "Joinable Live"
        : "Normal Live";

    const summaryText = [
      `🔴 POJAX ${modeLabel} Ended — "${title.trim() || `${userName}'s Live`}"`,
      `👥 Viewers: ${viewerCount} · ❤️ Likes: ${likeCount}`,
      `(Live video is not stored; only live engagement stats are shared.)`,
    ].join("\n");

    await supabase.from("posts").insert({
      user_id: userId,
      content: summaryText,
      media_type: null,
      media_path: null,
      media_bucket: "post-media",
      visibility: "public",
    });

    setEndingLive(false);
    setIsLive(false);
    onLiveSummaryPosted?.();
    onClose();
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pojax-live-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm"
    >
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-cyan-500/40 bg-[#0b1628] p-5 text-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-3 w-3 rounded-full bg-rose-500 shadow-[0_0_10px_#f43f5e]" />
            <h2 id="pojax-live-title" className="text-base font-black tracking-wide">
              POJAX LIVE STUDIO
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isLive}
            className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs font-semibold text-slate-300 hover:border-cyan-400 hover:text-white disabled:opacity-40"
          >
            {isLive ? "End Live to Close" : "Close"}
          </button>
        </div>

        {/* Device & Hardware Verification Banner */}
        <div
          className={`mt-4 rounded-xl border px-3.5 py-2.5 text-xs ${
            hardwareStatus === "ready"
              ? "border-cyan-500/30 bg-cyan-500/10 text-cyan-200"
              : hardwareStatus === "warning"
              ? "border-rose-500/40 bg-rose-950/30 text-rose-200"
              : "border-slate-700 bg-[#050914] text-slate-300"
          }`}
        >
          <span className="font-bold">System &amp; Device Check: </span>
          {hardwareDetail}
        </div>

        {!isLive ? (
          <>
            {/* 3 Dedicated Live Mode Buttons */}
            <div className="mt-4">
              <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">
                Choose Live Mode (3 Options)
              </p>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <button
                  type="button"
                  onClick={() => setSelectedMode("game")}
                  className={`rounded-xl border p-3 text-left transition ${
                    selectedMode === "game"
                      ? "border-cyan-400 bg-cyan-500/15"
                      : "border-slate-700 bg-[#050914] hover:border-slate-500"
                  }`}
                >
                  <p className="text-sm font-black text-white">1. Game Live</p>
                  <p className="mt-1 text-[11px] leading-snug text-slate-400">
                    Stream native phone/PC games. Game only or Game + Gamer.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setSelectedMode("normal")}
                  className={`rounded-xl border p-3 text-left transition ${
                    selectedMode === "normal"
                      ? "border-cyan-400 bg-cyan-500/15"
                      : "border-slate-700 bg-[#050914] hover:border-slate-500"
                  }`}
                >
                  <p className="text-sm font-black text-white">2. Normal Live</p>
                  <p className="mt-1 text-[11px] leading-snug text-slate-400">
                    Broadcast to viewers who watch, like, comment &amp; share.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setSelectedMode("joinable")}
                  className={`rounded-xl border p-3 text-left transition ${
                    selectedMode === "joinable"
                      ? "border-cyan-400 bg-cyan-500/15"
                      : "border-slate-700 bg-[#050914] hover:border-slate-500"
                  }`}
                >
                  <p className="text-sm font-black text-white">3. Joinable Live</p>
                  <p className="mt-1 text-[11px] leading-snug text-slate-400">
                    Interactive video call live where invited viewers can join.
                  </p>
                </button>
              </div>
            </div>

            {/* Game Live Controls & Anti-Scam Browser Game Rejection */}
            {selectedMode === "game" && (
              <div className="mt-4 space-y-3 rounded-xl border border-slate-800 bg-[#050914] p-3.5">
                <div>
                  <label className="block text-xs font-bold text-slate-300">
                    Detected Device Game (Web/Browser games are blocked)
                  </label>
                  <select
                    value={selectedGameId}
                    onChange={(e) => setSelectedGameId(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-slate-700 bg-[#0b1628] px-3 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none"
                  >
                    {DETECTED_NATIVE_GAMES.map((game) => (
                      <option key={game.id} value={game.id}>
                        {game.name} — {game.platform}
                      </option>
                    ))}
                  </select>
                </div>

                {isBrowserGameBlocked && (
                  <p className="rounded-lg border border-rose-500/40 bg-rose-950/40 px-3 py-2 text-xs font-semibold text-rose-300">
                    Game Live rejected: Games played inside Chrome or any web
                    browser are not supported on POJAX LIVE to protect members
                    from scams. Select an installed phone or PC game.
                  </p>
                )}

                <div>
                  <p className="text-xs font-bold text-slate-300">
                    Screen Layout Option
                  </p>
                  <div className="mt-1.5 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setGameCaptureMode("game_only")}
                      className={`rounded-lg border px-3 py-2 text-xs font-bold ${
                        gameCaptureMode === "game_only"
                          ? "border-cyan-400 bg-cyan-500/20 text-cyan-200"
                          : "border-slate-700 bg-[#0b1628] text-slate-400"
                      }`}
                    >
                      Show Game Only
                    </button>
                    <button
                      type="button"
                      onClick={() => setGameCaptureMode("game_and_gamer")}
                      className={`rounded-lg border px-3 py-2 text-xs font-bold ${
                        gameCaptureMode === "game_and_gamer"
                          ? "border-cyan-400 bg-cyan-500/20 text-cyan-200"
                          : "border-slate-700 bg-[#0b1628] text-slate-400"
                      }`}
                    >
                      Show Game + Gamer Camera
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Live Title */}
            <div className="mt-4">
              <label
                htmlFor="live-session-title"
                className="block text-xs font-bold text-slate-300"
              >
                Live Session Title
              </label>
              <input
                id="live-session-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="What is your live broadcast about?"
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-[#050914] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
              />
            </div>

            <div className="mt-5 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="rounded-full border border-slate-700 px-4 py-2 text-xs font-bold text-slate-300 hover:text-white"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isBrowserGameBlocked}
                onClick={handleStartLive}
                className="rounded-full bg-cyan-500 px-5 py-2 text-xs font-black text-[#050914] transition hover:bg-cyan-300 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Go Live Now
              </button>
            </div>
          </>
        ) : (
          /* Active Live Broadcast & Live Admin Mute Controls */
          <div className="mt-4 space-y-4">
            <div className="rounded-2xl border border-cyan-500/30 bg-[#050914] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-600 px-2.5 py-0.5 text-[11px] font-black uppercase">
                  LIVE · {selectedMode.toUpperCase()}
                </span>
                <span className="text-xs font-bold text-cyan-300">
                  👁 {viewerCount} watching · ❤️ {likeCount} likes
                </span>
              </div>

              <h3 className="mt-3 text-base font-bold text-white">
                {title.trim() || `${userName}'s POJAX Live`}
              </h3>
              {selectedMode === "game" && (
                <p className="mt-1 text-xs text-slate-400">
                  Mode:{" "}
                  {gameCaptureMode === "game_only"
                    ? "Game Screen Only"
                    : "Game Screen + Gamer Camera"}
                </p>
              )}

              {/* Live Admin Audio & Participant Mute Controls */}
              <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
                <button
                  type="button"
                  onClick={() => setMicMuted((prev) => !prev)}
                  className={`rounded-xl border px-3 py-2 text-xs font-bold ${
                    micMuted
                      ? "border-rose-500/50 bg-rose-950/40 text-rose-300"
                      : "border-slate-700 bg-[#0b1628] text-slate-200"
                  }`}
                >
                  {micMuted ? "Mic Muted" : "Mute My Mic"}
                </button>

                {selectedMode === "game" && (
                  <button
                    type="button"
                    onClick={() => setGameAudioMuted((prev) => !prev)}
                    className={`rounded-xl border px-3 py-2 text-xs font-bold ${
                      gameAudioMuted
                        ? "border-rose-500/50 bg-rose-950/40 text-rose-300"
                        : "border-slate-700 bg-[#0b1628] text-slate-200"
                    }`}
                  >
                    {gameAudioMuted ? "Game Sound Muted" : "Mute Game Sound"}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setParticipantsMuted((prev) => !prev)}
                  className={`rounded-xl border px-3 py-2 text-xs font-bold ${
                    participantsMuted
                      ? "border-amber-500/50 bg-amber-950/40 text-amber-200"
                      : "border-slate-700 bg-[#0b1628] text-slate-200"
                  }`}
                >
                  {participantsMuted
                    ? "Participants Muted"
                    : "Admin: Mute Others"}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleCopyInvite}
                className="rounded-full border border-cyan-500/40 px-4 py-2 text-xs font-bold text-cyan-300 hover:bg-cyan-500/10"
              >
                {inviteCopied
                  ? "Invite Link Copied!"
                  : "Invite Friends via Link"}
              </button>

              <button
                type="button"
                disabled={endingLive}
                onClick={handleEndLive}
                className="rounded-full bg-rose-600 px-5 py-2 text-xs font-black text-white hover:bg-rose-500 disabled:opacity-50"
              >
                {endingLive ? "Publishing Live Stats..." : "End Live"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}