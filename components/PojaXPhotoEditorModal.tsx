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
  mode = "post",
  title,
  initialPrivacy = "everyone",
  submitting = false,
  onClose,
  onConfirm,
}: {
  open: boolean;
  mode?: "avatar" | "post";
  title: string;
  initialPrivacy?: "everyone" | "followers" | "only_me";
  submitting?: boolean;
  onClose: () => void;
  onConfirm: (payload: {
    fullBlob: Blob;
    avatarBlob: Blob | null;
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

  // Circular avatar frame controls (zoom + pan X/Y)
  const [circleZoom, setCircleZoom] = useState<number>(1.2);
  const [circleOffsetX, setCircleOffsetX] = useState<number>(0);
  const [circleOffsetY, setCircleOffsetY] = useState<number>(0);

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
      setCircleZoom(1.2);
      setCircleOffsetX(0);
      setCircleOffsetY(0);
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

  function renderRotatedCanvas(img: HTMLImageElement): HTMLCanvasElement | null {
    const radians = (rotationDeg * Math.PI) / 180;
    const isQuarterTurn = rotationDeg % 180 !== 0;
    const rotatedW = isQuarterTurn ? img.naturalHeight : img.naturalWidth;
    const rotatedH = isQuarterTurn ? img.naturalWidth : img.naturalHeight;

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

    return rotCanvas;
  }

  async function exportFullPhotoBlob(
    rotCanvas: HTMLCanvasElement
  ): Promise<Blob | null> {
    let cropW = rotCanvas.width;
    let cropH = rotCanvas.height;

    if (mode === "post" && cropAspect !== "original") {
      const targetRatio =
        cropAspect === "1:1" ? 1 : cropAspect === "4:5" ? 4 / 5 : 16 / 9;
      const currentRatio = rotCanvas.width / rotCanvas.height;
      if (currentRatio > targetRatio) {
        cropW = Math.round(rotCanvas.height * targetRatio);
      } else {
        cropH = Math.round(rotCanvas.width / targetRatio);
      }
    }

    const cropX = Math.floor((rotCanvas.width - cropW) / 2);
    const cropY = Math.floor((rotCanvas.height - cropH) / 2);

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

  async function exportCircularAvatarBlob(
    rotCanvas: HTMLCanvasElement
  ): Promise<Blob | null> {
    const size = 512;
    const outCanvas = document.createElement("canvas");
    outCanvas.width = size;
    outCanvas.height = size;
    const outCtx = outCanvas.getContext("2d");
    if (!outCtx) return null;

    const minDim = Math.min(rotCanvas.width, rotCanvas.height);
    const sampleSize = Math.max(40, minDim / circleZoom);

    const maxShiftX = Math.max(0, (rotCanvas.width - sampleSize) / 2);
    const maxShiftY = Math.max(0, (rotCanvas.height - sampleSize) / 2);

    const centerX = rotCanvas.width / 2 - (circleOffsetX / 100) * maxShiftX;
    const centerY = rotCanvas.height / 2 - (circleOffsetY / 100) * maxShiftY;

    const sx = Math.max(
      0,
      Math.min(rotCanvas.width - sampleSize, centerX - sampleSize / 2)
    );
    const sy = Math.max(
      0,
      Math.min(rotCanvas.height - sampleSize, centerY - sampleSize / 2)
    );

    outCtx.filter = combinedCssFilter || "none";
    outCtx.drawImage(
      rotCanvas,
      sx,
      sy,
      sampleSize,
      sampleSize,
      0,
      0,
      size,
      size
    );

    return new Promise((resolve) => {
      outCanvas.toBlob((blob) => resolve(blob), "image/jpeg", 0.92);
    });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!sourceUrl || submitting) return;

    const img = imageElRef.current;
    if (!img || !img.naturalWidth || !img.naturalHeight) {
      setFileError("Photo is still loading. Please try again.");
      return;
    }

    const rotCanvas = renderRotatedCanvas(img);
    if (!rotCanvas) {
      setFileError("Could not process photo.");
      return;
    }

    const fullBlob = await exportFullPhotoBlob(rotCanvas);
    if (!fullBlob) {
      setFileError("Could not prepare full photo.");
      return;
    }

    const avatarBlob =
      mode === "avatar" ? await exportCircularAvatarBlob(rotCanvas) : null;

    await onConfirm({
      fullBlob,
      avatarBlob,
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
          <h3 className="text-sm font-medium text-white">{title}</h3>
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
            <span className="text-sm text-sky-300">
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
            {/* Hidden full-resolution source image for canvas rendering */}
            <img
              ref={imageElRef}
              src={sourceUrl}
              alt="Source"
              className="hidden"
            />

            {mode === "avatar" ? (
              <div className="space-y-2.5 rounded-2xl border border-slate-800 bg-black p-3">
                <p className="text-center text-[11px] text-slate-300">
                  Adjust the circle to choose which part shows on your avatar
                  (full photo stays saved)
                </p>

                {/* Live Circular Avatar Crop Preview */}
                <div className="relative mx-auto h-52 w-52 overflow-hidden rounded-full border-2 border-sky-400 bg-slate-900 shadow-lg">
                  <img
                    src={sourceUrl}
                    alt="Avatar circle preview"
                    style={{
                      filter: combinedCssFilter,
                      transform: `translate(${circleOffsetX}%, ${circleOffsetY}%) rotate(${rotationDeg}deg) scale(${circleZoom})`,
                    }}
                    className="h-full w-full object-cover transition-transform"
                  />
                </div>

                {/* Circle Zoom & Position Sliders */}
                <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-900 p-2.5">
                  <label className="block text-[11px] text-slate-300">
                    Circle Zoom ({circleZoom.toFixed(1)}x)
                    <input
                      type="range"
                      min={1}
                      max={3}
                      step={0.05}
                      value={circleZoom}
                      onChange={(e) => setCircleZoom(Number(e.target.value))}
                      className="mt-1 w-full accent-sky-400"
                    />
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="block text-[11px] text-slate-300">
                      Left / Right
                      <input
                        type="range"
                        min={-45}
                        max={45}
                        step={1}
                        value={circleOffsetX}
                        onChange={(e) =>
                          setCircleOffsetX(Number(e.target.value))
                        }
                        className="mt-1 w-full accent-sky-400"
                      />
                    </label>
                    <label className="block text-[11px] text-slate-300">
                      Up / Down
                      <input
                        type="range"
                        min={-45}
                        max={45}
                        step={1}
                        value={circleOffsetY}
                        onChange={(e) =>
                          setCircleOffsetY(Number(e.target.value))
                        }
                        className="mt-1 w-full accent-sky-400"
                      />
                    </label>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex max-h-[44vh] w-full items-center justify-center overflow-hidden rounded-xl border border-slate-800 bg-black p-2">
                <img
                  src={sourceUrl}
                  alt="Edited preview"
                  style={{
                    filter: combinedCssFilter,
                    transform: `rotate(${rotationDeg}deg)`,
                  }}
                  className="max-h-[40vh] w-auto max-w-full object-contain transition-all"
                />
              </div>
            )}

            {/* Rotate & Crop Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900 p-2">
              <button
                type="button"
                onClick={() => setRotationDeg((prev) => (prev + 90) % 360)}
                className="rounded-lg bg-slate-800 px-2.5 py-1.5 text-slate-200 hover:bg-slate-700"
              >
                Rotate 90°
              </button>

              {mode === "post" && (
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
                          ? "bg-sky-400 text-slate-950"
                          : "bg-slate-800 text-slate-300"
                      }`}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
              )}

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
              <option value="only_me">
                Visible to: Only me (locks full photo view)
              </option>
            </select>

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-xl bg-sky-400 py-2.5 text-xs font-medium text-slate-950 hover:bg-sky-300 disabled:opacity-50"
            >
              {submitting
                ? "Saving..."
                : mode === "avatar"
                ? "Save Profile Picture"
                : "Post Photo"}
            </button>
          </div>
        )}
      </form>
    </div>
  );
}