"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase";
import PojaXPhotoEditorModal from "@/components/PojaXPhotoEditorModal";
import PojaXAvatarLink, {
  clearPojaXAvatarCache,
} from "@/components/PojaXAvatarLink";

type ProfileTab = "posts" | "photos" | "reels" | "likes" | "about";
type OnlineVisibility = "everyone" | "followers" | "only_me";

type ProfilePhotoItem = {
  id: string;
  userId: string;
  imageUrl: string;
  avatarCropUrl: string | null;
  storagePath: string | null;
  caption: string;
  privacyMode: OnlineVisibility;
  isCurrentAvatar: boolean;
  createdAt: string;
  likesCount: number;
  likedByMe: boolean;
  commentsCount: number;
};

type PhotoCommentItem = {
  id: string;
  photoId: string;
  userId: string;
  authorName: string;
  authorAvatar: string | null;
  commentText: string;
  createdAt: string;
};

type TimelineItem = {
  id: string;
  authorId: string;
  titleOrCaption: string;
  createdAt: string;
  mediaUrl: string | null;
  mediaType: "text" | "photo" | "video" | "reel";
  postContext: string;
  privacyMode: OnlineVisibility;
  viewsCount: number;
};

type FollowPerson = {
  id: string;
  fullName: string;
  username: string;
  avatarUrl: string | null;
};

type ProfileRecord = {
  id: string;
  fullName: string;
  username: string;
  usernameUpdatedAt: string | null;
  bio: string;
  workInfo: string;
  educationInfo: string;
  currentCity: string;
  hometown: string;
  websiteUrl: string;
  relationshipStatus: string;
  joinedAt: string;
  avatarUrl: string | null;
  pojaredActive: boolean;
  followersAwardActive: boolean;
  followersAwardMilestone: string | null;
  hasAnyUnlockedAward: boolean;
  showOnlineStatus: boolean;
  isOnline: boolean;
  onlineVisibility: OnlineVisibility;
  isPrivateAccount: boolean;
  followersCount: number;
  followingCount: number;
};

const MENTION_REGEX = /(@[a-zA-Z0-9._]{2,24})/g;
const USERNAME_ALLOWED_REGEX = /^[a-z0-9_]+(\.[a-z0-9_]+)*$/;

function stripReelMeta(raw: string | null | undefined): string {
  const safe = raw ?? "";
  const match = safe.match(/^\[\[([^\]]*)\]\]\s*([\s\S]*)$/);
  if (!match) {
    return safe.replace(/\[\[[^\]]*\]\]/g, "").trim();
  }
  return match[2].trim();
}

function validateUsernameClient(raw: string): {
  valid: boolean;
  clean: string;
  error?: string;
} {
  const clean = raw.trim().toLowerCase();
  if (clean.length < 3 || clean.length > 24) {
    return {
      valid: false,
      clean,
      error: "Username must be 3 to 24 characters long.",
    };
  }
  if (!USERNAME_ALLOWED_REGEX.test(clean)) {
    return {
      valid: false,
      clean,
      error:
        "Only letters, numbers, underscores (_), and single dots (.) are allowed.",
    };
  }
  return { valid: true, clean };
}

function renderTextWithMentions(text: string) {
  if (!text) return null;
  const parts = text.split(MENTION_REGEX);
  return parts.map((part, idx) => {
    if (/^@[a-zA-Z0-9._]{2,24}$/.test(part)) {
      const handle = part.slice(1).toLowerCase();
      return (
        <Link
          key={`${handle}-${idx}`}
          href={`/profile/${encodeURIComponent(handle)}`}
          onClick={(e) => e.stopPropagation()}
          className="text-sky-300 hover:underline"
        >
          {part}
        </Link>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function formatCompactCount(num: number): string {
  if (num >= 1_000_000) {
    return `${(num / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  }
  if (num >= 1_000) {
    return `${(num / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  }
  return String(Math.max(0, num));
}

function formatShortAge(iso: string): string {
  const diffMs = Math.max(0, Date.now() - new Date(iso).getTime());
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `${Math.max(1, mins)}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  const months = Math.floor(days / 30);
  return `${months}mo ago`;
}

export default function PojaXProfileView({
  requestedUserIdOrHandle,
}: {
  requestedUserIdOrHandle?: string;
}) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);

  const [viewerId, setViewerId] = useState<string | null>(null);
  const [viewerName, setViewerName] = useState("PojaX User");
  const [profile, setProfile] = useState<ProfileRecord | null>(null);

  const [photos, setPhotos] = useState<ProfilePhotoItem[]>([]);
  const [posts, setPosts] = useState<TimelineItem[]>([]);
  const [profileReels, setProfileReels] = useState<TimelineItem[]>([]);
  const [likedPosts, setLikedPosts] = useState<TimelineItem[]>([]);
  const [followersList, setFollowersList] = useState<FollowPerson[]>([]);
  const [followingList, setFollowingList] = useState<FollowPerson[]>([]);

  const [activeTab, setActiveTab] = useState<ProfileTab>("posts");
  const [isFollowing, setIsFollowing] = useState(false);
  const [hasActiveSeeMi, setHasActiveSeeMi] = useState(false);
  const [previewAsPublic, setPreviewAsPublic] = useState(false);

  const [loading, setLoading] = useState(true);
  const [followBusy, setFollowBusy] = useState(false);
  const [togglingAward, setTogglingAward] = useState(false);
  const [deletingPhotoId, setDeletingPhotoId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");

  // Menus and modals
  const [showAvatarMenu, setShowAvatarMenu] = useState(false);
  const [showCornerMenu, setShowCornerMenu] = useState(false);
  const [editorMode, setEditorMode] = useState<"avatar" | "post" | null>(null);
  const [submittingPhoto, setSubmittingPhoto] = useState(false);

  const [showUsernameModal, setShowUsernameModal] = useState(false);
  const [followModalMode, setFollowModalMode] = useState<
    "followers" | "following" | null
  >(null);

  // Username change state
  const [draftUsername, setDraftUsername] = useState("");
  const [savingUsername, setSavingUsername] = useState(false);

  // About & Privacy editor state
  const [editingAbout, setEditingAbout] = useState(false);
  const [draftBio, setDraftBio] = useState("");
  const [draftWork, setDraftWork] = useState("");
  const [draftEducation, setDraftEducation] = useState("");
  const [draftCity, setDraftCity] = useState("");
  const [draftHometown, setDraftHometown] = useState("");
  const [draftWebsite, setDraftWebsite] = useState("");
  const [draftRelationship, setDraftRelationship] = useState("");
  const [draftPrivateAccount, setDraftPrivateAccount] = useState(false);
  const [draftShowOnline, setDraftShowOnline] = useState(true);
  const [draftOnlineVis, setDraftOnlineVis] =
    useState<OnlineVisibility>("everyone");
  const [savingAbout, setSavingAbout] = useState(false);

  // Photo viewer modal (like, comment, share)
  const [activePhotoId, setActivePhotoId] = useState<string | null>(null);
  const [comments, setComments] = useState<PhotoCommentItem[]>([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [newCommentText, setNewCommentText] = useState("");
  const [postingComment, setPostingComment] = useState(false);

  // Video / Reel viewer modal
  const [activeReel, setActiveReel] = useState<TimelineItem | null>(null);

  const isActualOwner = Boolean(
    viewerId && profile && viewerId === profile.id
  );
  const isOwnerMode = isActualOwner && !previewAsPublic;

  const canViewAccountContent = useMemo(() => {
    if (!profile) return false;
    if (isOwnerMode) return true;
    if (!profile.isPrivateAccount) return true;
    return Boolean(viewerId && isFollowing);
  }, [profile, isOwnerMode, viewerId, isFollowing]);

  const canOpenFullPhoto = useCallback(
    (photo: ProfilePhotoItem | null): boolean => {
      if (!photo) return false;
      if (isOwnerMode) return true;
      if (photo.privacyMode === "only_me") return false;
      if (photo.privacyMode === "followers") {
        return Boolean(viewerId && isFollowing);
      }
      return canViewAccountContent;
    },
    [isOwnerMode, viewerId, isFollowing, canViewAccountContent]
  );

  const resolveReelVideoUrl = useCallback(
    async (videoPath: string | null | undefined): Promise<string | null> => {
      const clean = String(videoPath || "").trim();
      if (!clean) return null;
      if (clean.startsWith("http://") || clean.startsWith("https://")) {
        return clean;
      }
      const { data: signed } = await supabase.storage
        .from("reels-media")
        .createSignedUrl(clean, 3600);
      if (signed?.signedUrl) {
        return signed.signedUrl;
      }
      const { data: pub } = supabase.storage
        .from("reels-media")
        .getPublicUrl(clean);
      return pub?.publicUrl || null;
    },
    [supabase]
  );

  const loadCommentsForPhoto = useCallback(
    async (photoId: string) => {
      setLoadingComments(true);
      try {
        const { data: rawComments } = await supabase
          .from("profile_photo_comments")
          .select("id,photo_id,user_id,comment_text,created_at")
          .eq("photo_id", photoId)
          .order("created_at", { ascending: true });

        const rows = rawComments ?? [];
        const authorIds = Array.from(
          new Set(rows.map((r) => String(r.user_id)))
        );
        const profileMap = new Map<
          string,
          { name: string; avatar: string | null }
        >();

        if (authorIds.length > 0) {
          const [profRes, pubRes] = await Promise.all([
            supabase
              .from("profiles")
              .select("id,full_name,avatar_url")
              .in("id", authorIds),
            supabase
              .from("member_public_profiles")
              .select("user_id,display_name,avatar_url")
              .in("user_id", authorIds),
          ]);

          for (const p of pubRes.data ?? []) {
            const uid = String(p.user_id || "");
            if (!uid) continue;
            profileMap.set(uid, {
              name: String(
                p.display_name || `User ${uid.slice(0, 6)}`
              ).trim(),
              avatar: (p.avatar_url as string | null) ?? null,
            });
          }

          for (const p of profRes.data ?? []) {
            const uid = String(p.id || "");
            if (!uid) continue;
            const prev = profileMap.get(uid);
            profileMap.set(uid, {
              name: String(p.full_name || prev?.name || `User ${uid.slice(0, 6)}`).trim(),
              avatar: (p.avatar_url as string | null) ?? prev?.avatar ?? null,
            });
          }
        }

        setComments(
          rows.map((r) => {
            const uid = String(r.user_id);
            const info = profileMap.get(uid);
            return {
              id: String(r.id),
              photoId: String(r.photo_id),
              userId: uid,
              authorName: info?.name || `User ${uid.slice(0, 6)}`,
              authorAvatar: info?.avatar ?? null,
              commentText: String(r.comment_text || ""),
              createdAt: String(r.created_at || new Date().toISOString()),
            };
          })
        );
      } finally {
        setLoadingComments(false);
      }
    },
    [supabase]
  );

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setNotice("");

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      const currentUid = user?.id ?? null;
      setViewerId(currentUid);

      if (currentUid) {
        const { data: meRow } = await supabase
          .from("profiles")
          .select("full_name")
          .eq("id", currentUid)
          .maybeSingle();
        if (meRow?.full_name) {
          setViewerName(String(meRow.full_name));
        }
      }

      let targetUid = (requestedUserIdOrHandle || "").trim();

      if (!targetUid) {
        if (!currentUid) {
          setProfile(null);
          return;
        }
        targetUid = currentUid;
      } else {
        const isUuid =
          /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
            targetUid
          );
        if (!isUuid) {
          const cleanHandle = targetUid.replace(/^@/, "").toLowerCase();
          const { data: byHandle } = await supabase
            .from("profiles")
            .select("id")
            .ilike("username", cleanHandle)
            .maybeSingle();
          if (byHandle?.id) {
            targetUid = String(byHandle.id);
          } else {
            const { data: pubByHandle } = await supabase
              .from("member_public_profiles")
              .select("user_id")
              .ilike("username", cleanHandle)
              .maybeSingle();
            if (pubByHandle?.user_id) {
              targetUid = String(pubByHandle.user_id);
            } else {
              setProfile(null);
              return;
            }
          }
        }
      }

      const [
        pubRes,
        privRes,
        badgeRes,
        claimsRes,
        memberFollowersRes,
        memberFollowingRes,
        userFollowersRes,
        userFollowingRes,
        photosRes,
        postsRes,
        reelsRes,
        likedPostIdsRes,
        seemiRes,
      ] = await Promise.all([
        supabase
          .from("member_public_profiles")
          .select("*")
          .eq("user_id", targetUid)
          .maybeSingle(),
        supabase.from("profiles").select("*").eq("id", targetUid).maybeSingle(),
        supabase
          .from("user_active_badges")
          .select("*")
          .eq("user_id", targetUid)
          .maybeSingle(),
        supabase
          .from("followers_award_claims")
          .select("id")
          .eq("user_id", targetUid),
        supabase
          .from("member_follows")
          .select("follower_id,status")
          .eq("followed_id", targetUid),
        supabase
          .from("member_follows")
          .select("followed_id,status")
          .eq("follower_id", targetUid),
        supabase
          .from("user_follows")
          .select("follower_id")
          .eq("following_id", targetUid),
        supabase
          .from("user_follows")
          .select("following_id")
          .eq("follower_id", targetUid),
        supabase
          .from("profile_photos")
          .select("*")
          .eq("user_id", targetUid)
          .order("created_at", { ascending: false })
          .limit(36),
        supabase
          .from("posts")
          .select("*")
          .eq("user_id", targetUid)
          .order("created_at", { ascending: false })
          .limit(50),
        supabase
          .from("reels")
          .select("id,user_id,caption,video_path,created_at")
          .eq("user_id", targetUid)
          .order("created_at", { ascending: false })
          .limit(50),
        supabase
          .from("post_likes")
          .select("post_id")
          .eq("user_id", targetUid)
          .order("created_at", { ascending: false })
          .limit(36),
        supabase
          .from("seemi_statuses")
          .select("id,expires_at")
          .eq("user_id", targetUid)
          .gt("expires_at", new Date().toISOString())
          .limit(1),
      ]);

      const pubRow = (pubRes.data ?? {}) as Record<string, unknown>;
      const privRow = (privRes.data ?? {}) as Record<string, unknown>;
      const badgeRow = (badgeRes.data ?? {}) as Record<string, unknown>;

      const activeSeeMiRows = Array.isArray(seemiRes.data) ? seemiRes.data : [];
      setHasActiveSeeMi(!seemiRes.error && activeSeeMiRows.length > 0);

      const rawPhotos = (photosRes.data ?? []) as Record<string, unknown>[];
      const currentPhotoRow =
        rawPhotos.find((p) => Boolean(p.is_current_avatar)) ??
        rawPhotos[0] ??
        null;
      const photoFallbackAvatar = currentPhotoRow
        ? String(
            currentPhotoRow.avatar_crop_url || currentPhotoRow.image_url || ""
          ).trim() || null
        : null;

      const fallbackName =
        (targetUid === currentUid
          ? user?.user_metadata?.full_name || user?.email?.split("@")[0]
          : null) || `User ${targetUid.slice(0, 6)}`;

      const displayName =
        String(
          privRow.full_name || pubRow.display_name || fallbackName
        ).trim() || fallbackName;

      const rawHandle = String(
        privRow.username ||
          pubRow.username ||
          displayName.toLowerCase().replace(/[^a-z0-9_]+/g, ".")
      )
        .replace(/^@/, "")
        .replace(/^\.+|\.+$/g, "");

      // Deduplicate follower and following IDs across member_follows & user_follows
      const followerIds = Array.from(
        new Set([
          ...(memberFollowersRes.data ?? [])
            .filter(
              (r) =>
                String(r.status || "accepted") !== "declined" &&
                String(r.status || "accepted") !== "blocked"
            )
            .map((r) => String(r.follower_id || "").trim()),
          ...(userFollowersRes.data ?? []).map((r) =>
            String(r.follower_id || "").trim()
          ),
        ])
      ).filter((id) => id && id !== targetUid);

      const followingIds = Array.from(
        new Set([
          ...(memberFollowingRes.data ?? [])
            .filter(
              (r) =>
                String(r.status || "accepted") !== "declined" &&
                String(r.status || "accepted") !== "blocked"
            )
            .map((r) => String(r.followed_id || "").trim()),
          ...(userFollowingRes.data ?? []).map((r) =>
            String(r.following_id || "").trim()
          ),
        ])
      ).filter((id) => id && id !== targetUid);

      setIsFollowing(Boolean(currentUid && followerIds.includes(currentUid)));

      const allRelatedIds = Array.from(
        new Set([...followerIds, ...followingIds])
      );

      if (allRelatedIds.length > 0) {
        const [relatedProfilesRes, relatedPubRes, relatedPhotosRes] =
          await Promise.all([
            supabase
              .from("profiles")
              .select("id,full_name,username,avatar_url")
              .in("id", allRelatedIds),
            supabase
              .from("member_public_profiles")
              .select("user_id,display_name,username,avatar_url")
              .in("user_id", allRelatedIds),
            supabase
              .from("profile_photos")
              .select("user_id,image_url,avatar_crop_url,is_current_avatar,created_at")
              .in("user_id", allRelatedIds)
              .order("created_at", { ascending: false }),
          ]);

        const relatedMap = new Map<string, FollowPerson>();
        const photoAvatarByUser = new Map<string, string>();

        for (const ph of relatedPhotosRes.data ?? []) {
          const uid = String(ph.user_id || "");
          if (!uid) continue;
          const url = String(ph.avatar_crop_url || ph.image_url || "").trim();
          if (!url) continue;
          if (ph.is_current_avatar || !photoAvatarByUser.has(uid)) {
            photoAvatarByUser.set(uid, url);
          }
        }

        for (const id of allRelatedIds) {
          const shortLabel = `User ${id.slice(0, 6)}`;
          relatedMap.set(id, {
            id,
            fullName: shortLabel,
            username: `user.${id.slice(0, 6)}`,
            avatarUrl: photoAvatarByUser.get(id) ?? null,
          });
        }

        for (const rp of relatedPubRes.data ?? []) {
          const rid = String(rp.user_id || "");
          if (!rid) continue;
          const rName = String(
            rp.display_name || relatedMap.get(rid)?.fullName || `User ${rid.slice(0, 6)}`
          ).trim();
          const rHandle = String(
            rp.username || rName.toLowerCase().replace(/[^a-z0-9_]+/g, ".")
          );
          relatedMap.set(rid, {
            id: rid,
            fullName: rName,
            username: rHandle,
            avatarUrl:
              (rp.avatar_url as string | null) ??
              photoAvatarByUser.get(rid) ??
              null,
          });
        }

        for (const rp of relatedProfilesRes.data ?? []) {
          const rid = String(rp.id || "");
          if (!rid) continue;
          const existing = relatedMap.get(rid);
          const rName = String(
            rp.full_name || existing?.fullName || `User ${rid.slice(0, 6)}`
          ).trim();
          const rHandle = String(
            rp.username ||
              existing?.username ||
              rName.toLowerCase().replace(/[^a-z0-9_]+/g, ".")
          );
          relatedMap.set(rid, {
            id: rid,
            fullName: rName,
            username: rHandle,
            avatarUrl:
              (rp.avatar_url as string | null) ??
              existing?.avatarUrl ??
              photoAvatarByUser.get(rid) ??
              null,
          });
        }

        setFollowersList(
          followerIds
            .map((id) => relatedMap.get(id))
            .filter((x): x is FollowPerson => Boolean(x))
        );
        setFollowingList(
          followingIds
            .map((id) => relatedMap.get(id))
            .filter((x): x is FollowPerson => Boolean(x))
        );
      } else {
        setFollowersList([]);
        setFollowingList([]);
      }

      const bioText = String(
        privRow.bio ?? pubRow.bio ?? "Welcome to PojaX T-N"
      );
      const workInfo = String(privRow.work_info ?? "");
      const educationInfo = String(privRow.education_info ?? "");
      const currentCity = String(
        privRow.current_city ?? privRow.location ?? pubRow.location ?? ""
      );
      const hometown = String(privRow.hometown ?? "");
      const websiteUrl = String(privRow.website_url ?? "");
      const relationshipStatus = String(privRow.relationship_status ?? "");
      const showOnline = Boolean(
        privRow.show_online_status ?? pubRow.show_online_status ?? true
      );
      const isOnlineNow = Boolean(privRow.is_online ?? pubRow.is_online ?? true);
      const onlineVis =
        (String(privRow.online_visibility ?? "everyone") as OnlineVisibility) ||
        "everyone";
      const isPrivateAcc = Boolean(
        privRow.is_private ?? pubRow.is_private ?? false
      );

      setProfile({
        id: targetUid,
        fullName: displayName,
        username: rawHandle,
        usernameUpdatedAt: (privRow.username_updated_at as string | null) ?? null,
        bio: bioText,
        workInfo,
        educationInfo,
        currentCity,
        hometown,
        websiteUrl,
        relationshipStatus,
        joinedAt: String(
          privRow.created_at || user?.created_at || new Date().toISOString()
        ),
        avatarUrl:
          (privRow.avatar_url as string | null) ??
          (pubRow.avatar_url as string | null) ??
          photoFallbackAvatar,
        pojaredActive: Boolean(badgeRow.pojared_active ?? false),
        followersAwardActive: Boolean(badgeRow.followers_award_active ?? false),
        followersAwardMilestone:
          (badgeRow.followers_award_milestone as string | null) ?? null,
        hasAnyUnlockedAward:
          (claimsRes.data ?? []).length > 0 ||
          Boolean(badgeRow.followers_award_milestone),
        showOnlineStatus: showOnline,
        isOnline: isOnlineNow,
        onlineVisibility: onlineVis,
        isPrivateAccount: isPrivateAcc,
        followersCount: followerIds.length,
        followingCount: followingIds.length,
      });

      setDraftUsername(rawHandle);
      setDraftBio(bioText);
      setDraftWork(workInfo);
      setDraftEducation(educationInfo);
      setDraftCity(currentCity);
      setDraftHometown(hometown);
      setDraftWebsite(websiteUrl);
      setDraftRelationship(relationshipStatus);
      setDraftPrivateAccount(isPrivateAcc);
      setDraftShowOnline(showOnline);
      setDraftOnlineVis(onlineVis);

      const photoIds = rawPhotos.map((p) => String(p.id));
      const likesByPhoto = new Map<string, Set<string>>();
      const commentsCountByPhoto = new Map<string, number>();

      if (photoIds.length > 0) {
        const [likesRes, cCountsRes] = await Promise.all([
          supabase
            .from("profile_photo_likes")
            .select("photo_id,user_id")
            .in("photo_id", photoIds),
          supabase
            .from("profile_photo_comments")
            .select("photo_id")
            .in("photo_id", photoIds),
        ]);

        for (const lk of likesRes.data ?? []) {
          const pid = String(lk.photo_id);
          const luid = String(lk.user_id);
          const set = likesByPhoto.get(pid) ?? new Set<string>();
          set.add(luid);
          likesByPhoto.set(pid, set);
        }

        for (const cm of cCountsRes.data ?? []) {
          const pid = String(cm.photo_id);
          commentsCountByPhoto.set(pid, (commentsCountByPhoto.get(pid) ?? 0) + 1);
        }
      }

      setPhotos(
        rawPhotos.map((p) => {
          const pid = String(p.id);
          const likers = likesByPhoto.get(pid) ?? new Set<string>();
          return {
            id: pid,
            userId: String(p.user_id),
            imageUrl: String(p.image_url),
            avatarCropUrl: (p.avatar_crop_url as string | null) ?? null,
            storagePath: (p.storage_path as string | null) ?? null,
            caption: String(p.caption || ""),
            privacyMode:
              (String(p.privacy_mode || "everyone") as OnlineVisibility) ||
              "everyone",
            isCurrentAvatar: Boolean(p.is_current_avatar),
            createdAt: String(p.created_at || new Date().toISOString()),
            likesCount: likers.size,
            likedByMe: Boolean(currentUid && likers.has(currentUid)),
            commentsCount: commentsCountByPhoto.get(pid) ?? 0,
          };
        })
      );

      const mapPostRow = (row: Record<string, unknown>): TimelineItem => {
        const mediaUrl = (row.media_url as string | null) ?? null;
        const rawType = String(row.media_type || "").toLowerCase();
        const inferredType: TimelineItem["mediaType"] =
          rawType === "reel"
            ? "reel"
            : rawType === "video"
            ? "video"
            : mediaUrl
            ? "photo"
            : "text";

        return {
          id: String(row.id),
          authorId: String(row.user_id || targetUid),
          titleOrCaption: String(row.caption || row.content || ""),
          createdAt: String(row.created_at || new Date().toISOString()),
          mediaUrl,
          mediaType: inferredType,
          postContext: String(row.post_context || "standard"),
          privacyMode:
            (String(row.privacy_mode || "everyone") as OnlineVisibility) ||
            "everyone",
          viewsCount: Number(row.views_count ?? 0),
        };
      };

      const rawPosts = (postsRes.data ?? []) as Record<string, unknown>[];
      setPosts(rawPosts.map(mapPostRow));

      const rawReels = (reelsRes.data ?? []) as Record<string, unknown>[];
      const mappedReels: TimelineItem[] = [];
      for (const r of rawReels) {
        const resolvedUrl = await resolveReelVideoUrl(
          r.video_path as string | null | undefined
        );
        if (!resolvedUrl) continue;
        mappedReels.push({
          id: String(r.id),
          authorId: String(r.user_id || targetUid),
          titleOrCaption: stripReelMeta(r.caption as string | null | undefined),
          createdAt: String(r.created_at || new Date().toISOString()),
          mediaUrl: resolvedUrl,
          mediaType: "reel",
          postContext: "reel",
          privacyMode: "everyone",
          viewsCount: 0,
        });
      }
      setProfileReels(mappedReels);

      const likedIds = (likedPostIdsRes.data ?? []).map((r) =>
        String(r.post_id)
      );
      if (likedIds.length > 0) {
        const { data: likedPostRows } = await supabase
          .from("posts")
          .select("*")
          .in("id", likedIds);
        setLikedPosts(
          ((likedPostRows ?? []) as Record<string, unknown>[]).map(mapPostRow)
        );
      } else {
        setLikedPosts([]);
      }
    } finally {
      setLoading(false);
    }
  }, [requestedUserIdOrHandle, supabase, resolveReelVideoUrl]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  async function handleToggleFollow() {
    if (!viewerId || !profile || viewerId === profile.id || followBusy) {
      if (!viewerId) setNotice("Sign in to follow this account.");
      return;
    }

    setFollowBusy(true);
    try {
      if (isFollowing) {
        await Promise.all([
          supabase
            .from("member_follows")
            .delete()
            .eq("follower_id", viewerId)
            .eq("followed_id", profile.id),
          supabase
            .from("user_follows")
            .delete()
            .eq("follower_id", viewerId)
            .eq("following_id", profile.id),
        ]);
      } else {
        await Promise.all([
          supabase.from("member_follows").upsert(
            {
              follower_id: viewerId,
              followed_id: profile.id,
              status: "accepted",
            },
            { onConflict: "follower_id,followed_id" }
          ),
          supabase.from("user_follows").upsert(
            {
              follower_id: viewerId,
              following_id: profile.id,
            },
            { onConflict: "follower_id,following_id", ignoreDuplicates: true }
          ),
        ]);
      }
      await loadProfile();
    } finally {
      setFollowBusy(false);
    }
  }

  async function handleSaveUsername(e: React.FormEvent) {
    e.preventDefault();
    if (!isOwnerMode || !profile || savingUsername) return;

    const check = validateUsernameClient(draftUsername);
    if (!check.valid) {
      setNotice(check.error || "Invalid username.");
      return;
    }

    setSavingUsername(true);
    setNotice("");
    try {
      const { error } = await supabase.rpc("update_pojox_username", {
        p_new_username: check.clean,
      });

      if (error) {
        setNotice(error.message);
        return;
      }

      setShowUsernameModal(false);
      setNotice(`Username updated to @${check.clean}.`);
      await loadProfile();
    } finally {
      setSavingUsername(false);
    }
  }

  async function handleSaveAboutAndPrivacy(e: React.FormEvent) {
    e.preventDefault();
    if (!isOwnerMode || !profile || savingAbout) return;

    setSavingAbout(true);
    setNotice("");
    try {
      const { error } = await supabase
        .from("profiles")
        .update({
          bio: draftBio.trim(),
          work_info: draftWork.trim(),
          education_info: draftEducation.trim(),
          current_city: draftCity.trim(),
          location: draftCity.trim(),
          hometown: draftHometown.trim(),
          website_url: draftWebsite.trim(),
          relationship_status: draftRelationship.trim(),
          is_private: draftPrivateAccount,
          show_online_status: draftShowOnline,
          online_visibility: draftOnlineVis,
        })
        .eq("id", profile.id);

      if (error) {
        setNotice(error.message);
        return;
      }

      setEditingAbout(false);
      setNotice("Profile About details and privacy settings saved.");
      await loadProfile();
    } finally {
      setSavingAbout(false);
    }
  }

  async function handleConfirmEditedPhoto(payload: {
    fullBlob: Blob;
    avatarBlob: Blob | null;
    fileName: string;
    caption: string;
    privacy: "everyone" | "followers" | "only_me";
  }) {
    if (!isOwnerMode || !profile || !editorMode || submittingPhoto) return;

    setSubmittingPhoto(true);
    setNotice("");

    try {
      const folderPrefix = editorMode === "avatar" ? "avatar-full" : "post";
      const fullPath = `${profile.id}/${folderPrefix}-${crypto.randomUUID()}.jpg`;

      const { error: uploadErr } = await supabase.storage
        .from("avatars")
        .upload(fullPath, payload.fullBlob, {
          contentType: "image/jpeg",
          upsert: false,
        });

      if (uploadErr) {
        setNotice(
          uploadErr.message.includes("Bucket not found")
            ? "Storage bucket 'avatars' was not found. Please run the avatars bucket SQL in Supabase."
            : uploadErr.message
        );
        return;
      }

      const { data: fullPub } = supabase.storage
        .from("avatars")
        .getPublicUrl(fullPath);
      const fullPhotoUrl = fullPub?.publicUrl;

      if (!fullPhotoUrl) {
        setNotice("Could not resolve uploaded photo URL.");
        return;
      }

      if (editorMode === "avatar") {
        let circularAvatarUrl = fullPhotoUrl;

        if (payload.avatarBlob) {
          const cropPath = `${profile.id}/avatar-circle-${crypto.randomUUID()}.jpg`;
          const { error: cropUploadErr } = await supabase.storage
            .from("avatars")
            .upload(cropPath, payload.avatarBlob, {
              contentType: "image/jpeg",
              upsert: false,
            });
          if (!cropUploadErr) {
            const { data: cropPub } = supabase.storage
              .from("avatars")
              .getPublicUrl(cropPath);
            if (cropPub?.publicUrl) {
              circularAvatarUrl = cropPub.publicUrl;
            }
          }
        }

        await supabase
          .from("profile_photos")
          .update({ is_current_avatar: false })
          .eq("user_id", profile.id);

        await supabase.from("profile_photos").insert({
          user_id: profile.id,
          image_url: fullPhotoUrl,
          avatar_crop_url: circularAvatarUrl,
          storage_path: fullPath,
          caption: payload.caption,
          privacy_mode: payload.privacy,
          is_current_avatar: true,
        });

        await supabase
          .from("profiles")
          .update({ avatar_url: circularAvatarUrl })
          .eq("id", profile.id);

        await supabase
          .from("member_public_profiles")
          .update({ avatar_url: circularAvatarUrl })
          .eq("user_id", profile.id);

        await supabase.from("posts").insert({
          user_id: profile.id,
          caption: payload.caption,
          content: payload.caption,
          media_url: fullPhotoUrl,
          media_type: "photo",
          post_context: "profile_picture",
          privacy_mode: payload.privacy,
        });

        clearPojaXAvatarCache(profile.id);
        setNotice(
          "Profile picture updated everywhere on PojaX T-N and posted in full to your feed."
        );
      } else {
        await supabase.from("posts").insert({
          user_id: profile.id,
          caption: payload.caption,
          content: payload.caption,
          media_url: fullPhotoUrl,
          media_type: "photo",
          post_context: "standard",
          privacy_mode: payload.privacy,
        });

        setNotice("Photo posted in full to your timeline and Home feed.");
      }

      setEditorMode(null);
      await loadProfile();
    } finally {
      setSubmittingPhoto(false);
    }
  }

  async function handleDeleteProfilePhoto(photoToDelete: ProfilePhotoItem | null) {
    if (!isOwnerMode || !profile || !photoToDelete || deletingPhotoId) {
      setNotice("No profile photo to delete.");
      return;
    }

    setDeletingPhotoId(photoToDelete.id);
    setNotice("");

    try {
      if (photoToDelete.storagePath) {
        await supabase.storage
          .from("avatars")
          .remove([photoToDelete.storagePath]);
      }

      const { error: delErr } = await supabase
        .from("profile_photos")
        .delete()
        .eq("id", photoToDelete.id)
        .eq("user_id", profile.id);

      if (delErr) {
        setNotice(delErr.message);
        return;
      }

      await supabase
        .from("posts")
        .delete()
        .eq("user_id", profile.id)
        .eq("post_context", "profile_picture")
        .eq("media_url", photoToDelete.imageUrl);

      if (photoToDelete.isCurrentAvatar) {
        const remaining = photos.filter((p) => p.id !== photoToDelete.id);
        const fallbackPhoto = remaining[0] ?? null;

        if (fallbackPhoto) {
          await supabase
            .from("profile_photos")
            .update({ is_current_avatar: true })
            .eq("id", fallbackPhoto.id);
        }

        const nextAvatarUrl = fallbackPhoto
          ? fallbackPhoto.avatarCropUrl || fallbackPhoto.imageUrl
          : null;

        await supabase
          .from("profiles")
          .update({ avatar_url: nextAvatarUrl })
          .eq("id", profile.id);

        await supabase
          .from("member_public_profiles")
          .update({ avatar_url: nextAvatarUrl })
          .eq("user_id", profile.id);
      }

      clearPojaXAvatarCache(profile.id);
      if (activePhotoId === photoToDelete.id) {
        setActivePhotoId(null);
      }
      setNotice("Profile photo deleted.");
      await loadProfile();
    } finally {
      setDeletingPhotoId(null);
    }
  }

  async function handleToggleAwardDisplay() {
    if (!isOwnerMode || !profile || togglingAward) return;
    setTogglingAward(true);
    try {
      const nextDisplayed = !profile.followersAwardActive;
      await supabase
        .from("followers_award_claims")
        .update({
          is_displayed: nextDisplayed,
          updated_at: new Date().toISOString(),
        })
        .eq("user_id", profile.id);
      await loadProfile();
    } finally {
      setTogglingAward(false);
    }
  }

  function openPhotoModal(photo: ProfilePhotoItem) {
    if (!canOpenFullPhoto(photo)) {
      setNotice("This profile photo is locked by privacy settings (Only me).");
      return;
    }
    setActivePhotoId(photo.id);
    setNewCommentText("");
    void loadCommentsForPhoto(photo.id);
  }

  async function handleTogglePhotoLike(photo: ProfilePhotoItem) {
    if (!viewerId) {
      setNotice("Sign in to like this profile picture.");
      return;
    }

    if (photo.likedByMe) {
      await supabase
        .from("profile_photo_likes")
        .delete()
        .eq("photo_id", photo.id)
        .eq("user_id", viewerId);
    } else {
      await supabase.from("profile_photo_likes").insert({
        photo_id: photo.id,
        user_id: viewerId,
      });
    }

    setPhotos((prev) =>
      prev.map((item) => {
        if (item.id !== photo.id) return item;
        const nextLiked = !item.likedByMe;
        return {
          ...item,
          likedByMe: nextLiked,
          likesCount: Math.max(0, item.likesCount + (nextLiked ? 1 : -1)),
        };
      })
    );
  }

  async function handlePostPhotoComment(e: React.FormEvent) {
    e.preventDefault();
    if (!activePhotoId || !viewerId || !newCommentText.trim() || postingComment) {
      return;
    }

    setPostingComment(true);
    try {
      const text = newCommentText.trim();
      const { error } = await supabase.from("profile_photo_comments").insert({
        photo_id: activePhotoId,
        user_id: viewerId,
        comment_text: text,
      });

      if (error) {
        setNotice(error.message);
        return;
      }

      setNewCommentText("");
      setPhotos((prev) =>
        prev.map((p) =>
          p.id === activePhotoId
            ? { ...p, commentsCount: p.commentsCount + 1 }
            : p
        )
      );
      await loadCommentsForPhoto(activePhotoId);
    } finally {
      setPostingComment(false);
    }
  }

  async function handleShareProfileOrPhoto(urlToShare: string, title: string) {
    try {
      if (navigator.share) {
        await navigator.share({ title, url: urlToShare });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(urlToShare);
        setNotice("Link copied to clipboard.");
      }
    } catch {
      // Cancelled
    }
  }

  const currentAvatarPhoto =
    photos.find((p) => p.isCurrentAvatar) ?? photos[0] ?? null;

  const visiblePhotos = useMemo(
    () =>
      photos.filter((p) => {
        if (isOwnerMode) return true;
        if (p.privacyMode === "only_me") return false;
        if (p.privacyMode === "followers") {
          return Boolean(viewerId && isFollowing);
        }
        return canViewAccountContent;
      }),
    [photos, isOwnerMode, viewerId, isFollowing, canViewAccountContent]
  );

  const visiblePosts = useMemo(
    () =>
      posts.filter((item) => {
        if (isOwnerMode) return true;
        if (item.privacyMode === "only_me") return false;
        if (item.privacyMode === "followers") {
          return Boolean(viewerId && isFollowing);
        }
        return canViewAccountContent;
      }),
    [posts, isOwnerMode, viewerId, isFollowing, canViewAccountContent]
  );

  const allPhotoItems = useMemo(() => {
    const uploadedProfilePics = visiblePhotos.map((p) => ({
      id: `avatar-${p.id}`,
      imageUrl: p.imageUrl,
      title: p.caption || "Profile picture",
      createdAt: p.createdAt,
      rawPhoto: p,
    }));

    const postPhotos = visiblePosts
      .filter(
        (p) =>
          p.mediaType === "photo" &&
          p.mediaUrl &&
          p.postContext !== "profile_picture"
      )
      .map((p) => ({
        id: `post-${p.id}`,
        imageUrl: p.mediaUrl as string,
        title: p.titleOrCaption || "Photo",
        createdAt: p.createdAt,
        rawPhoto: null as ProfilePhotoItem | null,
      }));

    return [...uploadedProfilePics, ...postPhotos];
  }, [visiblePhotos, visiblePosts]);

  const reelItems = useMemo(() => {
    const postVideos = visiblePosts.filter(
      (p) => (p.mediaType === "video" || p.mediaType === "reel") && p.mediaUrl
    );
    if (!canViewAccountContent) return postVideos;

    const seenIds = new Set(postVideos.map((item) => item.id));
    const merged = [...postVideos];
    for (const r of profileReels) {
      if (!seenIds.has(r.id)) {
        seenIds.add(r.id);
        merged.push(r);
      }
    }
    return merged.sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }, [visiblePosts, profileReels, canViewAccountContent]);

  const activePhoto = useMemo(
    () => photos.find((p) => p.id === activePhotoId) ?? null,
    [photos, activePhotoId]
  );

  if (loading) {
    return (
      <div className="min-h-screen w-full bg-[#0b1324] text-white">
        <main className="mx-auto w-full max-w-4xl px-4 py-6 sm:px-6">
          <div className="rounded-2xl border border-slate-800 bg-[#0f172a] p-6 text-sm text-slate-300">
            Loading PojaX T-N profile...
          </div>
        </main>
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="flex min-h-screen w-full items-center justify-center bg-[#0b1324] px-4 text-white">
        <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#0f172a] p-6 text-center">
          <h1 className="text-lg font-medium text-white">PojaX T-N</h1>
          <p className="mt-2 text-xs text-slate-300">
            Sign in or check the profile link to view this account on PojaX T-N.
          </p>
          <button
            type="button"
            onClick={() => router.push("/login")}
            className="mt-4 w-full rounded-xl bg-sky-400 py-2.5 text-xs font-medium text-slate-950 hover:bg-sky-300"
          >
            Sign In
          </button>
        </div>
      </div>
    );
  }

  const canShowOnlineDot =
    profile.showOnlineStatus &&
    profile.isOnline &&
    (isOwnerMode ||
      profile.onlineVisibility === "everyone" ||
      (profile.onlineVisibility === "followers" && isFollowing));

  return (
    <div className="min-h-screen w-full bg-[#0b1324] pb-16 text-white">
      <header className="sticky top-0 z-20 w-full border-b border-slate-800 bg-[#0b1324]/95 backdrop-blur">
        <div className="mx-auto flex w-full max-w-4xl items-center justify-between px-4 py-3 sm:px-6">
          <button
            type="button"
            onClick={() => router.back()}
            aria-label="Back"
            className="flex h-9 w-9 items-center justify-center rounded-full text-xl text-white hover:bg-slate-800"
          >
            &lt;
          </button>

          <h1 className="text-xl font-medium tracking-tight text-white">
            PojaX T-N
          </h1>

          <div className="relative">
            <button
              type="button"
              onClick={() => setShowCornerMenu((prev) => !prev)}
              aria-label="Profile menu settings"
              className="flex h-9 w-9 items-center justify-center rounded-full text-xl text-white hover:bg-slate-800"
            >
              ⋮
            </button>

            {showCornerMenu && (
              <div className="absolute right-0 mt-1 w-64 rounded-2xl border border-slate-700 bg-[#0f172a] py-1.5 text-xs text-slate-100 shadow-2xl">
                {isActualOwner && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setShowCornerMenu(false);
                        setShowUsernameModal(true);
                      }}
                      className="block w-full px-4 py-2.5 text-left hover:bg-slate-800"
                    >
                      Change username (@{profile.username})
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowCornerMenu(false);
                        setActiveTab("about");
                        setEditingAbout(true);
                      }}
                      className="block w-full px-4 py-2.5 text-left hover:bg-slate-800"
                    >
                      Edit About &amp; privacy settings
                    </button>
                    {currentAvatarPhoto && (
                      <button
                        type="button"
                        disabled={Boolean(deletingPhotoId)}
                        onClick={() => {
                          setShowCornerMenu(false);
                          void handleDeleteProfilePhoto(currentAvatarPhoto);
                        }}
                        className="block w-full px-4 py-2.5 text-left text-rose-300 hover:bg-slate-800 disabled:opacity-50"
                      >
                        Delete current profile photo
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setShowCornerMenu(false);
                        setPreviewAsPublic((prev) => !prev);
                      }}
                      className="block w-full px-4 py-2.5 text-left hover:bg-slate-800"
                    >
                      {previewAsPublic
                        ? "Exit View As visitor"
                        : "View profile as visitor"}
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setShowCornerMenu(false);
                    const url = `${window.location.origin}/profile/${profile.id}`;
                    void handleShareProfileOrPhoto(
                      url,
                      `${profile.fullName} on PojaX T-N`
                    );
                  }}
                  className="block w-full px-4 py-2.5 text-left hover:bg-slate-800"
                >
                  Share profile link
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {previewAsPublic && (
        <div className="w-full bg-sky-400 text-xs text-slate-950">
          <div className="mx-auto flex w-full max-w-4xl items-center justify-between px-4 py-2 sm:px-6">
            <span>Viewing your profile as visitors see it</span>
            <button
              type="button"
              onClick={() => setPreviewAsPublic(false)}
              className="underline"
            >
              Back to owner view
            </button>
          </div>
        </div>
      )}

      <main className="mx-auto w-full max-w-4xl">
        <section className="px-4 pt-5 sm:px-6">
          <div className="flex items-start gap-4 sm:gap-5">
            <div className="relative shrink-0">
              <button
                type="button"
                onClick={() => setShowAvatarMenu(true)}
                aria-label="Profile picture options"
                className={`block overflow-hidden rounded-full ${
                  hasActiveSeeMi
                    ? "ring-2 ring-sky-400 ring-offset-2 ring-offset-[#0b1324]"
                    : "border border-slate-700"
                }`}
              >
                {profile.avatarUrl ? (
                  <img
                    src={profile.avatarUrl}
                    alt={profile.fullName}
                    className="h-20 w-20 object-cover sm:h-24 sm:w-24"
                  />
                ) : (
                  <span className="flex h-20 w-20 items-center justify-center bg-slate-800 text-2xl font-medium text-white sm:h-24 sm:w-24 sm:text-3xl">
                    {profile.fullName.charAt(0).toUpperCase()}
                  </span>
                )}
              </button>

              {canShowOnlineDot && (
                <span
                  title="Online"
                  className="absolute bottom-0.5 right-0.5 h-3.5 w-3.5 rounded-full border-2 border-[#0b1324] bg-emerald-400"
                />
              )}
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <h2 className="truncate text-lg font-medium text-white sm:text-xl">
                  {profile.fullName}
                </h2>

                {profile.pojaredActive && (
                  <span
                    title="PojaRed Verified"
                    className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-red-600 text-[10px] text-white"
                  >
                    ✓
                  </span>
                )}

                {profile.followersAwardActive &&
                  profile.followersAwardMilestone && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-sky-400/40 bg-sky-500/15 px-2 py-0.5 text-[11px] text-sky-200">
                      <span>★</span>
                      <span>{profile.followersAwardMilestone}</span>
                    </span>
                  )}
              </div>

              <p className="text-sm text-sky-300">@{profile.username}</p>

              <p className="mt-1.5 text-xs leading-relaxed text-slate-300 sm:text-sm">
                {renderTextWithMentions(profile.bio)}
              </p>

              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                {profile.pojaredActive && (
                  <span className="inline-flex items-center gap-1 text-xs text-red-400">
                    <span>✪</span>
                    <span>PojaRed Badge • Verified</span>
                  </span>
                )}
                {profile.isPrivateAccount && (
                  <span className="rounded-md border border-slate-700 bg-slate-900 px-2 py-0.5 text-[11px] text-slate-300">
                    Private Account
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="mt-4 flex items-center gap-3 text-sm text-slate-300">
            <button
              type="button"
              onClick={() => {
                if (!canViewAccountContent) {
                  setNotice(
                    "Follow this private account to see their followers."
                  );
                  return;
                }
                setFollowModalMode("followers");
              }}
              className="hover:text-white hover:underline"
            >
              <span className="font-medium text-white">
                {formatCompactCount(profile.followersCount)}
              </span>{" "}
              Followers
            </button>
            <span className="text-slate-600">•</span>
            <button
              type="button"
              onClick={() => {
                if (!canViewAccountContent) {
                  setNotice(
                    "Follow this private account to see who they follow."
                  );
                  return;
                }
                setFollowModalMode("following");
              }}
              className="hover:text-white hover:underline"
            >
              <span className="font-medium text-white">
                {formatCompactCount(profile.followingCount)}
              </span>{" "}
              Following
            </button>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 sm:max-w-md">
            {isOwnerMode ? (
              <>
                <button
                  type="button"
                  onClick={() => setEditorMode("post")}
                  className="rounded-xl bg-sky-400 py-2.5 text-sm font-medium text-slate-950 hover:bg-sky-300"
                >
                  Create Post
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab("about");
                    setEditingAbout(true);
                  }}
                  className="rounded-xl border border-slate-700 bg-[#0f172a] py-2.5 text-sm text-white hover:bg-slate-800"
                >
                  Edit Profile
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  disabled={followBusy || isActualOwner}
                  onClick={() => void handleToggleFollow()}
                  className={`rounded-xl py-2.5 text-sm font-medium transition ${
                    isFollowing
                      ? "border border-slate-700 bg-slate-800 text-white"
                      : "bg-sky-400 text-slate-950 hover:bg-sky-300 disabled:opacity-50"
                  }`}
                >
                  {isActualOwner
                    ? "Your Profile"
                    : isFollowing
                    ? "Following"
                    : "Follow"}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    router.push(
                      `/messages?user=${encodeURIComponent(profile.id)}`
                    )
                  }
                  className="rounded-xl border border-slate-700 bg-[#0f172a] py-2.5 text-sm text-white hover:bg-slate-800"
                >
                  Message
                </button>
              </>
            )}
          </div>

          {notice && (
            <p className="mt-3 rounded-xl border border-sky-500/30 bg-sky-950/40 px-3 py-2 text-xs text-sky-200">
              {notice}
            </p>
          )}
        </section>

        {!canViewAccountContent ? (
          <div className="m-4 rounded-2xl border border-slate-800 bg-[#0f172a] p-8 text-center sm:mx-6">
            <p className="text-sm font-medium text-white">
              This account is private
            </p>
            <p className="mt-1.5 text-xs text-slate-400">
              Follow {profile.fullName} to view their posts, full photos, reels,
              and About details.
            </p>
          </div>
        ) : (
          <>
            <nav
              aria-label="Profile sections"
              className="mt-5 grid grid-cols-5 border-b border-slate-800 text-xs sm:text-sm"
            >
              {(
                [
                  { id: "posts", label: "Posts" },
                  { id: "photos", label: "Photos" },
                  { id: "reels", label: "Reels" },
                  { id: "likes", label: "Likes" },
                  { id: "about", label: "About" },
                ] as { id: ProfileTab; label: string }[]
              ).map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`border-b-2 py-3 text-center transition ${
                      active
                        ? "border-sky-400 text-white"
                        : "border-transparent text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </nav>

            {activeTab === "posts" && (
              <div className="space-y-4 p-4 sm:px-6">
                {visiblePosts.length === 0 ? (
                  <div className="rounded-2xl border border-slate-800 bg-[#0f172a] p-6 text-center text-xs text-slate-400 sm:text-sm">
                    No posts shared yet.
                  </div>
                ) : (
                  visiblePosts.map((item) => {
                    const age = formatShortAge(item.createdAt);
                    const isProfilePicPost =
                      item.postContext === "profile_picture";
                    return (
                      <article
                        key={item.id}
                        className="overflow-hidden rounded-2xl border border-slate-800 bg-[#0f172a] p-4"
                      >
                        <div className="mb-3 flex items-center gap-3">
                          <PojaXAvatarLink
                            userId={profile.id}
                            name={profile.fullName}
                            username={profile.username}
                            avatarUrl={profile.avatarUrl}
                            sizeClass="h-10 w-10"
                            showName
                            subLabel={
                              isProfilePicPost
                                ? `profile picture • ${age}`
                                : `@${profile.username} • ${age}`
                            }
                          />
                        </div>

                        {item.titleOrCaption && (
                          <p className="mb-3 text-xs leading-relaxed text-slate-200 sm:text-sm">
                            {renderTextWithMentions(item.titleOrCaption)}
                          </p>
                        )}

                        {item.mediaUrl &&
                          (item.mediaType === "video" ||
                          item.mediaType === "reel" ? (
                            <div>
                              <video
                                src={item.mediaUrl}
                                controls
                                playsInline
                                preload="metadata"
                                className="max-h-[75vh] w-full rounded-xl bg-black object-contain"
                              />
                              <p className="mt-2 text-xs text-slate-400">
                                ▶ {formatCompactCount(item.viewsCount)} views
                              </p>
                            </div>
                          ) : (
                            <div className="overflow-hidden rounded-xl bg-black">
                              <img
                                src={item.mediaUrl}
                                alt={item.titleOrCaption || "Post photo"}
                                className="h-auto max-h-[82vh] w-full object-contain"
                              />
                            </div>
                          ))}
                      </article>
                    );
                  })
                )}
              </div>
            )}

            {activeTab === "photos" && (
              <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-3 sm:px-6">
                {allPhotoItems.length === 0 ? (
                  <div className="col-span-full rounded-2xl border border-slate-800 bg-[#0f172a] p-6 text-center text-xs text-slate-400 sm:text-sm">
                    No photos uploaded yet.
                  </div>
                ) : (
                  allPhotoItems.map((ph) => (
                    <button
                      key={ph.id}
                      type="button"
                      onClick={() => {
                        if (ph.rawPhoto) openPhotoModal(ph.rawPhoto);
                      }}
                      className="flex flex-col text-left"
                    >
                      <div className="aspect-square w-full overflow-hidden rounded-xl border border-slate-800 bg-slate-900">
                        <img
                          src={ph.imageUrl}
                          alt={ph.title}
                          className="h-full w-full object-cover"
                        />
                      </div>
                      <p className="mt-1.5 truncate text-xs text-slate-300">
                        {ph.title} • {formatShortAge(ph.createdAt)}
                      </p>
                    </button>
                  ))
                )}
              </div>
            )}

            {activeTab === "reels" && (
              <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-3 sm:px-6">
                {reelItems.length === 0 ? (
                  <div className="col-span-full rounded-2xl border border-slate-800 bg-[#0f172a] p-6 text-center text-xs text-slate-400 sm:text-sm">
                    No videos or reels posted yet.
                  </div>
                ) : (
                  reelItems.map((reel) => (
                    <button
                      key={reel.id}
                      type="button"
                      onClick={() => setActiveReel(reel)}
                      className="flex flex-col text-left"
                    >
                      <div className="aspect-[3/4] w-full overflow-hidden rounded-xl border border-slate-800 bg-black">
                        <video
                          src={reel.mediaUrl as string}
                          muted
                          playsInline
                          preload="metadata"
                          className="h-full w-full object-cover"
                        />
                      </div>

                      <div className="mt-1.5 flex items-center justify-between text-xs text-slate-400">
                        <span>
                          ▶ {formatCompactCount(reel.viewsCount)} views
                        </span>
                        <span>{formatShortAge(reel.createdAt)}</span>
                      </div>
                      <p className="truncate text-xs text-slate-200">
                        {reel.titleOrCaption}
                      </p>
                    </button>
                  ))
                )}
              </div>
            )}

            {activeTab === "likes" && (
              <div className="space-y-3 p-4 sm:px-6">
                <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-[#0f172a] px-4 py-2.5 text-xs text-slate-300">
                  <span>Liked posts and videos</span>
                  <span>{likedPosts.length} items</span>
                </div>

                {likedPosts.length === 0 ? (
                  <div className="rounded-2xl border border-slate-800 bg-[#0f172a] p-6 text-center text-xs text-slate-400 sm:text-sm">
                    No liked posts or reels yet.
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {likedPosts.map((item) => (
                      <div key={item.id} className="flex flex-col">
                        <div className="aspect-square w-full overflow-hidden rounded-xl border border-slate-800 bg-slate-900">
                          {item.mediaUrl ? (
                            <img
                              src={item.mediaUrl}
                              alt={item.titleOrCaption}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full items-center justify-center p-2 text-center text-xs text-slate-200">
                              <span className="line-clamp-4">
                                {item.titleOrCaption}
                              </span>
                            </div>
                          )}
                        </div>
                        <p className="mt-1.5 truncate text-xs text-slate-300">
                          ♥ {item.titleOrCaption}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeTab === "about" && (
              <div className="space-y-4 p-4 sm:px-6">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-medium text-white">
                    About {profile.fullName}
                  </h3>
                  {isOwnerMode && (
                    <button
                      type="button"
                      onClick={() => setEditingAbout((prev) => !prev)}
                      className="rounded-xl border border-slate-700 bg-[#0f172a] px-3.5 py-1.5 text-xs text-sky-300 hover:bg-slate-800"
                    >
                      {editingAbout ? "Cancel" : "Edit Details"}
                    </button>
                  )}
                </div>

                {!editingAbout ? (
                  <div className="grid grid-cols-1 gap-4 rounded-2xl border border-slate-800 bg-[#0f172a] p-5 text-xs text-slate-300 sm:grid-cols-2 sm:text-sm">
                    <div className="sm:col-span-2">
                      <p className="text-xs text-slate-400">Bio</p>
                      <p className="mt-1 text-white">
                        {renderTextWithMentions(
                          profile.bio || "No bio added yet."
                        )}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-400">Work</p>
                      <p className="mt-1 text-white">
                        {profile.workInfo || "Not specified"}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-400">Education</p>
                      <p className="mt-1 text-white">
                        {profile.educationInfo || "Not specified"}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-400">Current City</p>
                      <p className="mt-1 text-white">
                        {profile.currentCity || "Not specified"}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-400">Hometown</p>
                      <p className="mt-1 text-white">
                        {profile.hometown || "Not specified"}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-400">Website</p>
                      <p className="mt-1 text-white">
                        {profile.websiteUrl || "Not specified"}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-400">Relationship</p>
                      <p className="mt-1 text-white">
                        {profile.relationshipStatus || "Not specified"}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-400">Joined PojaX T-N</p>
                      <p className="mt-1 text-white">
                        {new Date(profile.joinedAt).toLocaleDateString()}
                      </p>
                    </div>
                  </div>
                ) : (
                  <form
                    onSubmit={handleSaveAboutAndPrivacy}
                    className="space-y-3 rounded-2xl border border-slate-800 bg-[#0f172a] p-5 text-xs sm:text-sm"
                  >
                    <div>
                      <label className="block text-slate-300">Bio</label>
                      <textarea
                        rows={2}
                        value={draftBio}
                        onChange={(e) => setDraftBio(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 p-2.5 text-white"
                      />
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label className="block text-slate-300">Work</label>
                        <input
                          type="text"
                          value={draftWork}
                          onChange={(e) => setDraftWork(e.target.value)}
                          placeholder="Where do you work?"
                          className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white"
                        />
                      </div>

                      <div>
                        <label className="block text-slate-300">
                          Education
                        </label>
                        <input
                          type="text"
                          value={draftEducation}
                          onChange={(e) => setDraftEducation(e.target.value)}
                          placeholder="School, college, or university"
                          className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label className="block text-slate-300">
                          Current City
                        </label>
                        <input
                          type="text"
                          value={draftCity}
                          onChange={(e) => setDraftCity(e.target.value)}
                          placeholder="e.g. Lilongwe, Malawi"
                          className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-300">Hometown</label>
                        <input
                          type="text"
                          value={draftHometown}
                          onChange={(e) => setDraftHometown(e.target.value)}
                          placeholder="Hometown"
                          className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label className="block text-slate-300">Website</label>
                        <input
                          type="text"
                          value={draftWebsite}
                          onChange={(e) => setDraftWebsite(e.target.value)}
                          placeholder="https://..."
                          className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-300">
                          Relationship
                        </label>
                        <input
                          type="text"
                          value={draftRelationship}
                          onChange={(e) =>
                            setDraftRelationship(e.target.value)
                          }
                          placeholder="Single, Married..."
                          className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white"
                        />
                      </div>
                    </div>

                    <div className="space-y-2 border-t border-slate-800 pt-3">
                      <label className="flex items-center justify-between text-slate-200">
                        <span>Private Account</span>
                        <input
                          type="checkbox"
                          checked={draftPrivateAccount}
                          onChange={(e) =>
                            setDraftPrivateAccount(e.target.checked)
                          }
                        />
                      </label>

                      <label className="flex items-center justify-between text-slate-200">
                        <span>Show Online Status</span>
                        <input
                          type="checkbox"
                          checked={draftShowOnline}
                          onChange={(e) => setDraftShowOnline(e.target.checked)}
                        />
                      </label>

                      <div>
                        <label className="block text-slate-300">
                          Online Status Visibility
                        </label>
                        <select
                          value={draftOnlineVis}
                          disabled={!draftShowOnline}
                          onChange={(e) =>
                            setDraftOnlineVis(
                              e.target.value as OnlineVisibility
                            )
                          }
                          className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white"
                        >
                          <option value="everyone">Everyone</option>
                          <option value="followers">Followers</option>
                          <option value="only_me">Only me</option>
                        </select>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={savingAbout}
                      className="w-full rounded-xl bg-sky-400 py-2.5 text-xs font-medium text-slate-950 hover:bg-sky-300 disabled:opacity-50 sm:text-sm"
                    >
                      {savingAbout ? "Saving..." : "Save About & Privacy"}
                    </button>
                  </form>
                )}
              </div>
            )}
          </>
        )}
      </main>

      {showAvatarMenu && (
        <div
          onClick={() => setShowAvatarMenu(false)}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-3 sm:items-center"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-slate-700 bg-[#0f172a] p-3 text-sm text-white shadow-2xl"
          >
            <p className="px-3 py-2 text-xs text-slate-400">
              {profile.fullName} • Profile options
            </p>

            {hasActiveSeeMi && (
              <button
                type="button"
                onClick={() => {
                  setShowAvatarMenu(false);
                  router.push(`/seemi?user=${encodeURIComponent(profile.id)}`);
                }}
                className="block w-full rounded-xl px-3 py-2.5 text-left hover:bg-slate-800"
              >
                View SEE MI
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setShowAvatarMenu(false);
                if (!currentAvatarPhoto) {
                  setNotice("No profile picture uploaded yet.");
                  return;
                }
                if (!canOpenFullPhoto(currentAvatarPhoto)) {
                  setNotice(
                    "This profile picture is locked (Only me) and cannot be opened in full."
                  );
                  return;
                }
                openPhotoModal(currentAvatarPhoto);
              }}
              className="block w-full rounded-xl px-3 py-2.5 text-left hover:bg-slate-800"
            >
              {currentAvatarPhoto && !canOpenFullPhoto(currentAvatarPhoto)
                ? "Profile picture locked (Only me)"
                : "View profile picture in full"}
            </button>

            {isOwnerMode && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setShowAvatarMenu(false);
                    setEditorMode("avatar");
                  }}
                  className="block w-full rounded-xl px-3 py-2.5 text-left text-sky-300 hover:bg-slate-800"
                >
                  Change / upload profile picture
                </button>

                {currentAvatarPhoto && (
                  <button
                    type="button"
                    disabled={Boolean(deletingPhotoId)}
                    onClick={() => {
                      setShowAvatarMenu(false);
                      void handleDeleteProfilePhoto(currentAvatarPhoto);
                    }}
                    className="block w-full rounded-xl px-3 py-2.5 text-left text-rose-300 hover:bg-slate-800 disabled:opacity-50"
                  >
                    Delete current profile picture
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setShowAvatarMenu(false);
                    setPreviewAsPublic((prev) => !prev);
                  }}
                  className="block w-full rounded-xl px-3 py-2.5 text-left hover:bg-slate-800"
                >
                  {previewAsPublic
                    ? "Return to your own view"
                    : "View yourself (as visitors see you)"}
                </button>

                {profile.hasAnyUnlockedAward && (
                  <button
                    type="button"
                    disabled={togglingAward}
                    onClick={() => {
                      setShowAvatarMenu(false);
                      void handleToggleAwardDisplay();
                    }}
                    className="block w-full rounded-xl px-3 py-2.5 text-left hover:bg-slate-800"
                  >
                    {profile.followersAwardActive
                      ? "Hide Followers Award star"
                      : "Show Followers Award star"}
                  </button>
                )}
              </>
            )}

            <button
              type="button"
              onClick={() => {
                setShowAvatarMenu(false);
                const url = `${window.location.origin}/profile/${profile.id}`;
                void handleShareProfileOrPhoto(
                  url,
                  `${profile.fullName} on PojaX T-N`
                );
              }}
              className="block w-full rounded-xl px-3 py-2.5 text-left hover:bg-slate-800"
            >
              Share profile
            </button>

            <button
              type="button"
              onClick={() => setShowAvatarMenu(false)}
              className="mt-1 block w-full rounded-xl bg-slate-800 py-2.5 text-center text-xs text-slate-200"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      <PojaXPhotoEditorModal
        open={editorMode !== null}
        mode={editorMode ?? "post"}
        title={
          editorMode === "avatar"
            ? "Change / Upload Profile Picture"
            : "Create Photo Post"
        }
        submitting={submittingPhoto}
        onClose={() => setEditorMode(null)}
        onConfirm={handleConfirmEditedPhoto}
      />

      {showUsernameModal && isOwnerMode && (
        <div
          onClick={() => setShowUsernameModal(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSaveUsername}
            className="w-full max-w-sm rounded-2xl border border-slate-700 bg-[#0f172a] p-4 text-xs text-white shadow-2xl"
          >
            <h3 className="text-sm font-medium text-white">Change Username</h3>
            <p className="mt-1 text-slate-400">
              You can change your username once every 30 days. Only letters,
              numbers, underscores (_), and single dots (.) are permitted.
            </p>

            <input
              type="text"
              value={draftUsername}
              onChange={(e) => setDraftUsername(e.target.value)}
              placeholder="e.g. tino.ck"
              className="mt-3 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white outline-none focus:border-sky-400"
            />

            <div className="mt-3 flex gap-2">
              <button
                type="button"
                onClick={() => setShowUsernameModal(false)}
                className="w-1/2 rounded-xl border border-slate-700 py-2 text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingUsername}
                className="w-1/2 rounded-xl bg-sky-400 py-2 font-medium text-slate-950 disabled:opacity-50"
              >
                {savingUsername ? "Checking..." : "Save Username"}
              </button>
            </div>
          </form>
        </div>
      )}

      {followModalMode && (
        <div
          onClick={() => setFollowModalMode(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[75vh] w-full max-w-sm overflow-y-auto rounded-2xl border border-slate-700 bg-[#0f172a] p-4 text-xs text-white shadow-2xl"
          >
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-medium capitalize">
                {followModalMode} (
                {followModalMode === "followers"
                  ? followersList.length
                  : followingList.length}
                )
              </h3>
              <button
                type="button"
                onClick={() => setFollowModalMode(null)}
                className="rounded-lg bg-slate-800 px-2.5 py-1 text-slate-200"
              >
                Close
              </button>
            </div>

            {(followModalMode === "followers" ? followersList : followingList)
              .length === 0 ? (
              <p className="py-4 text-center text-slate-400">
                No {followModalMode} yet.
              </p>
            ) : (
              <div className="space-y-2">
                {(followModalMode === "followers"
                  ? followersList
                  : followingList
                ).map((person) => (
                  <div
                    key={person.id}
                    className="rounded-xl p-2 hover:bg-slate-800"
                  >
                    <PojaXAvatarLink
                      userId={person.id}
                      name={person.fullName}
                      username={person.username}
                      avatarUrl={person.avatarUrl}
                      sizeClass="h-9 w-9"
                      showName
                      onNavigate={() => setFollowModalMode(null)}
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {activePhoto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-3">
          <div className="max-h-[94vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-slate-700 bg-[#0f172a] p-4 text-white shadow-2xl">
            <div className="mb-3 flex items-center justify-between gap-2">
              <PojaXAvatarLink
                userId={profile.id}
                name={profile.fullName}
                username={profile.username}
                avatarUrl={profile.avatarUrl}
                sizeClass="h-8 w-8"
                showName
                subLabel={`profile picture • ${formatShortAge(
                  activePhoto.createdAt
                )}`}
                onNavigate={() => setActivePhotoId(null)}
              />

              <div className="flex items-center gap-2">
                {isOwnerMode && (
                  <button
                    type="button"
                    disabled={deletingPhotoId === activePhoto.id}
                    onClick={() => void handleDeleteProfilePhoto(activePhoto)}
                    className="rounded-full bg-rose-500/20 px-3 py-1 text-xs text-rose-300 hover:bg-rose-500/30 disabled:opacity-50"
                  >
                    {deletingPhotoId === activePhoto.id
                      ? "Deleting..."
                      : "Delete"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setActivePhotoId(null)}
                  className="rounded-full bg-slate-800 px-3 py-1 text-xs text-slate-200"
                >
                  Close
                </button>
              </div>
            </div>

            <div className="flex w-full items-center justify-center overflow-hidden rounded-xl bg-black">
              <img
                src={activePhoto.imageUrl}
                alt={activePhoto.caption || profile.fullName}
                className="h-auto max-h-[70vh] w-full object-contain"
              />
            </div>

            {activePhoto.caption && (
              <p className="mt-2.5 text-xs text-slate-200">
                {renderTextWithMentions(activePhoto.caption)}
              </p>
            )}

            <div className="mt-3 grid grid-cols-3 gap-2 border-y border-slate-800 py-2 text-xs">
              <button
                type="button"
                onClick={() => void handleTogglePhotoLike(activePhoto)}
                className={`rounded-xl py-1.5 ${
                  activePhoto.likedByMe
                    ? "bg-rose-500/20 text-rose-300"
                    : "bg-slate-800 text-slate-200"
                }`}
              >
                {activePhoto.likedByMe ? "♥ Liked" : "♡ Like"} (
                {activePhoto.likesCount})
              </button>

              <div className="flex items-center justify-center rounded-xl bg-slate-800 text-slate-200">
                💬 {activePhoto.commentsCount}
              </div>

              <button
                type="button"
                onClick={() =>
                  void handleShareProfileOrPhoto(
                    `${window.location.origin}/profile/${profile.id}?photo=${activePhoto.id}`,
                    `${profile.fullName}'s profile picture on PojaX T-N`
                  )
                }
                className="rounded-xl bg-slate-800 py-1.5 text-sky-300"
              >
                ↗ Share
              </button>
            </div>

            <div className="mt-3 space-y-2">
              {loadingComments ? (
                <p className="text-xs text-slate-400">Loading comments...</p>
              ) : comments.length === 0 ? (
                <p className="text-xs text-slate-400">No comments yet.</p>
              ) : (
                comments.map((cm) => (
                  <div
                    key={cm.id}
                    className="rounded-xl border border-slate-800 bg-slate-900 p-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <PojaXAvatarLink
                        userId={cm.userId}
                        name={cm.authorName}
                        avatarUrl={cm.authorAvatar}
                        sizeClass="h-6 w-6"
                        showName
                        onNavigate={() => setActivePhotoId(null)}
                      />
                      <span className="text-[10px] text-slate-400">
                        {formatShortAge(cm.createdAt)}
                      </span>
                    </div>
                    <p className="mt-1.5 text-slate-200">
                      {renderTextWithMentions(cm.commentText)}
                    </p>
                  </div>
                ))
              )}
            </div>

            <form onSubmit={handlePostPhotoComment} className="mt-3 flex gap-2">
              <input
                type="text"
                value={newCommentText}
                onChange={(e) => setNewCommentText(e.target.value)}
                placeholder={`Comment as ${viewerName}...`}
                className="min-w-0 flex-1 rounded-full border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs text-white outline-none focus:border-sky-400"
              />
              <button
                type="submit"
                disabled={postingComment || !newCommentText.trim()}
                className="rounded-full bg-sky-400 px-4 py-2 text-xs font-medium text-slate-950 disabled:opacity-50"
              >
                {postingComment ? "..." : "Post"}
              </button>
            </form>
          </div>
        </div>
      )}

      {activeReel && activeReel.mediaUrl && (
        <div
          onClick={() => setActiveReel(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-slate-700 bg-[#0f172a] p-3 text-xs text-white"
          >
            <div className="mb-2 flex items-center justify-between">
              <span>▶ {formatCompactCount(activeReel.viewsCount)} views</span>
              <button
                type="button"
                onClick={() => setActiveReel(null)}
                className="rounded-lg bg-slate-800 px-2.5 py-1 text-slate-200"
              >
                Close
              </button>
            </div>
            <video
              src={activeReel.mediaUrl}
              controls
              autoPlay
              playsInline
              className="max-h-[70vh] w-full rounded-xl bg-black"
            />
            <p className="mt-2 text-slate-200">{activeReel.titleOrCaption}</p>
          </div>
        </div>
      )}
    </div>
  );
}