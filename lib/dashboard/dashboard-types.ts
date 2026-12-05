export type DashboardUserProfile = {
  id: string;
  email: string;
  displayName: string;
  username: string | null;
  avatarUrl: string | null;
  country: string | null;
  currentLocation: string | null;
};

export type NavItem = {
  id: string;
  label: string;
  href: string;
  section: "main" | "services";
  badge?: string;
  active?: boolean;
  planned?: boolean;
};

export type SeeMiStatusItem = {
  id: string;
  authorId: string;
  authorName: string;
  authorAvatar: string | null;
  mediaType: "image" | "video" | "text";
  mediaUrl: string | null;
  textContent: string | null;
  backgroundStyle: string | null;
  createdAt: string;
  expiresAt: string;
  viewed: boolean;
};

export type FeedPostItem = {
  id: string;
  authorId: string;
  authorName: string;
  authorUsername: string | null;
  authorAvatar: string | null;
  content: string;
  mediaUrl: string | null;
  mediaType: "image" | "video" | "none";
  backgroundStyle: string | null;
  fontStyle: string | null;
  visibility: string;
  createdAt: string;
  likeCount: number;
  commentCount: number;
  likedByMe: boolean;
  savedByMe: boolean;
  isReel?: boolean;
  videoCategory?: string | null;
  viewCount?: number;
};

export type SuggestedMemberItem = {
  id: string;
  displayName: string;
  username: string | null;
  avatarUrl: string | null;
  subtitle: string;
  isFollowing: boolean;
};

export type SuggestedGroupItem = {
  id: string;
  name: string;
  memberCount: number;
  category: string | null;
};