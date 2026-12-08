"use client";

import React, { useEffect, useRef, useState } from "react";
import { Coordinates, formatRealDistance } from "@/lib/pojaxLocation";

export type OutgoingMessageDraft = {
  text: string;
  fileName?: string;
  fileSizeLabel?: string;
  fileKind?: string;
  fileBlob?: File;
  voiceNoteSeconds?: number;
  voiceNoteBlob?: Blob;
  voiceNoteMimeType?: string;
  mapUrl?: string;
  staticMapUrl?: string | null;
};

type CallMode = "none" | "voice" | "video";

function computeDistanceKm(a: Coordinates, b: Coordinates): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const earthRadiusKm = 6371;
  const dLat = toRad(b.latitude - a.latitude);
  const dLon = toRad(b.longitude - a.longitude);
  const lat1 = toRad(a.latitude);
  const lat2 = toRad(b.latitude);

  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  return earthRadiusKm * c;
}

export function ChatTopBar({
  recipientName,
  recipientHandle,
  recipientAvatarUrl,
  presenceText,
  isOnline,
  showPresenceBadge = true,
  starred,
  callMode,
  cameraOn,
  micOn,
  disabled,
  onBack,
  onStartVoiceCall,
  onStartVideoCall,
  onEndCall,
  onToggleCamera,
  onToggleMic,
  onToggleStar,
  onToggleSettings,
}: {
  recipientName: string;
  recipientHandle: string;
  recipientAvatarUrl: string | null;
  presenceText: string;
  isOnline: boolean;
  showPresenceBadge?: boolean;
  starred: boolean;
  callMode: CallMode;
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
}) {
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [callStatus, setCallStatus] = useState<string>("");
  const [callSeconds, setCallSeconds] = useState<number>(0);

  useEffect(() => {
    if (callMode === "none") {
      setCallSeconds(0);
      setCallStatus("");
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = null;
      }
      return;
    }

    let cancelled = false;
    setCallStatus(
      callMode === "video" ? "Starting camera & mic..." : "Connecting voice..."
    );

    async function startCall() {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          if (!cancelled) {
            setCallStatus("Media devices unavailable in this browser.");
          }
          return;
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: callMode === "video",
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (localVideoRef.current && callMode === "video") {
          localVideoRef.current.srcObject = stream;
        }
        setCallStatus(
          callMode === "video"
            ? `Video call with ${recipientName}`
            : `Voice call with ${recipientName}`
        );
      } catch {
        if (!cancelled) {
          setCallStatus(
            `Calling ${recipientName} (allow mic/camera permissions for live audio/video)`
          );
        }
      }
    }

    void startCall();

    const timer = window.setInterval(() => {
      setCallSeconds((prev) => prev + 1);
    }, 1000);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [callMode, recipientName]);

  useEffect(() => {
    const stream = streamRef.current;
    if (!stream) return;
    stream.getAudioTracks().forEach((t) => {
      t.enabled = micOn;
    });
    stream.getVideoTracks().forEach((t) => {
      t.enabled = cameraOn && callMode === "video";
    });
  }, [micOn, cameraOn, callMode]);

  const mins = String(Math.floor(callSeconds / 60)).padStart(2, "0");
  const secs = String(callSeconds % 60).padStart(2, "0");

  return (
    <div className="shrink-0 border-b border-slate-800 bg-[#050914]">
      <div className="flex items-center justify-between gap-2 px-3 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to Messages"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-slate-700 bg-[#0b1628] text-xs font-black text-white transition hover:border-[#06b6d4]"
          >
            &lt;
          </button>

          <div className="relative shrink-0">
            {recipientAvatarUrl ? (
              <img
                src={recipientAvatarUrl}
                alt={recipientName}
                className="h-9 w-9 rounded-full border border-slate-700 object-cover"
              />
            ) : (
              <div className="flex h-9 w-9 items-center justify-center rounded-full border border-slate-700 bg-[#0b1628] text-xs font-black text-[#67e8f9]">
                {(recipientName || "U").slice(0, 1).toUpperCase()}
              </div>
            )}
            {showPresenceBadge && (
              <span
                className={`absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-[#050914] ${
                  isOnline ? "bg-emerald-400" : "bg-amber-300"
                }`}
              />
            )}
          </div>

          <div className="min-w-0">
            <p className="truncate text-xs font-black text-white">
              {recipientName}
            </p>
            <p className="truncate text-[10px] text-[#94a3b8]">
              {recipientHandle}
              {showPresenceBadge ? ` • ${presenceText}` : ""}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            disabled={disabled}
            onClick={onStartVoiceCall}
            title="Voice Call"
            aria-label="Voice Call"
            className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-700 bg-[#0b1628] text-xs text-slate-200 transition hover:border-[#06b6d4] disabled:opacity-40"
          >
            📞
          </button>

          <button
            type="button"
            disabled={disabled}
            onClick={onStartVideoCall}
            title="Video Call"
            aria-label="Video Call"
            className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-700 bg-[#0b1628] text-xs text-slate-200 transition hover:border-[#06b6d4] disabled:opacity-40"
          >
            🎥
          </button>

          {onToggleStar && (
            <button
              type="button"
              onClick={onToggleStar}
              title={starred ? "Remove from Favorite" : "Add to Favorite"}
              aria-label="Toggle Favorite"
              className={`flex h-8 w-8 items-center justify-center rounded-full border text-xs transition ${
                starred
                  ? "border-amber-400 bg-amber-400/20 text-amber-300"
                  : "border-slate-700 bg-[#0b1628] text-slate-300 hover:border-[#06b6d4]"
              }`}
            >
              ★
            </button>
          )}

          {onToggleSettings && (
            <button
              type="button"
              onClick={onToggleSettings}
              title="Chat Options"
              aria-label="Chat Options"
              className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-700 bg-[#0b1628] text-xs text-slate-200 transition hover:border-[#06b6d4]"
            >
              ⚙
            </button>
          )}
        </div>
      </div>

      {callMode !== "none" && (
        <div className="mx-3 mb-2.5 space-y-2 rounded-2xl border border-slate-700 bg-[#0b1628] p-3 text-xs">
          <div className="flex items-center justify-between">
            <div>
              <p className="font-black text-white">{callStatus}</p>
              <p className="text-[11px] text-[#67e8f9]">
                Duration: {mins}:{secs}
              </p>
            </div>
            <button
              type="button"
              onClick={onEndCall}
              className="rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-black text-white hover:bg-rose-500"
            >
              End Call
            </button>
          </div>

          {callMode === "video" && (
            <video
              ref={localVideoRef}
              autoPlay
              muted
              playsInline
              className="max-h-44 w-full rounded-xl bg-black object-cover"
            />
          )}

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onToggleMic}
              className={`rounded-xl border px-3 py-1 text-[11px] font-bold ${
                micOn
                  ? "border-slate-600 bg-[#050914] text-white"
                  : "border-rose-500/60 bg-rose-950/50 text-rose-200"
              }`}
            >
              {micOn ? "Mic: On" : "Mic: Muted"}
            </button>

            {callMode === "video" && (
              <button
                type="button"
                onClick={onToggleCamera}
                className={`rounded-xl border px-3 py-1 text-[11px] font-bold ${
                  cameraOn
                    ? "border-slate-600 bg-[#050914] text-white"
                    : "border-rose-500/60 bg-rose-950/50 text-rose-200"
                }`}
              >
                {cameraOn ? "Camera: On" : "Camera: Off"}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

type CropPreset = "original" | "1:1" | "4:5" | "16:9";
type PhotoEffect = "normal" | "vivid" | "bw" | "warm" | "bright";

function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 KB";
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getCssFilter(effect: PhotoEffect): string {
  switch (effect) {
    case "vivid":
      return "saturate(1.38) contrast(1.08)";
    case "bw":
      return "grayscale(1) contrast(1.12)";
    case "warm":
      return "sepia(0.28) saturate(1.2)";
    case "bright":
      return "brightness(1.14) contrast(1.05)";
    default:
      return "none";
  }
}

function getAspectRatioValue(crop: CropPreset, natW: number, natH: number): number {
  if (crop === "1:1") return 1;
  if (crop === "4:5") return 4 / 5;
  if (crop === "16:9") return 16 / 9;
  return natW > 0 && natH > 0 ? natW / natH : 1;
}

async function renderEditedPhotoFile(options: {
  sourceFile: File;
  rotationDeg: number;
  flipX: boolean;
  crop: CropPreset;
  effect: PhotoEffect;
  overlayCaption: string;
}): Promise<File> {
  const { sourceFile, rotationDeg, flipX, crop, effect, overlayCaption } =
    options;

  const objectUrl = window.URL.createObjectURL(sourceFile);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = (err) => reject(err);
      el.src = objectUrl;
    });

    const normRot = ((rotationDeg % 360) + 360) % 360;
    const swapped = normRot === 90 || normRot === 270;
    const rotatedW = swapped ? img.naturalHeight : img.naturalWidth;
    const rotatedH = swapped ? img.naturalWidth : img.naturalHeight;

    const targetRatio = getAspectRatioValue(crop, rotatedW, rotatedH);
    const currentRatio = rotatedW / Math.max(rotatedH, 1);

    let cropW = rotatedW;
    let cropH = rotatedH;
    let cropX = 0;
    let cropY = 0;

    if (crop !== "original") {
      if (currentRatio > targetRatio) {
        cropW = rotatedH * targetRatio;
        cropX = (rotatedW - cropW) / 2;
      } else {
        cropH = rotatedW / targetRatio;
        cropY = (rotatedH - cropH) / 2;
      }
    }

    const maxOutSide = 1600;
    const scale = Math.min(1, maxOutSide / Math.max(cropW, cropH, 1));
    const outW = Math.max(1, Math.round(cropW * scale));
    const outH = Math.max(1, Math.round(cropH * scale));

    const canvas = document.createElement("canvas");
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return sourceFile;

    ctx.save();
    ctx.filter = getCssFilter(effect);

    const rotCanvas = document.createElement("canvas");
    rotCanvas.width = rotatedW;
    rotCanvas.height = rotatedH;
    const rCtx = rotCanvas.getContext("2d");
    if (rCtx) {
      rCtx.translate(rotatedW / 2, rotatedH / 2);
      rCtx.rotate((normRot * Math.PI) / 180);
      rCtx.scale(flipX ? -1 : 1, 1);
      rCtx.drawImage(
        img,
        -img.naturalWidth / 2,
        -img.naturalHeight / 2,
        img.naturalWidth,
        img.naturalHeight
      );
      ctx.drawImage(rotCanvas, cropX, cropY, cropW, cropH, 0, 0, outW, outH);
    }

    ctx.filter = "none";
    const cleanStamp = overlayCaption.trim();
    if (cleanStamp) {
      const fontSize = Math.max(18, Math.round(outW * 0.036));
      const padX = Math.round(fontSize * 0.65);
      const padY = Math.round(fontSize * 0.45);
      ctx.font = `700 ${fontSize}px sans-serif`;
      const textWidth = Math.min(outW - padX * 2, ctx.measureText(cleanStamp).width);
      const boxW = textWidth + padX * 2;
      const boxH = fontSize + padY * 2;
      const boxX = (outW - boxW) / 2;
      const boxY = outH - boxH - Math.round(outH * 0.05);

      ctx.fillStyle = "rgba(5, 9, 20, 0.72)";
      ctx.beginPath();
      ctx.roundRect(boxX, boxY, boxW, boxH, 12);
      ctx.fill();

      ctx.fillStyle = "#ffffff";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(cleanStamp, outW / 2, boxY + boxH / 2, textWidth);
    }

    ctx.restore();

    const mimeType =
      sourceFile.type === "image/png" ? "image/png" : "image/jpeg";
    const quality = mimeType === "image/jpeg" ? 0.9 : undefined;

    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((b) => resolve(b), mimeType, quality);
    });

    if (!blob) return sourceFile;

    const baseName = sourceFile.name.replace(/\.[^.]+$/, "") || "photo";
    const ext = mimeType === "image/png" ? "png" : "jpg";
    return new File([blob], `${baseName}.${ext}`, { type: mimeType });
  } finally {
    window.URL.revokeObjectURL(objectUrl);
  }
}

export default function MediaCallComposer({
  recipientName,
  recipientCoords,
  recipientAllowsDistance,
  disappearing24h = false,
  peerTyping = false,
  disabled,
  uploading = false,
  blockedReason,
  onSendMessage,
  onLocationCaptured,
  onTypingChange,
}: {
  recipientName: string;
  recipientCoords?: Coordinates | null;
  recipientAllowsDistance?: boolean;
  disappearing24h?: boolean;
  peerTyping?: boolean;
  disabled?: boolean;
  uploading?: boolean;
  blockedReason?: string | null;
  onSendMessage: (draft: OutgoingMessageDraft) => void | Promise<void>;
  onLocationCaptured?: (coords: Coordinates) => void;
  onTypingChange?: (isTyping: boolean) => void;
}) {
  const [text, setText] = useState("");
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);

  const [pendingFile, setPendingFile] = useState<{
    file: File;
    fileName: string;
    fileSizeLabel: string;
    fileKind: string;
  } | null>(null);

  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [photoRotation, setPhotoRotation] = useState<number>(0);
  const [photoFlipX, setPhotoFlipX] = useState<boolean>(false);
  const [photoCrop, setPhotoCrop] = useState<CropPreset>("original");
  const [photoEffect, setPhotoEffect] = useState<PhotoEffect>("normal");
  const [photoStamp, setPhotoStamp] = useState<string>("");
  const [applyingEdit, setApplyingEdit] = useState<boolean>(false);

  const [pendingLocation, setPendingLocation] = useState<{
    mapUrl: string;
    staticMapUrl: string | null;
    distanceLabel?: string;
  } | null>(null);
  const [locStatus, setLocStatus] = useState<string | null>(null);

  const [recordingVn, setRecordingVn] = useState(false);
  const [vnSeconds, setVnSeconds] = useState(0);
  const [vnStatus, setVnStatus] = useState<string | null>(null);
  const [recordedVn, setRecordedVn] = useState<{
    seconds: number;
    blob: Blob;
    mimeType: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const vnSecondsRef = useRef<number>(0);
  const vnTimerRef = useRef<number | null>(null);
  const vnStreamTimerRef = useRef<number | null>(null);
  const typingStopTimerRef = useRef<number | null>(null);

  const isPhotoDraft = Boolean(
    pendingFile &&
      ((pendingFile.fileKind === "Image / Video" &&
        !/\.(mp4|mov|webm)$/i.test(pendingFile.fileName)) ||
        /\.(jpg|jpeg|png|webp|gif)$/i.test(pendingFile.fileName))
  );

  useEffect(() => {
    if (!pendingFile || !isPhotoDraft) {
      setPhotoPreviewUrl(null);
      return;
    }
    const url = window.URL.createObjectURL(pendingFile.file);
    setPhotoPreviewUrl(url);
    return () => {
      window.URL.revokeObjectURL(url);
    };
  }, [pendingFile, isPhotoDraft]);

  function resetPhotoEdits() {
    setPhotoRotation(0);
    setPhotoFlipX(false);
    setPhotoCrop("original");
    setPhotoEffect("normal");
    setPhotoStamp("");
  }

  function clearPendingAttachments() {
    setPendingFile(null);
    resetPhotoEdits();
    setPendingLocation(null);
    setLocStatus(null);
    setRecordedVn(null);
    setVnStatus(null);
    setVnSeconds(0);
    vnSecondsRef.current = 0;
  }

  useEffect(() => {
    return () => {
      if (vnTimerRef.current) window.clearInterval(vnTimerRef.current);
      if (vnStreamTimerRef.current) window.clearTimeout(vnStreamTimerRef.current);
      if (typingStopTimerRef.current) window.clearTimeout(typingStopTimerRef.current);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  function handleTextInputChange(nextValue: string) {
    setText(nextValue);
    if (!onTypingChange) return;

    const hasContent = nextValue.trim().length > 0;
    onTypingChange(hasContent);

    if (typingStopTimerRef.current) {
      window.clearTimeout(typingStopTimerRef.current);
      typingStopTimerRef.current = null;
    }

    if (hasContent) {
      typingStopTimerRef.current = window.setTimeout(() => {
        onTypingChange(false);
      }, 1500);
    }
  }

  function openFilePicker(kindLabel: string, accept: string) {
    setAttachMenuOpen(false);
    setPendingLocation(null);
    setLocStatus(null);
    setRecordedVn(null);
    resetPhotoEdits();
    if (!fileInputRef.current) return;
    fileInputRef.current.accept = accept;
    fileInputRef.current.dataset.fileKind = kindLabel;
    fileInputRef.current.value = "";
    fileInputRef.current.click();
  }

  function handleFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const chosenKind = e.target.dataset.fileKind || "File";
    const isAudio =
      chosenKind === "Music / Audio" ||
      /\.(mp3|wav|ogg|m4a|aac|flac)$/i.test(file.name);
    const resolvedKind = isAudio ? "Music / Audio" : chosenKind;

    resetPhotoEdits();
    setPendingFile({
      file,
      fileName: file.name,
      fileSizeLabel: formatFileSize(file.size),
      fileKind: resolvedKind,
    });
  }

  async function handleApplyPhotoEdits() {
    if (!pendingFile || !isPhotoDraft || applyingEdit) return;
    setApplyingEdit(true);
    try {
      const editedFile = await renderEditedPhotoFile({
        sourceFile: pendingFile.file,
        rotationDeg: photoRotation,
        flipX: photoFlipX,
        crop: photoCrop,
        effect: photoEffect,
        overlayCaption: photoStamp,
      });
      setPendingFile({
        file: editedFile,
        fileName: editedFile.name,
        fileSizeLabel: formatFileSize(editedFile.size),
        fileKind: "Image / Video",
      });
      resetPhotoEdits();
    } finally {
      setApplyingEdit(false);
    }
  }

  function handleShareLocation() {
    setAttachMenuOpen(false);
    setPendingFile(null);
    resetPhotoEdits();
    setRecordedVn(null);
    setLocStatus("Getting your location...");

    if (!navigator.geolocation) {
      setLocStatus("Geolocation is not supported in this browser.");
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const latitude = Number(pos.coords.latitude.toFixed(6));
        const longitude = Number(pos.coords.longitude.toFixed(6));
        const coords: Coordinates = {
          latitude,
          longitude,
          updatedAt: new Date().toISOString(),
        };
        const mapUrl = `https://www.google.com/maps?q=${latitude},${longitude}`;
        const distanceLabel =
          recipientAllowsDistance && recipientCoords
            ? formatRealDistance(computeDistanceKm(coords, recipientCoords))
            : undefined;

        setPendingLocation({
          mapUrl,
          staticMapUrl: null,
          distanceLabel,
        });
        setLocStatus(
          distanceLabel ? `Location ready (${distanceLabel})` : "Location ready"
        );
        onLocationCaptured?.(coords);
      },
      () => {
        setLocStatus("Unable to read location. Check location permission.");
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  function stopVnRecording() {
    if (vnTimerRef.current) {
      window.clearInterval(vnTimerRef.current);
      vnTimerRef.current = null;
    }
    if (vnStreamTimerRef.current) {
      window.clearTimeout(vnStreamTimerRef.current);
      vnStreamTimerRef.current = null;
    }
    setRecordingVn(false);

    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      try {
        recorder.stop();
      } catch {
        // Ignore stop errors
      }
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }

  async function handleVnButtonClick() {
    if (disabled || uploading || blockedReason) return;

    if (recordingVn) {
      stopVnRecording();
      return;
    }

    setPendingFile(null);
    resetPhotoEdits();
    setPendingLocation(null);
    setRecordedVn(null);
    setVnSeconds(0);
    vnSecondsRef.current = 0;

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        setVnStatus("Microphone is not supported in this browser.");
        return;
      }

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const mimeCandidates = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/mp4",
        "audio/ogg",
      ];
      const supportedMime =
        typeof MediaRecorder !== "undefined"
          ? mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || ""
          : "";

      audioChunksRef.current = [];
      const recorder = supportedMime
        ? new MediaRecorder(stream, { mimeType: supportedMime })
        : new MediaRecorder(stream);

      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const finalSec = Math.max(1, Math.min(59, vnSecondsRef.current || 1));
        const resolvedMime =
          recorder.mimeType || supportedMime || "audio/webm";
        const blob = new Blob(audioChunksRef.current, { type: resolvedMime });
        setRecordedVn({
          seconds: finalSec,
          blob,
          mimeType: resolvedMime,
        });
        setVnStatus(`Voice Note ready (${finalSec}s / 59s max)`);
      };

      recorder.start();
      setRecordingVn(true);
      setVnStatus("Recording VN... (max 59s, tap 🎙 to stop)");

      vnTimerRef.current = window.setInterval(() => {
        vnSecondsRef.current += 1;
        setVnSeconds(vnSecondsRef.current);
        if (vnSecondsRef.current >= 59) {
          stopVnRecording();
        }
      }, 1000);

      vnStreamTimerRef.current = window.setTimeout(() => {
        stopVnRecording();
      }, 59000);
    } catch {
      setVnStatus("Microphone permission denied or unavailable.");
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (disabled || uploading || applyingEdit || blockedReason) return;

    if (recordingVn) {
      stopVnRecording();
      return;
    }

    if (typingStopTimerRef.current) {
      window.clearTimeout(typingStopTimerRef.current);
      typingStopTimerRef.current = null;
    }
    onTypingChange?.(false);

    let finalFile = pendingFile;
    if (finalFile && isPhotoDraft) {
      const hasEdits =
        photoRotation !== 0 ||
        photoFlipX ||
        photoCrop !== "original" ||
        photoEffect !== "normal" ||
        Boolean(photoStamp.trim());

      if (hasEdits) {
        setApplyingEdit(true);
        try {
          const edited = await renderEditedPhotoFile({
            sourceFile: finalFile.file,
            rotationDeg: photoRotation,
            flipX: photoFlipX,
            crop: photoCrop,
            effect: photoEffect,
            overlayCaption: photoStamp,
          });
          finalFile = {
            file: edited,
            fileName: edited.name,
            fileSizeLabel: formatFileSize(edited.size),
            fileKind: "Image / Video",
          };
        } finally {
          setApplyingEdit(false);
        }
      }
    }

    const trimmed = text.trim();
    const hasPayload =
      Boolean(trimmed) ||
      Boolean(finalFile) ||
      Boolean(recordedVn) ||
      Boolean(pendingLocation);

    if (!hasPayload) return;

    await onSendMessage({
      text: trimmed,
      fileName: finalFile?.fileName,
      fileSizeLabel: finalFile?.fileSizeLabel,
      fileKind: finalFile?.fileKind,
      fileBlob: finalFile?.file,
      voiceNoteSeconds: recordedVn?.seconds,
      voiceNoteBlob: recordedVn?.blob,
      voiceNoteMimeType: recordedVn?.mimeType,
      mapUrl: pendingLocation?.mapUrl,
      staticMapUrl: pendingLocation?.staticMapUrl,
    });

    setText("");
    clearPendingAttachments();
  }

  const isBlocked = Boolean(blockedReason);
  const canSend =
    !disabled &&
    !uploading &&
    !applyingEdit &&
    !isBlocked &&
    (Boolean(text.trim()) ||
      Boolean(pendingFile) ||
      Boolean(recordedVn) ||
      Boolean(pendingLocation) ||
      recordingVn);

  const previewTransform = `rotate(${photoRotation}deg) scaleX(${
    photoFlipX ? -1 : 1
  })`;

  return (
    <div className="relative space-y-1.5">
      <input
        ref={fileInputRef}
        type="file"
        onChange={handleFileSelected}
        className="hidden"
      />

      {peerTyping && !isBlocked && (
        <div className="flex items-center gap-1.5 px-2 text-[10px] font-medium text-[#67e8f9]">
          <span className="inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-[#67e8f9]" />
          <span>typing....</span>
        </div>
      )}

      {isBlocked && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-950/30 px-3 py-2 text-[11px] font-semibold text-amber-200">
          {blockedReason}
        </div>
      )}

      {attachMenuOpen && !isBlocked && (
        <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-slate-700 bg-[#0b1628] p-2.5 text-xs shadow-xl sm:grid-cols-4">
          <button
            type="button"
            onClick={() => openFilePicker("Image / Video", "image/*,video/*")}
            className="flex items-center gap-1.5 rounded-xl bg-[#050914] px-2.5 py-2 font-bold text-slate-200 hover:text-[#67e8f9]"
          >
            <span>🖼</span>
            <span>Photo / Video</span>
          </button>

          <button
            type="button"
            onClick={() =>
              openFilePicker(
                "Music / Audio",
                "audio/*,.mp3,.wav,.ogg,.m4a,.aac,.flac"
              )
            }
            className="flex items-center gap-1.5 rounded-xl bg-[#050914] px-2.5 py-2 font-bold text-slate-200 hover:text-[#67e8f9]"
          >
            <span>🎵</span>
            <span>Music File</span>
          </button>

          <button
            type="button"
            onClick={() => openFilePicker("File", "*/*")}
            className="flex items-center gap-1.5 rounded-xl bg-[#050914] px-2.5 py-2 font-bold text-slate-200 hover:text-[#67e8f9]"
          >
            <span>📄</span>
            <span>File</span>
          </button>

          <button
            type="button"
            onClick={handleShareLocation}
            className="flex items-center gap-1.5 rounded-xl bg-[#050914] px-2.5 py-2 font-bold text-slate-200 hover:text-[#67e8f9]"
          >
            <span>📍</span>
            <span>My location</span>
          </button>
        </div>
      )}

      {pendingFile && (
        <div className="space-y-2.5 rounded-2xl border border-slate-700 bg-[#0b1628] p-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate font-bold text-white">
                {pendingFile.fileKind === "Music / Audio" ? "🎵 " : ""}
                {pendingFile.fileName} ({pendingFile.fileSizeLabel})
              </p>
              <p className="text-[10px] text-[#94a3b8]">
                {pendingFile.fileKind}
                {isPhotoDraft
                  ? " • Review & edit before sending (receiver unlocks on download)"
                  : ""}
              </p>
            </div>
            <button
              type="button"
              onClick={clearPendingAttachments}
              className="shrink-0 rounded-lg bg-[#050914] px-2.5 py-1 text-[11px] font-bold text-slate-300 hover:text-white"
            >
              Remove
            </button>
          </div>

          {isPhotoDraft && photoPreviewUrl && (
            <div className="space-y-2.5 border-t border-slate-800 pt-2.5">
              <div className="flex justify-center overflow-hidden rounded-xl bg-black/60 p-2">
                <img
                  src={photoPreviewUrl}
                  alt={pendingFile.fileName}
                  style={{
                    transform: previewTransform,
                    filter: getCssFilter(photoEffect),
                  }}
                  className="max-h-48 rounded-lg object-contain transition duration-150"
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setPhotoRotation((r) => (r + 90) % 360)}
                  className="rounded-lg border border-slate-700 bg-[#050914] px-2.5 py-1 text-[11px] font-bold text-slate-200 hover:border-[#06b6d4]"
                >
                  ↻ Rotate 90°
                </button>
                <button
                  type="button"
                  onClick={() => setPhotoFlipX((f) => !f)}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold ${
                    photoFlipX
                      ? "border-[#06b6d4] bg-[#06b6d4]/20 text-[#67e8f9]"
                      : "border-slate-700 bg-[#050914] text-slate-200"
                  }`}
                >
                  ⇄ Flip
                </button>
                {(["original", "1:1", "4:5", "16:9"] as CropPreset[]).map(
                  (preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setPhotoCrop(preset)}
                      className={`rounded-lg border px-2 py-1 text-[11px] font-bold ${
                        photoCrop === preset
                          ? "border-[#06b6d4] bg-[#06b6d4] text-[#050914]"
                          : "border-slate-700 bg-[#050914] text-slate-300"
                      }`}
                    >
                      {preset === "original" ? "Fit" : preset}
                    </button>
                  )
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-bold text-[#94a3b8]">
                  Effect:
                </span>
                {(
                  [
                    ["normal", "Normal"],
                    ["vivid", "Vivid"],
                    ["bw", "B&W"],
                    ["warm", "Warm"],
                    ["bright", "Bright"],
                  ] as Array<[PhotoEffect, string]>
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setPhotoEffect(key)}
                    className={`rounded-lg border px-2 py-1 text-[11px] font-bold ${
                      photoEffect === key
                        ? "border-[#06b6d4] bg-[#06b6d4] text-[#050914]"
                        : "border-slate-700 bg-[#050914] text-slate-300"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={photoStamp}
                  onChange={(e) => setPhotoStamp(e.target.value)}
                  placeholder="Optional photo label / text overlay..."
                  className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-[#050914] px-2.5 py-1.5 text-[11px] text-white placeholder-[#94a3b8] outline-none focus:border-[#06b6d4]"
                />
                <button
                  type="button"
                  disabled={applyingEdit}
                  onClick={() => void handleApplyPhotoEdits()}
                  className="shrink-0 rounded-lg border border-[#06b6d4]/60 bg-[#050914] px-2.5 py-1.5 text-[11px] font-bold text-[#67e8f9] hover:bg-slate-900 disabled:opacity-50"
                >
                  {applyingEdit ? "Applying..." : "Apply Edit"}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {pendingLocation && (
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-slate-700 bg-[#0b1628] px-3 py-2 text-xs">
          <div className="min-w-0">
            <p className="font-bold text-white">📍 My location</p>
            <p className="truncate text-[11px] text-[#94a3b8]">
              {pendingLocation.distanceLabel || pendingLocation.mapUrl}
            </p>
          </div>
          <button
            type="button"
            onClick={clearPendingAttachments}
            className="rounded-lg bg-[#050914] px-2 py-1 text-[11px] font-bold text-slate-300"
          >
            Remove
          </button>
        </div>
      )}

      {recordedVn && (
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-slate-700 bg-[#0b1628] px-3 py-2 text-xs">
          <p className="font-bold text-[#67e8f9]">
            🎙 Voice Note ({recordedVn.seconds}s / 59s max)
          </p>
          <button
            type="button"
            onClick={clearPendingAttachments}
            className="rounded-lg bg-[#050914] px-2 py-1 text-[11px] font-bold text-slate-300"
          >
            Discard
          </button>
        </div>
      )}

      {(vnStatus || locStatus || uploading || applyingEdit) && (
        <p className="px-1 text-[11px] font-semibold text-[#67e8f9]">
          {uploading
            ? "Uploading attachment..."
            : applyingEdit
            ? "Applying photo edit..."
            : vnStatus || locStatus}
        </p>
      )}

      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="flex items-center gap-1.5"
      >
        <button
          type="button"
          disabled={disabled || uploading || isBlocked}
          onClick={() => setAttachMenuOpen((prev) => !prev)}
          aria-label="Attach media or location"
          title="Attach"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-slate-700 bg-[#0b1628] text-sm text-slate-200 transition hover:border-[#06b6d4] disabled:opacity-40"
        >
          📎
        </button>

        <button
          type="button"
          disabled={disabled || uploading || isBlocked}
          onClick={() => void handleVnButtonClick()}
          aria-label={recordingVn ? "Stop Voice Note" : "Record Voice Note"}
          title={recordingVn ? "Stop Recording" : "Record Voice Note (max 59s)"}
          className={`flex h-10 shrink-0 items-center justify-center gap-1 rounded-full border px-2.5 text-xs font-bold transition disabled:opacity-40 ${
            recordingVn
              ? "border-rose-500 bg-rose-600 text-white"
              : "border-slate-700 bg-[#0b1628] text-slate-200 hover:border-[#06b6d4]"
          }`}
        >
          <span>🎙</span>
          {recordingVn && <span>{vnSeconds}s</span>}
        </button>

        <div className="relative flex h-10 min-w-0 flex-1 items-center rounded-full border border-slate-700 bg-[#0b1628] pr-2 transition focus-within:border-[#06b6d4]">
          <input
            type="text"
            value={text}
            onChange={(e) => handleTextInputChange(e.target.value)}
            disabled={disabled || uploading || isBlocked}
            placeholder={
              isBlocked ? "Messaging unavailable" : `Message ${recipientName}`
            }
            className={`h-full min-w-0 flex-1 rounded-full bg-transparent pl-3.5 text-xs text-white placeholder-[#94a3b8] outline-none disabled:opacity-50 ${
              disappearing24h ? "pr-1.5" : "pr-2"
            }`}
          />
          {disappearing24h && !isBlocked && (
            <span
              title="Disappearing messages (24h) is ON"
              aria-label="Disappearing messages 24h active"
              className="inline-flex h-5 shrink-0 items-center gap-0.5 rounded-full bg-[#050914] px-1.5 text-[9px] font-bold text-[#67e8f9]"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                className="h-2.5 w-2.5"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="9" />
                <path d="M12 7v5l3 2" strokeLinecap="round" />
              </svg>
              <span>24h</span>
            </span>
          )}
        </div>

        <button
          type="submit"
          disabled={!canSend}
          aria-label="Send message"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#06b6d4] text-sm font-black text-[#050914] transition hover:bg-[#67e8f9] disabled:opacity-40"
        >
          &gt;
        </button>
      </form>
    </div>
  );
}