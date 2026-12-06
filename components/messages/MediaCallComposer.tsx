"use client";

import React, { useEffect, useRef, useState } from "react";
import AvatarCircle from "@/components/pojax/AvatarCircle";
import {
  buildGoogleMapsPinUrl,
  buildGoogleMapsStaticUrl,
  calculateDistanceKm,
  Coordinates,
  formatRealDistance,
  requestDeviceGpsLocation,
} from "@/lib/pojaxLocation";

export type OutgoingMessageDraft = {
  text: string;
  fileName?: string;
  fileSizeLabel?: string;
  fileKind?: "Document" | "Music / Audio" | "Image / Video" | "File";
  fileBlob?: File;
  voiceNoteSeconds?: number;
  voiceNoteBlob?: Blob;
  voiceNoteMimeType?: string;
  mapUrl?: string;
  staticMapUrl?: string | null;
  coords?: Coordinates;
};

type MediaCallComposerProps = {
  recipientName: string;
  recipientHandle: string;
  recipientAvatarUrl?: string | null;
  recipientCoords: Coordinates | null;
  recipientAllowsDistance: boolean;
  presenceText: string;
  isOnline: boolean;
  starred?: boolean;
  onToggleStar?: () => void;
  onToggleSettings?: () => void;
  disabled?: boolean;
  uploading?: boolean;
  blockedReason?: string | null;
  onSendMessage: (draft: OutgoingMessageDraft) => void;
  onLocationCaptured?: (coords: Coordinates) => void;
};

const MAX_FILE_BYTES = 50 * 1024 * 1024; // 50 MB
const MAX_VN_SECONDS = 59; // 59 seconds max

const BLOCKED_EXTENSIONS = [
  ".exe",
  ".bat",
  ".cmd",
  ".msi",
  ".apk",
  ".sh",
  ".ps1",
  ".com",
  ".scr",
  ".vbs",
  ".jar",
];

function classifyFileKind(
  fileName: string,
  mimeType: string
): "Document" | "Music / Audio" | "Image / Video" | "File" {
  const lower = fileName.toLowerCase();
  if (
    mimeType.startsWith("audio/") ||
    /\.(mp3|wav|ogg|m4a|aac|flac)$/.test(lower)
  ) {
    return "Music / Audio";
  }
  if (
    mimeType.startsWith("image/") ||
    mimeType.startsWith("video/") ||
    /\.(jpg|jpeg|png|webp|gif|mp4|mov|webm)$/.test(lower)
  ) {
    return "Image / Video";
  }
  if (/\.(pdf|doc|docx|xls|xlsx|ppt|pptx|txt|csv|md)$/.test(lower)) {
    return "Document";
  }
  return "File";
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(2)} MB`;
}

export default function MediaCallComposer({
  recipientName,
  recipientHandle,
  recipientAvatarUrl = null,
  recipientCoords,
  recipientAllowsDistance,
  presenceText,
  isOnline,
  starred = false,
  onToggleStar,
  onToggleSettings,
  disabled = false,
  uploading = false,
  blockedReason = null,
  onSendMessage,
  onLocationCaptured,
}: MediaCallComposerProps) {
  const [text, setText] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [attachedFile, setAttachedFile] = useState<{
    file: File;
    name: string;
    sizeLabel: string;
    kind: "Document" | "Music / Audio" | "Image / Video" | "File";
  } | null>(null);

  const [isRecordingVn, setIsRecordingVn] = useState(false);
  const [vnSeconds, setVnSeconds] = useState(0);
  const [readyVn, setReadyVn] = useState<{
    seconds: number;
    blob: Blob;
    mimeType: string;
  } | null>(null);

  const [callMode, setCallMode] = useState<"none" | "voice" | "video">("none");
  const [cameraOn, setCameraOn] = useState(true);
  const [micOn, setMicOn] = useState(true);

  const [locMenuOpen, setLocMenuOpen] = useState(false);
  const [myCoords, setMyCoords] = useState<Coordinates | null>(null);
  const [detectingLoc, setDetectingLoc] = useState(false);
  const [distanceAccepted, setDistanceAccepted] = useState(false);
  const [distanceBanner, setDistanceBanner] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const vnSecondsRef = useRef<number>(0);

  const isBlockedChat = disabled || uploading || Boolean(blockedReason);
  const hasTypedText = text.trim().length > 0;

  function cleanupAudioStream() {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
    mediaRecorderRef.current = null;
  }

  useEffect(() => {
    return () => {
      cleanupAudioStream();
    };
  }, []);

  useEffect(() => {
    if (!isRecordingVn) return;
    const timer = window.setInterval(() => {
      setVnSeconds((prev) => {
        const next = prev + 1;
        vnSecondsRef.current = next;
        if (next >= MAX_VN_SECONDS) {
          window.clearInterval(timer);
          if (
            mediaRecorderRef.current &&
            mediaRecorderRef.current.state !== "inactive"
          ) {
            mediaRecorderRef.current.stop();
          }
          setIsRecordingVn(false);
          return MAX_VN_SECONDS;
        }
        return next;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isRecordingVn]);

  function handleTextChange(e: React.ChangeEvent<HTMLInputElement>) {
    const nextValue = e.target.value;
    setText(nextValue);

    if (nextValue.trim().length > 0) {
      if (isRecordingVn) {
        stopVoiceNote();
      }
      if (readyVn) {
        setReadyVn(null);
        setVnSeconds(0);
        vnSecondsRef.current = 0;
      }
    }
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    setErrorMsg(null);
    const file = e.target.files?.[0];
    if (!file) return;

    const lowerName = file.name.toLowerCase();
    if (BLOCKED_EXTENSIONS.some((ext) => lowerName.endsWith(ext))) {
      setErrorMsg(
        "Executable programs and installer files are not allowed in POJAX messages."
      );
      e.target.value = "";
      return;
    }

    if (file.size > MAX_FILE_BYTES) {
      setErrorMsg(
        `File exceeds the 50 MB limit (${formatSize(file.size)} selected).`
      );
      e.target.value = "";
      return;
    }

    setAttachedFile({
      file,
      name: file.name,
      sizeLabel: formatSize(file.size),
      kind: classifyFileKind(file.name, file.type || ""),
    });
  }

  async function startVoiceNote() {
    if (isBlockedChat || hasTypedText) return;
    setErrorMsg(null);
    setReadyVn(null);
    setVnSeconds(0);
    vnSecondsRef.current = 0;
    audioChunksRef.current = [];

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setErrorMsg(
        "Voice note recording is not supported in this browser context."
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const preferredMime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : MediaRecorder.isTypeSupported("audio/mp4")
        ? "audio/mp4"
        : "";

      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const finalMime =
          recorder.mimeType || preferredMime || "audio/webm";
        const blob = new Blob(audioChunksRef.current, { type: finalMime });
        const duration = Math.max(
          1,
          Math.min(MAX_VN_SECONDS, vnSecondsRef.current)
        );
        cleanupAudioStream();
        if (blob.size > 0) {
          setReadyVn({
            seconds: duration,
            blob,
            mimeType: finalMime,
          });
        }
      };

      recorder.start();
      setIsRecordingVn(true);
    } catch {
      cleanupAudioStream();
      setErrorMsg(
        "Microphone permission was denied or unavailable. Allow microphone access to record a VN."
      );
    }
  }

  function stopVoiceNote() {
    setIsRecordingVn(false);
    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state !== "inactive"
    ) {
      mediaRecorderRef.current.stop();
    } else {
      cleanupAudioStream();
    }
  }

  async function handleSendMyLocation() {
    if (isBlockedChat || detectingLoc) return;
    setErrorMsg(null);
    setDistanceBanner(null);
    setDetectingLoc(true);

    const res = await requestDeviceGpsLocation();
    setDetectingLoc(false);

    if (!res.coords) {
      setErrorMsg(
        res.errorMessage ||
          "Turn on Location / GPS on your device and allow permission."
      );
      return;
    }

    setMyCoords(res.coords);
    onLocationCaptured?.(res.coords);
    setLocMenuOpen(false);

    const mapsUrl = buildGoogleMapsPinUrl(
      res.coords.latitude,
      res.coords.longitude
    );
    const staticMapUrl = buildGoogleMapsStaticUrl(
      res.coords.latitude,
      res.coords.longitude
    );

    onSendMessage({
      text: `My location: ${res.coords.latitude.toFixed(
        5
      )}, ${res.coords.longitude.toFixed(5)}`,
      mapUrl: mapsUrl,
      staticMapUrl,
      coords: res.coords,
    });
  }

  async function handleDetectDistance() {
    if (isBlockedChat || detectingLoc) return;
    setErrorMsg(null);
    setDistanceBanner(null);

    if (!distanceAccepted) {
      setErrorMsg("Please accept permission to detect distance first.");
      return;
    }

    if (!recipientAllowsDistance) {
      setErrorMsg(
        `${recipientName} has not accepted permission to detect distance.`
      );
      return;
    }

    let activeMine = myCoords;
    if (!activeMine) {
      setDetectingLoc(true);
      const gps = await requestDeviceGpsLocation();
      setDetectingLoc(false);

      if (!gps.coords) {
        setErrorMsg(
          gps.errorMessage ||
            "Turn on Location / GPS on your device to detect distance."
        );
        return;
      }
      activeMine = gps.coords;
      setMyCoords(gps.coords);
      onLocationCaptured?.(gps.coords);
    }

    if (!recipientCoords) {
      setErrorMsg(
        `${recipientName}'s GPS location is not available yet to calculate distance.`
      );
      return;
    }

    const km = calculateDistanceKm(activeMine, recipientCoords);
    setDistanceBanner(
      `Distance between you and ${recipientName}: ${formatRealDistance(km)}`
    );
    setLocMenuOpen(false);
  }

  function handleSend(e: React.FormEvent) {
    e.preventDefault();
    if (isBlockedChat) return;

    const cleanText = text.trim();
    if (!cleanText && !attachedFile && !readyVn) {
      setErrorMsg("Type a message, attach a file, or record a VN.");
      return;
    }

    setErrorMsg(null);
    onSendMessage({
      text: cleanText,
      fileName: attachedFile?.name,
      fileSizeLabel: attachedFile?.sizeLabel,
      fileKind: attachedFile?.kind,
      fileBlob: attachedFile?.file,
      voiceNoteSeconds: cleanText ? undefined : readyVn?.seconds,
      voiceNoteBlob: cleanText ? undefined : readyVn?.blob,
      voiceNoteMimeType: cleanText ? undefined : readyVn?.mimeType,
    });

    setText("");
    setAttachedFile(null);
    setReadyVn(null);
    setVnSeconds(0);
    vnSecondsRef.current = 0;
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  return (
    <div className="relative space-y-3 rounded-2xl border border-slate-800 bg-[#0b1628] p-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-3">
        <div className="flex items-center gap-3">
          <div className="relative">
            <AvatarCircle
              name={recipientName}
              avatarUrl={recipientAvatarUrl}
              sizeClassName="h-11 w-11"
            />
            <span
              className={`absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-[#0b1628] ${
                isOnline ? "bg-emerald-400" : "bg-amber-300"
              }`}
            />
          </div>
          <div>
            <p className="text-sm font-black text-white">{recipientName}</p>
            <p className="text-[11px] text-[#94a3b8]">
              {recipientHandle} · {presenceText}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {callMode === "none" ? (
            <>
              <button
                type="button"
                disabled={isBlockedChat}
                onClick={() => setCallMode("voice")}
                title="Voice Call"
                aria-label="Start Voice Call"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-slate-700 bg-[#050914] text-[#06b6d4] transition hover:border-[#06b6d4] hover:text-[#67e8f9] disabled:opacity-40"
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="currentColor"
                  className="h-4 w-4"
                  aria-hidden="true"
                >
                  <path d="M6.62 10.79a15.053 15.053 0 0 0 6.59 6.59l2.2-2.2a1 1 0 0 1 1.01-.24c1.12.37 2.33.57 3.58.57a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1C10.61 21 3 13.39 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.46.57 3.58a1 1 0 0 1-.24 1.01l-2.21 2.2Z" />
                </svg>
              </button>

              <button
                type="button"
                disabled={isBlockedChat}
                onClick={() => setCallMode("video")}
                title="Video Call"
                aria-label="Start Video Call"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-[#06b6d4] text-[#050914] transition hover:bg-[#67e8f9] disabled:opacity-40"
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="currentColor"
                  className="h-4 w-4"
                  aria-hidden="true"
                >
                  <path d="M17 10.5V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-3.5l4 4v-11l-4 4Z" />
                </svg>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setCallMode("none")}
              className="rounded-full border border-[#06b6d4] bg-[#050914] px-3.5 py-1.5 text-xs font-black text-[#67e8f9] hover:bg-[#06b6d4] hover:text-[#050914]"
            >
              End {callMode === "video" ? "Video" : "Voice"} Call
            </button>
          )}

          {onToggleStar && (
            <button
              type="button"
              onClick={onToggleStar}
              title={starred ? "Remove from Favorite" : "Mark as Favorite"}
              aria-label={
                starred
                  ? `Remove ${recipientName} from Favorite`
                  : `Mark ${recipientName} as Favorite`
              }
              className={`flex h-9 w-9 items-center justify-center rounded-full border border-slate-700 bg-[#050914] text-sm transition hover:border-[#06b6d4] ${
                starred
                  ? "text-amber-300"
                  : "text-slate-400 hover:text-amber-200"
              }`}
            >
              ★
            </button>
          )}

          {onToggleSettings && (
            <button
              type="button"
              onClick={onToggleSettings}
              title="Chat Settings"
              aria-label="Open Chat Settings"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-slate-700 bg-[#050914] text-slate-200 transition hover:border-[#06b6d4] hover:text-[#67e8f9]"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                className="h-4 w-4"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
              </svg>
            </button>
          )}
        </div>
      </div>

      {blockedReason && (
        <div className="rounded-xl border border-amber-500/30 bg-[#050914] px-3.5 py-2 text-xs text-amber-200">
          {blockedReason}
        </div>
      )}

      {uploading && (
        <div className="rounded-xl border border-cyan-500/30 bg-[#050914] px-3.5 py-2 text-xs font-bold text-[#67e8f9]">
          Uploading attachment to Supabase Storage...
        </div>
      )}

      {callMode !== "none" && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-cyan-500/30 bg-[#050914] p-3 text-xs">
          <div>
            <p className="font-bold text-[#67e8f9]">
              {callMode === "video" ? "1-to-1 Video Call" : "Voice Call"} with{" "}
              {recipientName}
            </p>
            <p className="text-[11px] text-[#94a3b8]">
              {callMode === "video"
                ? `Camera ${cameraOn ? "On" : "Off"} · Mic ${
                    micOn ? "On" : "Muted"
                  }`
                : `Mic ${micOn ? "On" : "Muted"}`}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {callMode === "video" && (
              <button
                type="button"
                onClick={() => setCameraOn((prev) => !prev)}
                className="rounded-lg border border-slate-700 bg-[#0b1628] px-3 py-1.5 font-bold text-white hover:border-[#06b6d4]"
              >
                {cameraOn ? "Cam Off" : "Cam On"}
              </button>
            )}
            <button
              type="button"
              onClick={() => setMicOn((prev) => !prev)}
              className="rounded-lg border border-slate-700 bg-[#0b1628] px-3 py-1.5 font-bold text-white hover:border-[#06b6d4]"
            >
              {micOn ? "Mute" : "Unmute"}
            </button>
          </div>
        </div>
      )}

      {distanceBanner && (
        <div className="rounded-xl border border-cyan-500/30 bg-[#050914] px-3.5 py-2 text-xs font-bold text-[#67e8f9]">
          {distanceBanner}
        </div>
      )}

      {errorMsg && (
        <p className="rounded-xl border border-rose-500/30 bg-[#050914] px-3.5 py-2 text-xs text-rose-300">
          {errorMsg}
        </p>
      )}

      {locMenuOpen && (
        <div className="space-y-2.5 rounded-2xl border border-cyan-500/30 bg-[#050914] p-3.5 shadow-xl">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={isBlockedChat || detectingLoc}
              onClick={() => void handleSendMyLocation()}
              className="rounded-xl bg-[#06b6d4] px-3.5 py-2 text-xs font-black text-[#050914] transition hover:bg-[#67e8f9] disabled:opacity-40"
            >
              {detectingLoc ? "Detecting..." : "Send your location"}
            </button>
            <button
              type="button"
              disabled={isBlockedChat || detectingLoc}
              onClick={() => void handleDetectDistance()}
              className="rounded-xl border border-slate-700 bg-[#0b1628] px-3.5 py-2 text-xs font-bold text-white transition hover:border-[#06b6d4] hover:text-[#67e8f9] disabled:opacity-40"
            >
              Detect the distance between you
            </button>
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-200">
            <input
              type="checkbox"
              checked={distanceAccepted}
              onChange={(e) => setDistanceAccepted(e.target.checked)}
              className="accent-[#06b6d4]"
            />
            <span>I accept permission to detect distance</span>
          </label>
        </div>
      )}

      {(attachedFile || readyVn || isRecordingVn) && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-700 bg-[#050914] px-3.5 py-2 text-xs">
          {isRecordingVn ? (
            <span className="font-bold text-[#06b6d4]">
              Recording VN... {vnSeconds}s / {MAX_VN_SECONDS}s
            </span>
          ) : readyVn ? (
            <span className="font-bold text-[#67e8f9]">
              VN ready ({readyVn.seconds}s / {MAX_VN_SECONDS}s max)
            </span>
          ) : attachedFile ? (
            <span className="truncate font-semibold text-white">
              {attachedFile.kind}: {attachedFile.name} ({attachedFile.sizeLabel})
            </span>
          ) : null}

          <div className="flex items-center gap-2">
            {isRecordingVn && (
              <button
                type="button"
                onClick={stopVoiceNote}
                className="rounded-lg bg-[#06b6d4] px-2.5 py-1 text-[11px] font-black text-[#050914]"
              >
                Done
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                stopVoiceNote();
                setReadyVn(null);
                setAttachedFile(null);
                setVnSeconds(0);
                vnSecondsRef.current = 0;
                if (fileInputRef.current) fileInputRef.current.value = "";
              }}
              className="text-[11px] font-bold text-rose-300 hover:underline"
            >
              Remove
            </button>
          </div>
        </div>
      )}

      <form onSubmit={handleSend} className="flex items-center gap-2">
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.mp3,.wav,.ogg,.m4a,.jpg,.jpeg,.png,.webp,.mp4,.mov"
          onChange={handleFileChange}
          className="hidden"
        />

        <button
          type="button"
          disabled={isBlockedChat || detectingLoc}
          onClick={() => setLocMenuOpen((prev) => !prev)}
          title="Location"
          aria-label="Location options"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-slate-700 bg-[#050914] text-[#06b6d4] transition hover:border-[#06b6d4] hover:text-[#67e8f9] disabled:opacity-40"
        >
          <svg
            viewBox="0 0 24 24"
            fill="currentColor"
            className="h-4 w-4"
            aria-hidden="true"
          >
            <path d="M12 2a7 7 0 0 0-7 7c0 5.25 7 13 7 13s7-7.75 7-13a7 7 0 0 0-7-7Zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5Z" />
          </svg>
        </button>

        <button
          type="button"
          disabled={isBlockedChat}
          onClick={() => fileInputRef.current?.click()}
          title="Attach File (Max 50 MB)"
          aria-label="Attach File up to 50 MB"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-slate-700 bg-[#050914] text-slate-200 transition hover:border-[#06b6d4] hover:text-[#67e8f9] disabled:opacity-40"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            className="h-4 w-4"
            aria-hidden="true"
          >
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
            <polyline points="14 2 14 8 20 8" />
          </svg>
        </button>

        {!hasTypedText && (
          <button
            type="button"
            disabled={isBlockedChat}
            onClick={() => {
              if (isRecordingVn) {
                stopVoiceNote();
              } else {
                void startVoiceNote();
              }
            }}
            title={
              isRecordingVn
                ? `Stop Voice Note (${vnSeconds}s)`
                : "Voice Note (Max 59s)"
            }
            aria-label="Voice Note Microphone"
            className={`flex h-10 shrink-0 items-center justify-center gap-1 rounded-full border px-3 transition disabled:opacity-40 ${
              isRecordingVn
                ? "border-[#06b6d4] bg-[#06b6d4]/20 text-[#67e8f9]"
                : "border-slate-700 bg-[#050914] text-slate-200 hover:border-[#06b6d4] hover:text-[#67e8f9]"
            }`}
          >
            <svg
              viewBox="0 0 24 24"
              fill="currentColor"
              className="h-4 w-4"
              aria-hidden="true"
            >
              <path d="M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3Zm5-3a1 1 0 1 0-2 0 3 3 0 0 1-6 0 1 1 0 1 0-2 0 5 5 0 0 0 4 4.9V20H9a1 1 0 1 0 0 2h6a1 1 0 1 0 0-2h-2v-3.1A5 5 0 0 0 17 12Z" />
            </svg>
            {isRecordingVn && (
              <span className="text-[11px] font-black">{vnSeconds}s</span>
            )}
          </button>
        )}

        <input
          type="text"
          value={text}
          disabled={isBlockedChat}
          onChange={handleTextChange}
          placeholder={`Message ${recipientName}`}
          className="min-w-0 flex-1 rounded-full border border-slate-700 bg-[#050914] px-4 py-2.5 text-sm text-white placeholder-[#94a3b8] outline-none focus:border-[#06b6d4] disabled:opacity-40"
        />

        <button
          type="submit"
          disabled={isBlockedChat}
          title="Send Message"
          aria-label="Send Message"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#06b6d4] text-[#050914] transition hover:bg-[#67e8f9] disabled:opacity-40"
        >
          <svg
            viewBox="0 0 24 24"
            fill="currentColor"
            className="h-4 w-4"
            aria-hidden="true"
          >
            <path d="M3.4 20.4 21.6 12 3.4 3.6l.01 6.6L16.2 12 3.41 13.8l-.01 6.6Z" />
          </svg>
        </button>
      </form>
    </div>
  );
}