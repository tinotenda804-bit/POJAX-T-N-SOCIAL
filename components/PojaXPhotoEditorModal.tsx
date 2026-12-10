"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";

type FilterPreset = {
  id: string;
  label: string;
  cssFilter: string;
};

type CropAspect = "original" | "1:1" | "4:5" | "16:9";

const IPHONE_FILTERS: FilterPreset[] = [
  { id: "original", label: "Original", cssFilter: "none" },
  {
    id: "vivid",
    label: "Vivid",
    cssFilter: "saturate(1.38) contrast(1.12) brightness(1.03)",
  },
  {
    id: "warm",
    label: "Vivid Warm",
    cssFilter: "saturate(1.28) sepia(0.18) brightness(1.04)",
  },
  {
    id: "cool",
    label: "Vivid Cool",
    cssFilter: "saturate(1.2) hue-rotate(-10deg) brightness(1.03)",
  },
  {
    id: "dramatic",
    label: "Dramatic",
    cssFilter: "contrast(1.32) saturate(0.88) brightness(0.95)",
  },
  {
    id: "mono",
    label: "Mono",
    cssFilter: "grayscale(1) contrast(1.12)",
  },
  {
    id: "noir",
    label: "Noir",
    cssFilter: "grayscale(1) contrast(1.45) brightness(0.9)",
  },
  {
    id: "fade",
    label: "Fade",
    cssFilter: "contrast(0.85) brightness(1.08) saturate(0.82)",
  },
];

export default function PojaXPhotoEditorModal({
  open,
  title,
  initialPrivacy = "everyone",
  submitting = false,
  onClose,
  onConfirm,
}: {
  open: boolean;
  title: string;
  initialPrivacy?: "everyone" | "followers" | "only_me";
  submitting?: boolean;
  onClose: () => void;
  onConfirm: (payload: {
    blob: Blob;
    fileName: string;
    caption: string;
    privacy: "everyone" | "followers" | "only_me";
  }) => Promise<void> | void;
}) {
  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  const [fileError, setFileError] = useState("");
  const [selectedFilter, setSelectedFilter] = useState<string>("original");
  const [rotationDeg, setRotationDeg] = useState<number>(0);
  const [cropAspect, setCropAspect] = useState<CropAspect>("original");
  const [brightness, setBrightness] = useState<number>(100);
  const [contrast, setContrast] = useState<number>(100);
  const [caption, setCaption] = useState<string>("");
  const [privacy, setPrivacy] = useState<"everyone" | "followers" | "only_me">(
    initialPrivacy
  );

  const imageElRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    setPrivacy(initialPrivacy);
  }, [initialPrivacy]);

  useEffect(() => {
    if (!open) {
      if (sourceUrl) URL.revokeObjectURL(sourceUrl);
      setSourceUrl(null);
      setFileError("");
      setSelectedFilter("original");
      setRotationDeg(0);
      setCropAspect("original");
      setBrightness(100);
      setContrast(100);
      setCaption("");
    }
  }, [open]);

  const activePreset = useMemo(
    () =>
      IPHONE_FILTERS.find((f) => f.id === selectedFilter) ?? IPHONE_FILTERS[0],
    [selectedFilter]
  );

  const combinedCssFilter = useMemo(() => {
    const base = activePreset.cssFilter === "none" ? "" : activePreset.cssFilter;
    return `${base} brightness(${brightness}%) contrast(${contrast}%)`.trim();
  }, [activePreset, brightness, contrast]);

  function handleSelectFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    setFileError("");

    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setFileError("Only photo files (JPG, PNG, WebP) are supported here.");
      return;
    }

    if (sourceUrl) URL.revokeObjectURL(sourceUrl);
    const nextUrl = URL.createObjectURL(file);
    setSourceUrl(nextUrl);
  }

  async function exportEditedBlob(): Promise<Blob | null> {
    const img = imageElRef.current;
    if (!img || !img.naturalWidth || !img.naturalHeight) return null;

    const radians = (rotationDeg * Math.PI) / 180;
    const isQuarterTurn = rotationDeg % 180 !== 0;
    const rotatedW = isQuarterTurn ? img.naturalHeight : img.naturalWidth;
    const rotatedH = isQuarterTurn ? img.naturalWidth : img.naturalHeight;

    // 1. Draw rotated image onto intermediate canvas
    const rotCanvas = document.createElement("canvas");
    rotCanvas.width = rotatedW;
    rotCanvas.height = rotatedH;
    const rotCtx = rotCanvas.getContext("2d");
    if (!rotCtx) return null;

    rotCtx.save();
    rotCtx.translate(rotatedW / 2, rotatedH / 2);
    rotCtx.rotate(radians);
    rotCtx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
    rotCtx.restore();

    // 2. Compute crop box from rotated dimensions
    let cropW = rotatedW;
    let cropH = rotatedH;

    if (cropAspect !== "original") {
      const targetRatio =
        cropAspect === "1:1" ? 1 : cropAspect === "4:5" ? 4 / 5 : 16 / 9;
      const currentRatio = rotatedW / rotatedH;
      if (currentRatio > targetRatio) {
        cropW = Math.round(rotatedH * targetRatio);
      } else {
        cropH = Math.round(rotatedW / targetRatio);
      }
    }

    const cropX = Math.floor((rotatedW - cropW) / 2);
    const cropY = Math.floor((rotatedH - cropH) / 2);

    // 3. Draw cropped & filtered result
    const outCanvas = document.createElement("canvas");
    outCanvas.width = cropW;
    outCanvas.height = cropH;
    const outCtx = outCanvas.getContext("2d");
    if (!outCtx) return null;

    outCtx.filter = combinedCssFilter || "none";
    outCtx.drawImage(
      rotCanvas,
      cropX,
      cropY,
      cropW,
      cropH,
      0,
      0,
      cropW,
      cropH
    );

    return new Promise((resolve) => {
      outCanvas.toBlob((blob) => resolve(blob), "image/jpeg", 0.92);
    });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!sourceUrl || submitting) return;

    const blob = await exportEditedBlob();
    if (!blob) {
      setFileError("Could not process edited photo. Please try again.");
      return;
    }

    await onConfirm({
      blob,
      fileName: `pojox-photo-${Date.now()}.jpg`,
      caption: caption.trim(),
      privacy,
    });
  }

  if (!open) return null;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-3"
    >
      <form
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
        className="max-h-[94vh] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-700 bg-[#0f172a] p-4 text-xs text-white shadow-2xl"
      >
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-white">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full bg-slate-800 px-3 py-1 text-xs text-slate-200 hover:bg-slate-700"
          >
            Close
          </button>
        </div>

        {fileError && (
          <p className="mb-3 rounded-xl border border-rose-500/40 bg-rose-950/60 p-2.5 text-xs text-rose-200">
            {fileError}
          </p>
        )}

        {!sourceUrl ? (
          <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-slate-600 bg-slate-900/70 p-8 text-center hover:border-sky-400">
            <span className="text-sm font-medium text-sky-300">
              Select a photo from your device
            </span>
            <span className="mt-1 text-[11px] text-slate-400">
              Photos only (JPG, PNG, WebP) • Full photo preserved
            </span>
            <input
              type="file"
              accept="image/*"
              onChange={handleSelectFile}
              className="hidden"
            />
          </label>
        ) : (
          <div className="space-y-3">
            {/* Full photo preview without cropping container */}
            <div className="flex max-h-[44vh] w-full items-center justify-center overflow-hidden rounded-xl border border-slate-800 bg-black p-2">
              <img
                ref={imageElRef}
                src={sourceUrl}
                alt="Edited preview"
                style={{
                  filter: combinedCssFilter,
                  transform: `rotate(${rotationDeg}deg)`,
                }}
                className="max-h-[40vh] w-auto max-w-full object-contain transition-all"
              />
            </div>

            {/* Rotate & Crop Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900 p-2">
              <button
                type="button"
                onClick={() => setRotationDeg((prev) => (prev + 90) % 360)}
                className="rounded-lg bg-slate-800 px-2.5 py-1.5 text-slate-200 hover:bg-slate-700"
              >
                Rotate 90°
              </button>

              <div className="flex items-center gap-1">
                {(
                  [
                    { id: "original", label: "Full" },
                    { id: "1:1", label: "1:1" },
                    { id: "4:5", label: "4:5" },
                    { id: "16:9", label: "16:9" },
                  ] as { id: CropAspect; label: string }[]
                ).map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setCropAspect(c.id)}
                    className={`rounded-lg px-2 py-1 ${
                      cropAspect === c.id
                        ? "bg-sky-400 font-medium text-slate-950"
                        : "bg-slate-800 text-slate-300"
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>

              <label className="cursor-pointer rounded-lg bg-slate-800 px-2.5 py-1.5 text-sky-300 hover:bg-slate-700">
                Change
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleSelectFile}
                  className="hidden"
                />
              </label>
            </div>

            {/* iPhone-style Filter Strip */}
            <div>
              <p className="mb-1.5 text-[11px] text-slate-400">Filters</p>
              <div className="flex gap-1.5 overflow-x-auto pb-1">
                {IPHONE_FILTERS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setSelectedFilter(preset.id)}
                    className={`shrink-0 rounded-xl border px-3 py-1.5 text-xs ${
                      selectedFilter === preset.id
                        ? "border-sky-400 bg-sky-400/20 text-sky-200"
                        : "border-slate-800 bg-slate-900 text-slate-300"
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Brightness & Contrast Sliders */}
            <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-slate-800 bg-slate-900 p-2.5">
              <label className="text-[11px] text-slate-300">
                Brightness ({brightness}%)
                <input
                  type="range"
                  min={60}
                  max={140}
                  value={brightness}
                  onChange={(e) => setBrightness(Number(e.target.value))}
                  className="mt-1 w-full accent-sky-400"
                />
              </label>
              <label className="text-[11px] text-slate-300">
                Contrast ({contrast}%)
                <input
                  type="range"
                  min={60}
                  max={150}
                  value={contrast}
                  onChange={(e) => setContrast(Number(e.target.value))}
                  className="mt-1 w-full accent-sky-400"
                />
              </label>
            </div>

            <input
              type="text"
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Write a caption (supports @username mentions)..."
              className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white outline-none focus:border-sky-400"
            />

            <select
              value={privacy}
              onChange={(e) =>
                setPrivacy(e.target.value as "everyone" | "followers" | "only_me")
              }
              className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white outline-none focus:border-sky-400"
            >
              <option value="everyone">Visible to: Everyone</option>
              <option value="followers">Visible to: Followers only</option>
              <option value="only_me">Visible to: Only me</option>
            </select>

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-xl bg-sky-400 py-2.5 text-xs font-semibold text-slate-950 hover:bg-sky-300 disabled:opacity-50"
            >
              {submitting ? "Posting Photo..." : "Post Photo"}
            </button>
          </div>
        )}
      </form>
    </div>
  );
}