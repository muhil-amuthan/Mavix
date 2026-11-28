"use client";

import React from "react";
import { BadgeCheck, Crown } from "lucide-react";

interface BadgeUserLike {
  isVerified?: boolean;
  verifiedBadge?: string;
  subscription?: string;
  hasGoldBadge?: boolean;
}

interface UserBadgeProps {
  user?: BadgeUserLike | null;
  showLabels?: boolean;
}

export default function UserBadge({ user, showLabels = false }: UserBadgeProps) {
  if (!user) return null;

  const isVerified = Boolean(user.isVerified);
  const hasGold =
    Boolean(user.hasGoldBadge) ||
    user.subscription?.toLowerCase() === "gold" ||
    user.verifiedBadge === "gold";

  if (!isVerified && !hasGold) return null;

  return (
    <span className="inline-flex items-center gap-1 shrink-0 align-middle">
      {isVerified && (
        <span
          title="Verified Mavix account"
          aria-label="Verified account"
          className="inline-flex items-center gap-1 text-[#00B8FF]"
        >
          <BadgeCheck className="h-4 w-4 fill-[#00B8FF]/20 text-[#00B8FF]" />
          {showLabels && (
            <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded-full bg-[#00B8FF]/10 border border-[#00B8FF]/30">
              Verified
            </span>
          )}
        </span>
      )}

      {hasGold && (
        <span
          title="Mavix Gold Member"
          aria-label="Gold Member"
          className="inline-flex items-center gap-1 text-amber-400"
        >
          <Crown className="h-3.5 w-3.5 fill-amber-400/20 text-amber-400" />
          {showLabels && (
            <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-400">
              Gold
            </span>
          )}
        </span>
      )}
    </span>
  );
}
