"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase";

const HEARTBEAT_INTERVAL_MS = 60 * 1000;

function isActiveStatusAllowed(userId: string): boolean {
  if (typeof window === "undefined") return true;
  try {
    const raw = window.localStorage.getItem(`pojax-active-status-${userId}`);
    if (raw === null) return true;
    return raw === "true";
  } catch {
    return true;
  }
}

export default function GlobalPresenceTracker() {
  const [supabase] = useState(() => createClient());
  const [userId, setUserId] = useState<string | null>(null);
  const [activeStatusEnabled, setActiveStatusEnabled] = useState(true);

  useEffect(() => {
    let mounted = true;

    async function syncAuthUser() {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!mounted) return;
      const uid = user?.id ?? null;
      setUserId(uid);
      if (uid) {
        setActiveStatusEnabled(isActiveStatusAllowed(uid));
      }
    }

    void syncAuthUser();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;
      const nextUid = session?.user?.id ?? null;
      setUserId(nextUid);

      if (event === "SIGNED_OUT" || !nextUid) {
        const previousUid = userId;
        if (previousUid) {
          void supabase
            .from("member_public_profiles")
            .update({
              is_online: false,
              last_seen_at: new Date().toISOString(),
            })
            .eq("user_id", previousUid);
        }
      } else {
        setActiveStatusEnabled(isActiveStatusAllowed(nextUid));
      }
    });

    const handleStorageOrFocus = () => {
      if (!mounted) return;
      void syncAuthUser();
    };

    window.addEventListener("storage", handleStorageOrFocus);
    window.addEventListener("focus", handleStorageOrFocus);

    return () => {
      mounted = false;
      subscription.unsubscribe();
      window.removeEventListener("storage", handleStorageOrFocus);
      window.removeEventListener("focus", handleStorageOrFocus);
    };
  }, [supabase, userId]);

  useEffect(() => {
    if (!userId) return;

    let cancelled = false;

    async function pushProfilePresence(online: boolean) {
      if (cancelled || !userId) return;
      await supabase
        .from("member_public_profiles")
        .update({
          is_online: online,
          last_seen_at: new Date().toISOString(),
        })
        .eq("user_id", userId);
    }

    if (!activeStatusEnabled) {
      void pushProfilePresence(false);
      return () => {
        cancelled = true;
      };
    }

    const channel = supabase.channel("pojax-online-presence", {
      config: { presence: { key: userId } },
    });

    const announcePresence = async () => {
      if (cancelled || document.visibilityState === "hidden") return;
      await pushProfilePresence(true);
      try {
        await channel.track({
          user_id: userId,
          online_at: new Date().toISOString(),
        });
      } catch {
        // Ignore transient presence errors
      }
    };

    channel.subscribe((status) => {
      if (status === "SUBSCRIBED") {
        void announcePresence();
      }
    });

    const heartbeatTimer = window.setInterval(() => {
      void announcePresence();
    }, HEARTBEAT_INTERVAL_MS);

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void announcePresence();
      } else {
        void pushProfilePresence(false);
      }
    };

    const handlePageHide = () => {
      void pushProfilePresence(false);
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("pagehide", handlePageHide);

    return () => {
      cancelled = true;
      window.clearInterval(heartbeatTimer);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("pagehide", handlePageHide);
      void pushProfilePresence(false);
      void supabase.removeChannel(channel);
    };
  }, [supabase, userId, activeStatusEnabled]);

  return null;
}