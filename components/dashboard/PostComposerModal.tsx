"use client";

import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase";

type ComposerTab = "text" | "photo" | "video";

type PostComposerModalProps = {
  open: boolean;
  initialTab?: ComposerTab;
  onClose: () => void;
  userId: string;
  userName: string;
  onPostCreated: () => void;
};

const SHORT_TEXT_LIMIT = 120;

const TEXT_BACKGROUNDS = [
  { id: "default", label: "Dark Navy", className: "bg-[#050914] text-white" },
  {
    id: "royal-blue",
    label: "Royal Blue",
    className: "bg-gradient-to-br from-blue-600 to-indigo-800 text-white",
  },
  {
    id: "crimson-red",
    label: "Crimson Red",
    className: "bg-gradient-to-br from-rose-600 to-red-800 text-white",
  },
  {
    id: "pojax-cyan",
    label: "POJAX Cyan",
    className: "bg-gradient-to-br from-cyan-500 to-teal-700 text-[#050914]",
  },
  {
    id: "emerald-green",
    label: "Emerald",
    className: "bg-gradient-to-br from-emerald-600 to-green-800 text-white",
  },
  {
    id: "sunset-gold",
    label: "Sunset Gold",
    className: "bg-gradient-to-br from-amber-500 to-orange-700 text-white",
  },
  {
    id: "midnight-purple",
    label: "Purple",
    className: "bg-gradient-to-br from-purple-600 to-fuchsia-800 text-white",
  },
];

const TEXT_FONTS = [
  { id: "font-sans", label: "Modern Sans" },
  { id: "font-serif", label: "Classic Serif" },
  { id: "font-mono", label: "Clean Mono" },
  { id: "font-sans tracking-wide", label: "Wide Headline" },
];

const VIDEO_CATEGORIES = [
  "Funny",
  "News",
  "Education",
  "Music",
  "Sports",
  "Technology",
  "Lifestyle",
  "Business & Finance",
];

const MAX_REEL_SECONDS = 300; // Strictly 5 minutes max for Reels

export default function PostComposerModal({
  open,
  initialTab = "text",
  onClose,
  userId,
  userName,
  onPostCreated,
}: PostComposerModalProps) {
  const [tab, setTab] = useState<ComposerTab>(initialTab);
  const [text, setText] = useState("");
  const [selectedBgId, setSelectedBgId] = useState("default");
  const [customBgPreview, setCustomBgPreview] = useState<string | null>(null);
  const [selectedFont, setSelectedFont] = useState("font-sans");
  const [visibility, setVisibility] = useState<"public" | "followers">("public");

  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [mediaPreviewUrl, setMediaPreviewUrl] = useState<string | null>(null);
  const [publishAsReel, setPublishAsReel] = useState(false);
  const [videoCategory, setVideoCategory] = useState("");
  const [videoDurationSeconds, setVideoDurationSeconds] = useState<number>(0);

  const [error, setError] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const bgImageInputRef = useRef<HTMLInputElement>(null);

  const trimmedLength = text.trim().length;
  const isLongTextPost = trimmedLength > SHORT_TEXT_LIMIT;

  useEffect(() => {
    if (tab === "text" && isLongTextPost) {
      setSelectedBgId("default");
      setCustomBgPreview(null);
    }
  }, [tab, isLongTextPost]);

  if (!open) return null;

  const activeBg =
    TEXT_BACKGROUNDS.find((bg) => bg.id === selectedBgId) ??
    TEXT_BACKGROUNDS[0];

  const canUseBackground = tab === "text" && !isLongTextPost;

  function handleSelectMedia(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    setError(null);
    if (!file) return;

    if (tab === "photo") {
      if (!file.type.startsWith("image/")) {
        setError("Please select a valid image file (JPG, PNG, or WebP).");
        return;
      }
      if (file.size > 15 * 1024 * 1024) {
        setError("Image size must be 15 MB or less.");
        return;
      }
      setMediaFile(file);
      setMediaPreviewUrl(URL.createObjectURL(file));
      return;
    }

    if (tab === "video") {
      if (!file.type.startsWith("video/")) {
        setError("Please select a valid video file (MP4, WebM, or MOV).");
        return;
      }
      if (file.size > 100 * 1024 * 1024) {
        setError("Video size must be 100 MB or less.");
        return;
      }

      const objectUrl = URL.createObjectURL(file);
      const tempVideo = document.createElement("video");
      tempVideo.preload = "metadata";
      tempVideo.src = objectUrl;
      tempVideo.onloadedmetadata = () => {
        const seconds = Math.round(tempVideo.duration || 0);
        setVideoDurationSeconds(seconds);
        if (publishAsReel && seconds > MAX_REEL_SECONDS) {
          setError(
            "Reels cannot exceed 5 minutes (300 seconds). Switch to Normal Video or choose a shorter clip."
          );
        }
      };

      setMediaFile(file);
      setMediaPreviewUrl(objectUrl);
    }
  }

  function handleSelectCustomTextBg(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (isLongTextPost) {
      setError("Long posts do not use custom background images.");
      return;
    }
    if (!file.type.startsWith("image/")) {
      setError("Please choose an image file for your text post background.");
      return;
    }
    setCustomBgPreview(URL.createObjectURL(file));
  }

  async function handlePublish(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (tab === "text" && !text.trim()) {
      setError("Please write something before publishing.");
      return;
    }

    if ((tab === "photo" || tab === "video") && !mediaFile) {
      setError(`Please choose a ${tab} file to upload.`);
      return;
    }

    if (tab === "video") {
      if (!videoCategory) {
        setError("Please select a category for your video before publishing.");
        return;
      }
      if (publishAsReel && videoDurationSeconds > MAX_REEL_SECONDS) {
        setError(
          "Reels have a strict maximum duration of 5 minutes. Switch to Regular Video or select a shorter video."
        );
        return;
      }
    }

    setPublishing(true);
    const supabase = createClient();

    try {
      let uploadedPath: string | null = null;
      const uploadedBucket: "post-media" | "private-post-media" =
        visibility === "public" ? "post-media" : "private-post-media";

      if (mediaFile) {
        const ext = mediaFile.name.split(".").pop() || "bin";
        const fileName = `${userId}/${Date.now()}-${Math.random()
          .toString(36)
          .slice(2, 8)}.${ext}`;

        const targetBucket =
          tab === "video" && publishAsReel ? "reels-media" : uploadedBucket;

        const { error: uploadError } = await supabase.storage
          .from(targetBucket)
          .upload(fileName, mediaFile, {
            contentType: mediaFile.type,
            upsert: false,
          });

        if (uploadError) {
          throw new Error(uploadError.message);
        }

        uploadedPath = fileName;

        // If published as a Reel, record in reels table (<= 5 min) without duplicating media
        if (tab === "video" && publishAsReel) {
          const { error: reelError } = await supabase.from("reels").insert({
            user_id: userId,
            caption: `[${videoCategory}] ${text.trim()}`.trim(),
            video_path: uploadedPath,
            duration_seconds: videoDurationSeconds || null,
          });

          if (reelError) {
            throw new Error(reelError.message);
          }
        }
      }

      // Long text posts never keep background styling
      const metaTags: string[] = [];
      if (tab === "text" && !isLongTextPost && selectedBgId !== "default") {
        metaTags.push(`bg:${selectedBgId}`);
      }
      if (tab === "text" && selectedFont !== "font-sans") {
        metaTags.push(`font:${selectedFont}`);
      }
      if (tab === "video" && videoCategory) {
        metaTags.push(`cat:${videoCategory}`);
      }
      if (tab === "video" && publishAsReel) {
        metaTags.push("type:reel");
      }

      const storedContent =
        metaTags.length > 0
          ? `[[${metaTags.join("|")}]] ${text.trim()}`.trim()
          : text.trim();

      const { error: postError } = await supabase.from("posts").insert({
        user_id: userId,
        content: storedContent,
        media_path: uploadedPath,
        media_type:
          tab === "photo" ? "image" : tab === "video" ? "video" : null,
        media_bucket: uploadedBucket,
        visibility,
      });

      if (postError) {
        throw new Error(postError.message);
      }

      setText("");
      setMediaFile(null);
      setMediaPreviewUrl(null);
      setCustomBgPreview(null);
      setVideoCategory("");
      setPublishing(false);
      onPostCreated();
      onClose();
    } catch (err) {
      setPublishing(false);
      setError(
        err instanceof Error
          ? err.message
          : "Could not publish post. Please try again."
      );
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="composer-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm"
    >
      <form
        onSubmit={handlePublish}
        className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-cyan-500/40 bg-[#0b1628] p-5 font-normal text-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <h2 id="composer-modal-title" className="text-base font-normal">
            Create Post — {userName}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs font-normal text-slate-300 hover:border-cyan-400 hover:text-white"
          >
            Cancel
          </button>
        </div>

        {/* Post Type Switcher */}
        <div className="mt-3.5 grid grid-cols-3 gap-2">
          {(
            [
              { id: "text", label: "Text & Backgrounds" },
              { id: "photo", label: "Photo + Caption" },
              { id: "video", label: "Video / Reel" },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setError(null);
                setMediaFile(null);
                setMediaPreviewUrl(null);
              }}
              className={`rounded-xl border py-2 text-xs font-normal transition ${
                tab === item.id
                  ? "border-cyan-400 bg-cyan-500/20 text-cyan-200"
                  : "border-slate-700 bg-[#050914] text-slate-400 hover:text-white"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Live Text / Caption Preview */}
        <div className="mt-4">
          {tab === "text" ? (
            canUseBackground ? (
              <div
                style={
                  customBgPreview
                    ? {
                        backgroundImage: `linear-gradient(rgba(5,9,20,0.45), rgba(5,9,20,0.45)), url(${customBgPreview})`,
                        backgroundSize: "cover",
                        backgroundPosition: "center",
                      }
                    : undefined
                }
                className={`flex min-h-40 items-center justify-center rounded-2xl border border-slate-700 p-5 transition ${
                  customBgPreview ? "text-white" : activeBg.className
                }`}
              >
                <textarea
                  rows={4}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="WHAT'S ON YOUR MIND..."
                  className={`w-full resize-none bg-transparent text-center text-xl font-normal placeholder-current/60 focus:outline-none sm:text-2xl ${selectedFont}`}
                />
              </div>
            ) : (
              <div className="rounded-2xl border border-slate-700 bg-[#050914] p-4">
                <textarea
                  rows={6}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="WHAT'S ON YOUR MIND..."
                  className={`w-full resize-none bg-transparent text-left text-sm font-normal leading-relaxed text-slate-100 placeholder-slate-400 focus:outline-none ${selectedFont}`}
                />
              </div>
            )
          ) : (
            <textarea
              rows={3}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={
                tab === "photo"
                  ? "Write a caption for your photo..."
                  : "Describe your video or Reel..."
              }
              className="w-full rounded-xl border border-slate-700 bg-[#050914] p-3.5 text-sm font-normal text-white placeholder-slate-400 focus:border-cyan-500 focus:outline-none"
            />
          )}
        </div>

        {/* Text Post Background Colors, Background Photo & Font Picker */}
        {tab === "text" && (
          <div className="mt-3.5 space-y-3 rounded-xl border border-slate-800 bg-[#050914] p-3.5">
            {isLongTextPost ? (
              <p className="text-xs font-normal text-slate-400">
                Long posts (over {SHORT_TEXT_LIMIT} characters) stay at normal
                text size without a background theme.
              </p>
            ) : (
              <div>
                <p className="mb-1.5 text-xs font-normal text-slate-300">
                  Background Color or Upload Background Photo (Short posts)
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {TEXT_BACKGROUNDS.map((bg) => (
                    <button
                      key={bg.id}
                      type="button"
                      title={bg.label}
                      onClick={() => {
                        setSelectedBgId(bg.id);
                        setCustomBgPreview(null);
                      }}
                      className={`h-7 w-7 rounded-full border-2 ${bg.className} ${
                        selectedBgId === bg.id && !customBgPreview
                          ? "scale-110 border-white"
                          : "border-slate-600"
                      }`}
                    />
                  ))}
                  <button
                    type="button"
                    onClick={() => bgImageInputRef.current?.click()}
                    className="rounded-full border border-cyan-500/40 px-3 py-1 text-[11px] font-normal text-cyan-300 hover:bg-cyan-500/10"
                  >
                    + Upload Photo Bg
                  </button>
                  <input
                    ref={bgImageInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleSelectCustomTextBg}
                    className="hidden"
                  />
                </div>
              </div>
            )}

            <div>
              <p className="mb-1.5 text-xs font-normal text-slate-300">
                Text Font Style
              </p>
              <div className="flex flex-wrap gap-2">
                {TEXT_FONTS.map((font) => (
                  <button
                    key={font.id}
                    type="button"
                    onClick={() => setSelectedFont(font.id)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-normal ${font.id} ${
                      selectedFont === font.id
                        ? "border-cyan-400 bg-cyan-500/20 text-cyan-200"
                        : "border-slate-700 bg-[#0b1628] text-slate-300"
                    }`}
                  >
                    {font.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Photo / Video Upload & Reel + Category Controls */}
        {(tab === "photo" || tab === "video") && (
          <div className="mt-3.5 space-y-3 rounded-xl border border-slate-800 bg-[#050914] p-3.5">
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="rounded-full border border-cyan-500/40 bg-[#0b1628] px-4 py-2 text-xs font-normal text-cyan-300 hover:bg-cyan-500/10"
              >
                {mediaFile
                  ? `Change ${tab === "photo" ? "Photo" : "Video"}`
                  : `Choose ${tab === "photo" ? "Photo" : "Video"} File`}
              </button>
              {mediaFile && (
                <span className="truncate pl-2 text-xs font-normal text-slate-400">
                  {mediaFile.name}
                </span>
              )}
              <input
                ref={fileInputRef}
                type="file"
                accept={tab === "photo" ? "image/*" : "video/*"}
                onChange={handleSelectMedia}
                className="hidden"
              />
            </div>

            {mediaPreviewUrl && tab === "photo" && (
              <img
                src={mediaPreviewUrl}
                alt="Upload preview"
                className="max-h-60 w-full rounded-xl object-cover"
              />
            )}

            {mediaPreviewUrl && tab === "video" && (
              <video
                src={mediaPreviewUrl}
                controls
                className="max-h-60 w-full rounded-xl bg-black"
              />
            )}

            {tab === "video" && (
              <div className="space-y-3 border-t border-slate-800 pt-3">
                {/* Video vs Reel Toggle (5 min max for Reels) */}
                <div>
                  <p className="text-xs font-normal text-slate-300">
                    Publish Destination
                  </p>
                  <div className="mt-1.5 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setPublishAsReel(false);
                        setError(null);
                      }}
                      className={`rounded-xl border p-2.5 text-left text-xs font-normal ${
                        !publishAsReel
                          ? "border-cyan-400 bg-cyan-500/20 text-cyan-200"
                          : "border-slate-700 bg-[#0b1628] text-slate-400"
                      }`}
                    >
                      <span className="block">Standard Video</span>
                      <span className="text-[11px] opacity-80">
                        Appears in Home Feed with viewer count
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setPublishAsReel(true);
                        if (videoDurationSeconds > MAX_REEL_SECONDS) {
                          setError(
                            "Reels cannot exceed 5 minutes (300 seconds)."
                          );
                        }
                      }}
                      className={`rounded-xl border p-2.5 text-left text-xs font-normal ${
                        publishAsReel
                          ? "border-cyan-400 bg-cyan-500/20 text-cyan-200"
                          : "border-slate-700 bg-[#0b1628] text-slate-400"
                      }`}
                    >
                      <span className="block">Also Publish to Reels</span>
                      <span className="text-[11px] opacity-80">
                        Max duration: 5 minutes
                      </span>
                    </button>
                  </div>
                </div>

                {/* Mandatory Category Selection */}
                <div>
                  <label
                    htmlFor="video-category-select"
                    className="block text-xs font-normal text-slate-300"
                  >
                    Video Category (Required)
                  </label>
                  <select
                    id="video-category-select"
                    value={videoCategory}
                    onChange={(e) => setVideoCategory(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-slate-700 bg-[#0b1628] px-3 py-2 text-sm font-normal text-white focus:border-cyan-500 focus:outline-none"
                  >
                    <option value="">Select a category...</option>
                    {VIDEO_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}
          </div>
        )}

        {error && (
          <p className="mt-3 rounded-xl border border-rose-500/40 bg-rose-950/40 px-3.5 py-2.5 text-xs font-normal text-rose-300">
            {error}
          </p>
        )}

        {/* Audience & Submit */}
        <div className="mt-4 flex items-center justify-between gap-3 border-t border-slate-800 pt-3.5">
          <select
            value={visibility}
            onChange={(e) =>
              setVisibility(e.target.value as "public" | "followers")
            }
            aria-label="Post audience visibility"
            className="rounded-full border border-slate-700 bg-[#050914] px-3.5 py-2 text-xs font-normal text-slate-200 focus:border-cyan-500 focus:outline-none"
          >
            <option value="public">Public (Everyone)</option>
            <option value="followers">Followers Only</option>
          </select>

          <button
            type="submit"
            disabled={publishing}
            className="rounded-full bg-cyan-500 px-6 py-2.5 text-xs font-normal text-[#050914] transition hover:bg-cyan-300 disabled:opacity-50"
          >
            {publishing ? "Publishing..." : "Publish Post"}
          </button>
        </div>
      </form>
    </div>
  );
}