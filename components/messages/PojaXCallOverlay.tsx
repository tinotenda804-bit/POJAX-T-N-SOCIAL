"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { SupabaseClient } from "@supabase/supabase-js";
import AvatarCircle from "@/components/pojax/AvatarCircle";

export type CallSessionMode = "none" | "voice" | "video";
export type CallStatus =
  | "idle"
  | "calling"
  | "incoming"
  | "connecting"
  | "connected"
  | "ended";

type SignalPayload = {
  type: "offer" | "answer" | "ice" | "hangup" | "decline" | "ringing";
  fromUserId: string;
  toUserId: string;
  mode: "voice" | "video";
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
};

const ICE_SERVERS: RTCConfiguration = {
  iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
  ],
};

function formatCallTimer(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins.toString().padStart(2, "0")}:${secs
    .toString()
    .padStart(2, "0")}`;
}

export default function PojaXCallOverlay({
  supabase,
  currentUserId,
  currentUserName,
  peerId,
  peerName,
  peerAvatarUrl,
  callMode,
  isIncoming = false,
  incomingOffer,
  onCloseCall,
}: {
  supabase: SupabaseClient;
  currentUserId: string | null;
  currentUserName: string;
  peerId: string | null;
  peerName: string;
  peerAvatarUrl: string | null;
  callMode: CallSessionMode;
  isIncoming?: boolean;
  incomingOffer?: RTCSessionDescriptionInit | null;
  onCloseCall: (summaryNote?: string) => void;
}) {
  const [status, setStatus] = useState<CallStatus>("idle");
  const [micOn, setMicOn] = useState(true);
  const [cameraOn, setCameraOn] = useState(callMode === "video");
  const [facingMode, setFacingMode] = useState<"user" | "environment">("user");
  const [speakerBoost, setSpeakerBoost] = useState(true);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [pipCorner, setPipCorner] = useState<"top-right" | "bottom-right">(
    "top-right"
  );

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const channelRef = useRef<ReturnType<SupabaseClient["channel"]> | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const ringAudioCtxRef = useRef<AudioContext | null>(null);

  const stopRingTone = useCallback(() => {
    if (ringAudioCtxRef.current) {
      void ringAudioCtxRef.current.close().catch(() => {});
      ringAudioCtxRef.current = null;
    }
  }, []);

  const cleanupMediaAndPeer = useCallback(() => {
    stopRingTone();
    if (localStreamRef.current) {
      for (const track of localStreamRef.current.getTracks()) {
        track.stop();
      }
      localStreamRef.current = null;
    }
    if (pcRef.current) {
      pcRef.current.onicecandidate = null;
      pcRef.current.ontrack = null;
      pcRef.current.onconnectionstatechange = null;
      pcRef.current.close();
      pcRef.current = null;
    }
    remoteStreamRef.current = null;
  }, [stopRingTone]);

  const sendSignal = useCallback(
    async (payload: Omit<SignalPayload, "fromUserId" | "toUserId" | "mode">) => {
      if (!channelRef.current || !currentUserId || !peerId || callMode === "none") {
        return;
      }
      await channelRef.current.send({
        type: "broadcast",
        event: "call-signal",
        payload: {
          ...payload,
          fromUserId: currentUserId,
          toUserId: peerId,
          mode: callMode,
        } satisfies SignalPayload,
      });
    },
    [currentUserId, peerId, callMode]
  );

  const startLocalMedia = useCallback(
    async (wantVideo: boolean, facing: "user" | "environment") => {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: wantVideo
          ? {
              facingMode: facing,
              width: { ideal: 1280 },
              height: { ideal: 720 },
            }
          : false,
      });
      localStreamRef.current = stream;
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
      }
      return stream;
    },
    []
  );

  const buildPeerConnection = useCallback(
    (stream: MediaStream) => {
      const pc = new RTCPeerConnection(ICE_SERVERS);
      pcRef.current = pc;

      for (const track of stream.getTracks()) {
        pc.addTrack(track, stream);
      }

      const remoteStream = new MediaStream();
      remoteStreamRef.current = remoteStream;

      pc.ontrack = (event) => {
        for (const track of event.streams[0]?.getTracks() || [event.track]) {
          remoteStream.addTrack(track);
        }
        if (remoteVideoRef.current) {
          remoteVideoRef.current.srcObject = remoteStream;
        }
        if (remoteAudioRef.current) {
          remoteAudioRef.current.srcObject = remoteStream;
          void remoteAudioRef.current.play().catch(() => {});
        }
      };

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          void sendSignal({
            type: "ice",
            candidate: event.candidate.toJSON(),
          });
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === "connected") {
          stopRingTone();
          setStatus("connected");
        } else if (
          pc.connectionState === "disconnected" ||
          pc.connectionState === "failed" ||
          pc.connectionState === "closed"
        ) {
          cleanupMediaAndPeer();
          onCloseCall("Call ended");
        }
      };

      return pc;
    },
    [sendSignal, stopRingTone, cleanupMediaAndPeer, onCloseCall]
  );

  // Call duration timer
  useEffect(() => {
    if (status !== "connected") return;
    const interval = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [status]);

  // Initialize signaling + call flow when callMode opens
  useEffect(() => {
    if (callMode === "none" || !currentUserId || !peerId) {
      cleanupMediaAndPeer();
      setStatus("idle");
      setElapsedSeconds(0);
      setErrorText(null);
      return;
    }

    let cancelled = false;
    setCameraOn(callMode === "video");
    setMicOn(true);
    setElapsedSeconds(0);
    setErrorText(null);

    const roomIds = [currentUserId, peerId].sort();
    const channelName = `pojax-call-${roomIds[0]}-${roomIds[1]}`;
    const ch = supabase.channel(channelName);
    channelRef.current = ch;

    ch.on("broadcast", { event: "call-signal" }, async ({ payload }) => {
      const msg = payload as SignalPayload;
      if (!msg || msg.toUserId !== currentUserId || msg.fromUserId !== peerId) {
        return;
      }

      if (msg.type === "answer" && msg.sdp && pcRef.current) {
        stopRingTone();
        await pcRef.current.setRemoteDescription(
          new RTCSessionDescription(msg.sdp)
        );
        for (const c of pendingIceRef.current) {
          await pcRef.current.addIceCandidate(new RTCIceCandidate(c));
        }
        pendingIceRef.current = [];
        setStatus("connected");
      } else if (msg.type === "ice" && msg.candidate) {
        if (pcRef.current && pcRef.current.remoteDescription) {
          await pcRef.current.addIceCandidate(
            new RTCIceCandidate(msg.candidate)
          );
        } else {
          pendingIceRef.current.push(msg.candidate);
        }
      } else if (msg.type === "decline") {
        cleanupMediaAndPeer();
        onCloseCall(`${peerName} declined the call.`);
      } else if (msg.type === "hangup") {
        cleanupMediaAndPeer();
        onCloseCall("Call ended.");
      }
    });

    ch.subscribe(async (subStatus) => {
      if (subStatus !== "SUBSCRIBED" || cancelled) return;

      if (isIncoming) {
        setStatus("incoming");
        return;
      }

      try {
        setStatus("calling");
        const stream = await startLocalMedia(callMode === "video", "user");
        if (cancelled) return;
        const pc = buildPeerConnection(stream);
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        await sendSignal({ type: "offer", sdp: offer });
      } catch {
        setErrorText(
          "Allow microphone and camera permissions in your browser to place calls."
        );
      }
    });

    return () => {
      cancelled = true;
      channelRef.current = null;
      void supabase.removeChannel(ch);
      cleanupMediaAndPeer();
    };
  }, [
    callMode,
    currentUserId,
    peerId,
    peerName,
    isIncoming,
    supabase,
    startLocalMedia,
    buildPeerConnection,
    sendSignal,
    stopRingTone,
    cleanupMediaAndPeer,
    onCloseCall,
  ]);

  async function handleAcceptIncomingCall() {
    if (!incomingOffer || callMode === "none") return;
    try {
      setStatus("connecting");
      const stream = await startLocalMedia(callMode === "video", facingMode);
      const pc = buildPeerConnection(stream);
      await pc.setRemoteDescription(new RTCSessionDescription(incomingOffer));
      for (const c of pendingIceRef.current) {
        await pc.addIceCandidate(new RTCIceCandidate(c));
      }
      pendingIceRef.current = [];
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await sendSignal({ type: "answer", sdp: answer });
      setStatus("connected");
    } catch {
      setErrorText(
        "Could not access microphone/camera to answer this call."
      );
    }
  }

  async function handleDeclineIncomingCall() {
    await sendSignal({ type: "decline" });
    cleanupMediaAndPeer();
    onCloseCall("Call declined.");
  }

  async function handleEndCall() {
    await sendSignal({ type: "hangup" });
    const durationNote =
      elapsedSeconds > 0
        ? `${callMode === "video" ? "Video" : "Voice"} call (${formatCallTimer(
            elapsedSeconds
          )})`
        : undefined;
    cleanupMediaAndPeer();
    onCloseCall(durationNote);
  }

  function handleToggleMic() {
    const next = !micOn;
    setMicOn(next);
    if (localStreamRef.current) {
      for (const track of localStreamRef.current.getAudioTracks()) {
        track.enabled = next;
      }
    }
  }

  function handleToggleCamera() {
    const next = !cameraOn;
    setCameraOn(next);
    if (localStreamRef.current) {
      for (const track of localStreamRef.current.getVideoTracks()) {
        track.enabled = next;
      }
    }
  }

  async function handleFlipCamera() {
    if (callMode !== "video" || !localStreamRef.current || !pcRef.current) return;
    const nextFacing = facingMode === "user" ? "environment" : "user";
    setFacingMode(nextFacing);

    try {
      const newStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: nextFacing },
        audio: false,
      });
      const newVideoTrack = newStream.getVideoTracks()[0];
      if (!newVideoTrack) return;

      const sender = pcRef.current
        .getSenders()
        .find((s) => s.track?.kind === "video");
      if (sender) {
        await sender.replaceTrack(newVideoTrack);
      }

      for (const oldTrack of localStreamRef.current.getVideoTracks()) {
        oldTrack.stop();
        localStreamRef.current.removeTrack(oldTrack);
      }
      localStreamRef.current.addTrack(newVideoTrack);

      if (localVideoRef.current) {
        localVideoRef.current.srcObject = localStreamRef.current;
      }
    } catch {
      // Single camera device fallback
    }
  }

  if (callMode === "none") return null;

  const isVideo = callMode === "video";

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-between bg-[#050914] text-white select-none">
      {/* Hidden audio element to ensure remote voice plays clearly */}
      <audio
        ref={remoteAudioRef}
        autoPlay
        playsInline
        muted={!speakerBoost}
        className="hidden"
      />

      {/* Full-Screen Remote Video Background (when Video Call) */}
      {isVideo && (
        <div className="absolute inset-0 bg-[#050914]">
          <video
            ref={remoteVideoRef}
            autoPlay
            playsInline
            className="h-full w-full object-cover"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#050914]/80 via-transparent to-[#050914]/90" />
        </div>
      )}

      {/* Top Call Header */}
      <div className="relative z-10 flex items-center justify-between px-5 pt-6">
        <div className="space-y-0.5">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#06b6d4]/40 bg-[#0b1628]/90 px-3 py-1 text-[11px] font-bold text-[#67e8f9]">
            <span className="h-2 w-2 animate-pulse rounded-full bg-[#06b6d4]" />
            <span>
              POJAX T-N {isVideo ? "Video Call" : "Voice Call"}
            </span>
          </span>
          <h2 className="pt-1 text-lg font-black text-white">{peerName}</h2>
          <p className="text-xs font-semibold text-[#94a3b8]">
            {status === "calling"
              ? "Calling..."
              : status === "incoming"
              ? `Incoming ${isVideo ? "video" : "voice"} call...`
              : status === "connecting"
              ? "Connecting..."
              : status === "connected"
              ? formatCallTimer(elapsedSeconds)
              : "Ended"}
          </p>
        </div>

        {/* Floating Corner Picture-in-Picture Self Video (Video Call Only) */}
        {isVideo && (
          <button
            type="button"
            onClick={() =>
              setPipCorner((prev) =>
                prev === "top-right" ? "bottom-right" : "top-right"
              )
            }
            title="Tap to move your camera window"
            className={`overflow-hidden rounded-2xl border-2 border-[#06b6d4] bg-[#0b1628] shadow-2xl transition-all ${
              pipCorner === "top-right"
                ? "h-36 w-24 sm:h-44 sm:w-32"
                : "fixed bottom-32 right-5 z-20 h-36 w-24 sm:h-44 sm:w-32"
            }`}
          >
            {cameraOn ? (
              <video
                ref={localVideoRef}
                autoPlay
                muted
                playsInline
                className="h-full w-full -scale-x-100 object-cover"
              />
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center bg-[#0b1628] p-2 text-center">
                <AvatarCircle
                  name={currentUserName}
                  avatarUrl={null}
                  sizeClassName="h-10 w-10"
                />
                <span className="mt-1 text-[10px] font-bold text-[#94a3b8]">
                  Camera Off
                </span>
              </div>
            )}
          </button>
        )}
      </div>

      {/* Center Avatar & Pulsing Ring (Voice Call or Ringing Video Call) */}
      {(!isVideo || status !== "connected") && (
        <div className="relative z-10 flex flex-col items-center justify-center px-6 text-center">
          <div className="relative flex items-center justify-center">
            <span className="absolute h-36 w-36 animate-ping rounded-full bg-[#06b6d4]/20" />
            <span className="absolute h-32 w-32 rounded-full border border-[#06b6d4]/40 bg-[#0b1628]/70" />
            <AvatarCircle
              name={peerName}
              avatarUrl={peerAvatarUrl}
              sizeClassName="relative h-28 w-28"
            />
          </div>
          <p className="mt-5 text-xl font-black text-white">{peerName}</p>
          <p className="mt-1 text-xs font-bold text-[#67e8f9]">
            {status === "calling"
              ? "Ringing..."
              : status === "incoming"
              ? `Incoming ${isVideo ? "video" : "voice"} call`
              : status === "connecting"
              ? "Securing media stream..."
              : formatCallTimer(elapsedSeconds)}
          </p>
          {errorText && (
            <p className="mt-3 max-w-xs rounded-xl border border-rose-500/40 bg-rose-950/70 px-3 py-2 text-xs text-rose-200">
              {errorText}
            </p>
          )}
        </div>
      )}

      {/* Bottom Call Controls Bar */}
      <div className="relative z-10 mx-auto w-full max-w-md px-5 pb-8">
        {status === "incoming" ? (
          <div className="flex items-center justify-around rounded-3xl border border-slate-800 bg-[#0b1628]/95 p-5 shadow-2xl">
            <button
              type="button"
              onClick={() => void handleDeclineIncomingCall()}
              className="flex flex-col items-center gap-1.5"
            >
              <span className="flex h-14 w-14 items-center justify-center rounded-full bg-rose-600 text-lg font-black text-white shadow-lg hover:bg-rose-500">
                ✕
              </span>
              <span className="text-xs font-bold text-rose-300">Decline</span>
            </button>

            <button
              type="button"
              onClick={() => void handleAcceptIncomingCall()}
              className="flex flex-col items-center gap-1.5"
            >
              <span className="flex h-14 w-14 items-center justify-center rounded-full bg-emerald-500 text-lg font-black text-[#050914] shadow-lg hover:bg-emerald-400">
                ✓
              </span>
              <span className="text-xs font-bold text-emerald-300">Accept</span>
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-around rounded-3xl border border-slate-800 bg-[#0b1628]/95 px-4 py-4 shadow-2xl backdrop-blur">
            {/* Speaker / Audio Output */}
            <button
              type="button"
              onClick={() => setSpeakerBoost((prev) => !prev)}
              className="flex flex-col items-center gap-1"
            >
              <span
                className={`flex h-12 w-12 items-center justify-center rounded-full border text-sm font-black transition ${
                  speakerBoost
                    ? "border-[#06b6d4] bg-[#06b6d4] text-[#050914]"
                    : "border-slate-700 bg-[#050914] text-slate-200"
                }`}
              >
                🔊
              </span>
              <span className="text-[10px] font-bold text-slate-300">
                Speaker
              </span>
            </button>

            {/* Video Toggle / Flip Camera */}
            {isVideo && (
              <>
                <button
                  type="button"
                  onClick={handleToggleCamera}
                  className="flex flex-col items-center gap-1"
                >
                  <span
                    className={`flex h-12 w-12 items-center justify-center rounded-full border text-sm font-black transition ${
                      !cameraOn
                        ? "border-amber-400 bg-amber-400 text-[#050914]"
                        : "border-slate-700 bg-[#050914] text-slate-200"
                    }`}
                  >
                    📷
                  </span>
                  <span className="text-[10px] font-bold text-slate-300">
                    {cameraOn ? "Cam On" : "Cam Off"}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleFlipCamera()}
                  className="flex flex-col items-center gap-1"
                >
                  <span className="flex h-12 w-12 items-center justify-center rounded-full border border-slate-700 bg-[#050914] text-sm font-black text-slate-200 hover:border-[#06b6d4]">
                    🔄
                  </span>
                  <span className="text-[10px] font-bold text-slate-300">
                    Flip
                  </span>
                </button>
              </>
            )}

            {/* Mute Microphone */}
            <button
              type="button"
              onClick={handleToggleMic}
              className="flex flex-col items-center gap-1"
            >
              <span
                className={`flex h-12 w-12 items-center justify-center rounded-full border text-sm font-black transition ${
                  !micOn
                    ? "border-amber-400 bg-amber-400 text-[#050914]"
                    : "border-slate-700 bg-[#050914] text-slate-200"
                }`}
              >
                🎙
              </span>
              <span className="text-[10px] font-bold text-slate-300">
                {micOn ? "Mute" : "Muted"}
              </span>
            </button>

            {/* End Call */}
            <button
              type="button"
              onClick={() => void handleEndCall()}
              className="flex flex-col items-center gap-1"
            >
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-rose-600 text-sm font-black text-white shadow-lg hover:bg-rose-500">
                ✕
              </span>
              <span className="text-[10px] font-bold text-rose-300">End</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}