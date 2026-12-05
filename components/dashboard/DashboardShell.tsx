"use client";

import type { ReactNode } from "react";
import DashboardHeader from "./DashboardHeader";
import DashboardMobileNav from "./DashboardMobileNav";
import DashboardRightPanel from "./DashboardRightPanel";
import DashboardSidebar from "./DashboardSidebar";
import type {
  DashboardUserProfile,
  SuggestedGroupItem,
  SuggestedMemberItem,
} from "@/lib/dashboard/dashboard-types";

type DashboardShellProps = {
  user: DashboardUserProfile;
  unreadNotifications: number;
  suggestedMembers: SuggestedMemberItem[];
  suggestedGroups: SuggestedGroupItem[];
  signingOut: boolean;
  onSignOut: (mode: "switch_account" | "remove_device") => void;
  onOpenLiveStudio: () => void;
  onOpenServiceInfo: (service: {
    title: string;
    description: string;
    href?: string;
    actionLabel?: string;
  }) => void;
  children: ReactNode;
};

export default function DashboardShell({
  user,
  unreadNotifications,
  suggestedMembers,
  suggestedGroups,
  signingOut,
  onSignOut,
  onOpenLiveStudio,
  onOpenServiceInfo,
  children,
}: DashboardShellProps) {
  return (
    <div className="min-h-screen bg-[#050914] pb-20 text-white lg:pb-10">
      <DashboardHeader
        user={user}
        unreadNotifications={unreadNotifications}
        signingOut={signingOut}
        onSignOut={onSignOut}
        onOpenLiveStudio={onOpenLiveStudio}
        onOpenServiceInfo={onOpenServiceInfo}
      />

      <div className="mx-auto flex max-w-[1440px] items-start gap-6 px-3 pt-5 sm:px-6">
        <DashboardSidebar />

        <main className="min-w-0 flex-1">{children}</main>

        <DashboardRightPanel
          currentUserId={user.id}
          initialMembers={suggestedMembers}
          groups={suggestedGroups}
        />
      </div>

      <DashboardMobileNav />
    </div>
  );
}