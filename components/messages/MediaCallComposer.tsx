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

export type ChatTopHeaderProps = {
  recipientName: string;
  recipientHandle: string;
  recipientAvatarUrl?: string | null;
  presenceText: string;
  isOnline: boolean;
  starred?: boolean;
  callMode: "none" | "voice" | "video";
  cameraOn: boolean;
  micOn: boolean;
  disabled?: boolean;
  onBack: () => void;
  onStartVoiceCall: () => void;
  onStartVideoCall: () => void;
  onEndCall: () => void;
  onToggleCamera: () => void;
  onToggleMic: () => void;
  onToggleStar?: () => void;
  onToggleSettings?: () => void;
};

export function ChatTopBar({
  recipientName,
  recipientHandle,
  recipientAvatarUrl = null,
  presenceText,
  isOnline,
  starred = false,
  callMode,
  cameraOn,
  micOn,
  disabled = false,
  onBack,
  onStartVoiceCall,
  onStartVideoCall,
  onEndCall,
  onToggleCamera,
  onToggleMic,
  onToggleStar,
  onToggleSettings,
}: ChatTopHeaderProps) {
  return (
    <header className="z-20 shrink-0 border-b border-slate-800 bg-[#050914] px-3 py-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to messages"
            title="Back to messages"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-700 bg-[#0b1628] text-xs font-black text-white transition hover:border-[#06b6d4] hover:text-[#67e8f9]"
          >
            <span>&lt;</span>
          </button>

          <div className="relative shrink-0">
            <AvatarCircle
              name={recipientName}
              avatarUrl={recipientAvatarUrl}
              sizeClassName="h-9 w-9"
            />
            <span
              className={`absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-[#050914] ${
                isOnline ? "bg-emerald-400" : "bg-amber-300"
              }`}
            />
          </div>

          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-black text-white">
              {recipientName}
            </p>
            <p className="truncate text-[10px] text-[#94a3b8]">
              {recipientHandle} · {presenceText}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {callMode === "none" ? (
            <>
              <button
                type="button"
                disabled={disabled}
                onClick={onStartVoiceCall}
                title="Voice Call"
                aria-label="Start Voice Call"
                className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-700 bg-[#0b1628] text-[#06b6d4] transition hover:border-[#06b6d4] hover:text-[#67e8f9] disabled:opacity-40"
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="currentColor"
                  className="h-3.5 w-3.5"
                  aria-hidden="true"
                >
                  <path d="M6.62 10.79a15.053 15.053 0 0 0 6.59 6.59l2.2-2.2a1 1 0 0 1 1.01-.24c1.12.37 2.33.57 3.58.57a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1C10.61 21 3 13.39 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.46.57 3.58a1 1 0 0 1-.24 1.01l-2.21 2.2Z" />
                </svg>
              </button>

              <button
                type="button"
                disabled={disabled}
                onClick={onStartVideoCall}
                title="Video Call"
                aria-label="Start Video Call"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-[#06b6d4] text-[#050914] transition hover:bg-[#67e8f9] disabled:opacity-40"
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="currentColor"
                  className="h-3.5 w-3.5"
                  aria-hidden="true"
                >
                  <path d="M17 10.5V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-3.5l4 4v-11l-4 4Z" />
                </svg>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onEndCall}
              className="rounded-full border border-[#06b6d4] bg-[#0b1628] px-3 py-1 text-[11px] font-black text-[#67e8f9] hover:bg-[#06b6d4] hover:text-[#050914]"
            >
              End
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
              className={`flex h-8 w-8 items-center justify-center rounded-full border border-slate-700 bg-[#0b1628] text-xs transition hover:border-[#06b6d4] ${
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
              className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-700 bg-[#0b1628] text-slate-200 transition hover:border-[#06b6d4] hover:text-[#67e8f9]"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                className="h-3.5 w-3.5"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
              </svg>
            </button>
          )}
        </div>
      </div>

      {callMode !== "none" && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-cyan-500/30 bg-[#0b1628] px-3 py-1.5 text-xs">
          <div>
            <p className="font-bold text-[#67e8f9]">
              {callMode === "video" ? "1-to-1 Video Call" : "Voice Call"} with{" "}
              {recipientName}
            </p>
            <p className="text-[10px] text-[#94a3b8]">
              {callMode === "video"
                ? `Camera ${cameraOn ? "On" : "Off"} · Mic ${
                    micOn ? "On" : "Muted"
                  }`
                : `Mic ${micOn ? "On" : "Muted"}`}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            {callMode === "video" && (
              <button
                type="button"
                onClick={onToggleCamera}
                className="rounded-lg border border-slate-700 bg-[#050914] px-2.5 py-1 text-[10px] font-bold text-white hover:border-[#06b6d4]"
              >
                {cameraOn ? "Cam Off" : "Cam On"}
              </button>
            )}
            <button
              type="button"
              onClick={onToggleMic}
              className="rounded-lg border border-slate-700 bg-[#050914] px-2.5 py-1 text-[10px] font-bold text-white hover:border-[#06b6d4]"
            >
              {micOn ? "Mute" : "Unmute"}
            </button>
          </div>
        </div>
      )}
    </header>
  );
}

type MediaCallComposerProps = {
  recipientName: string;
  recipientCoords: Coordinates | null;
  recipientAllowsDistance: boolean;
  disabled?: boolean;
  uploading?: boolean;
  blockedReason?: string | null;
  onSendMessage: (draft: OutgoingMessageDraft) => void;
  onLocationCaptured?: (coords: Coordinates) => void;
};

type FileKind = "Document" | "Music / Audio" | "Image / Video" | "File";

const MAX_FILE_BYTES = 50 * 1024 * 1024; // 50 MB
const MAX_VN_SECONDS = 59; // 59 seconds max

const ACCEPT_BY_CATEGORY = {
  document: ".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.md",
  music: ".mp3,.wav,.ogg,.m4a,.aac,.flac,audio/*",
  photo: ".jpg,.jpeg,.png,.webp,.gif,image/*",
  video: ".mp4,.mov,.webm,video/*",
  all: ".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.md,.mp3,.wav,.ogg,.m4a,.aac,.flac,.jpg,.jpeg,.png,.webp,.gif,.mp4,.mov,.webm",
};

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

function classifyFileKind(fileName: string, mimeType: string): FileKind {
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
  recipientCoords,
  recipientAllowsDistance,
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
    kind: FileKind;
  } | null>(null);

  const [isRecordingVn, setIsRecordingVn] = useState(false);
  const [vnSeconds, setVnSeconds] = useState(0);
  const [readyVn, setReadyVn] = useState<{
    seconds: number;
    blob: Blob;
    mimeType: string;
  } | null>(null);

  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [fileAccept, setFileAccept] = useState(ACCEPT_BY_CATEGORY.all);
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

  function openCategoryPicker(acceptString: string) {
    setErrorMsg(null);
    setFileAccept(acceptString);
    setAttachMenuOpen(false);
    window.setTimeout(() => {
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
        fileInputRef.current.click();
      }
    }, 0);
  }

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
    setAttachMenuOpen(false);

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
    setAttachMenuOpen(false);
  }

  function handleSend(e: React.FormEvent) {
    e.preventDefault();
    if (isBlockedChat) return;

    const cleanText = text.trim();
    if (!cleanText && !attachedFile && !readyVn) {
      setErrorMsg("Type a message, attach something with 📎, or record a VN.");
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
    <div className="relative space-y-2">
      {blockedReason && (
        <div className="rounded-xl border border-amber-500/30 bg-[#0b1628] px-3 py-1.5 text-xs text-amber-200">
          {blockedReason}
        </div>
      )}

      {uploading && (
        <div className="rounded-xl border border-cyan-500/30 bg-[#0b1628] px-3 py-1.5 text-xs font-bold text-[#67e8f9]">
          Uploading attachment to Supabase Storage...
        </div>
      )}

      {distanceBanner && (
        <div className="rounded-xl border border-cyan-500/30 bg-[#0b1628] px-3 py-1.5 text-xs font-bold text-[#67e8f9]">
          {distanceBanner}
        </div>
      )}

      {errorMsg && (
        <p className="rounded-xl border border-rose-500/30 bg-[#0b1628] px-3 py-1.5 text-xs text-rose-300">
          {errorMsg}
        </p>
      )}

      {attachMenuOpen && (
        <div className="space-y-3 rounded-2xl border border-slate-700 bg-[#0b1628] p-3 shadow-xl">
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              disabled={isBlockedChat}
              onClick={() => openCategoryPicker(ACCEPT_BY_CATEGORY.document)}
              className="flex flex-col items-center justify-center gap-1 rounded-xl border border-slate-800 bg-[#050914] px-2 py-2.5 text-center transition hover:border-[#06b6d4] disabled:opacity-40"
            >
              <span className="text-base leading-none" aria-hidden="true">
                📄
              </span>
              <span className="text-[10px] font-medium text-slate-200">
                Document
              </span>
            </button>

            <button
              type="button"
              disabled={isBlockedChat}
              onClick={() => openCategoryPicker(ACCEPT_BY_CATEGORY.music)}
              className="flex flex-col items-center justify-center gap-1 rounded-xl border border-slate-800 bg-[#050914] px-2 py-2.5 text-center transition hover:border-[#06b6d4] disabled:opacity-40"
            >
              <span className="text-base leading-none" aria-hidden="true">
                🎵
              </span>
              <span className="text-[10px] font-medium text-slate-200">
                Music
              </span>
            </button>

            <button
              type="button"
              disabled={isBlockedChat}
              onClick={() => openCategoryPicker(ACCEPT_BY_CATEGORY.photo)}
              className="flex flex-col items-center justify-center gap-1 rounded-xl border border-slate-800 bg-[#050914] px-2 py-2.5 text-center transition hover:border-[#06b6d4] disabled:opacity-40"
            >
              <span className="text-base leading-none" aria-hidden="true">
                🖼️
              </span>
              <span className="text-[10px] font-medium text-slate-200">
                Photos
              </span>
            </button>

            <button
              type="button"
              disabled={isBlockedChat}
              onClick={() => openCategoryPicker(ACCEPT_BY_CATEGORY.video)}
              className="flex flex-col items-center justify-center gap-1 rounded-xl border border-slate-800 bg-[#050914] px-2 py-2.5 text-center transition hover:border-[#06b6d4] disabled:opacity-40"
            >
              <span className="text-base leading-none" aria-hidden="true">
                🎬
              </span>
              <span className="text-[10px] font-medium text-slate-200">
                Videos
              </span>
            </button>

            <button
              type="button"
              disabled={isBlockedChat}
              onClick={() => openCategoryPicker(ACCEPT_BY_CATEGORY.all)}
              className="flex flex-col items-center justify-center gap-1 rounded-xl border border-slate-800 bg-[#050914] px-2 py-2.5 text-center transition hover:border-[#06b6d4] disabled:opacity-40"
            >
              <span className="text-base leading-none" aria-hidden="true">
                📁
              </span>
              <span className="text-[10px] font-medium text-slate-200">
                Files
              </span>
            </button>

            <button
              type="button"
              disabled={isBlockedChat || detectingLoc}
              onClick={() => void handleSendMyLocation()}
              className="flex flex-col items-center justify-center gap-1 rounded-xl border border-slate-800 bg-[#050914] px-2 py-2.5 text-center transition hover:border-[#06b6d4] disabled:opacity-40"
            >
              <span className="text-base leading-none" aria-hidden="true">
                📍
              </span>
              <span className="text-[10px] font-medium text-slate-200">
                {detectingLoc ? "Locating" : "Location"}
              </span>
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-2">
            <label className="flex cursor-pointer items-center gap-1.5 text-[10px] text-slate-300">
              <input
                type="checkbox"
                checked={distanceAccepted}
                onChange={(e) => setDistanceAccepted(e.target.checked)}
                className="accent-[#06b6d4]"
              />
              <span>Allow distance check</span>
            </label>

            <button
              type="button"
              disabled={isBlockedChat || detectingLoc}
              onClick={() => void handleDetectDistance()}
              className="rounded-lg border border-slate-700 bg-[#050914] px-2.5 py-1 text-[10px] font-bold text-[#67e8f9] hover:border-[#06b6d4] disabled:opacity-40"
            >
              Detect Distance
            </button>
          </div>
        </div>
      )}

      {(attachedFile || readyVn || isRecordingVn) && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-700 bg-[#0b1628] px-3 py-1.5 text-xs">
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
          accept={fileAccept}
          onChange={handleFileChange}
          className="hidden"
        />

        <button
          type="button"
          disabled={isBlockedChat}
          onClick={() => setAttachMenuOpen((prev) => !prev)}
          title="Attach files, media, or location"
          aria-label="Attach files, media, or location"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-slate-700 bg-[#0b1628] text-base text-slate-200 transition hover:border-[#06b6d4] hover:text-[#67e8f9] disabled:opacity-40"
        >
          <span aria-hidden="true">📎</span>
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
                : "border-slate-700 bg-[#0b1628] text-slate-200 hover:border-[#06b6d4] hover:text-[#67e8f9]"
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
          className="min-w-0 flex-1 rounded-full border border-slate-700 bg-[#0b1628] px-4 py-2.5 text-sm text-white placeholder-[#94a3b8] outline-none focus:border-[#06b6d4] disabled:opacity-40"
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