"use client";

import React, { useEffect, useState } from "react";
import { MavixLogo } from "./MavixLogo";
import LoadingSpinner from "./loading-spinner";
import { cn } from "@/lib/utils";

interface MavixLoadingScreenProps {
  message?: string;
  className?: string;
}

/**
 * Full-screen branded Mavix loading screen used while authentication
 * or app state hydrates. Matches the Midnight/Snow horizon visual direction.
 */
export function MavixLoadingScreen({
  message = "Connecting to Mavix...",
  className,
}: MavixLoadingScreenProps) {
  return (
    <div
      className={cn(
        "relative min-h-screen w-full bg-background text-foreground flex flex-col items-center justify-between py-16 px-6 overflow-hidden",
        className
      )}
    >
      {/* Subtle planetary horizon arc */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 mavix-horizon-glow"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 left-1/2 -translate-x-1/2 h-48 w-[140%] rounded-[100%] border-t border-[#00B8FF]/40 shadow-[0_-12px_60px_rgba(0,184,255,0.22)]"
      />

      <div />

      <div className="relative z-10 flex flex-col items-center">
        <div className="animate-pulse">
          <MavixLogo
            layout="vertical"
            size="xl"
            variant="gradient"
            tagline="primary"
          />
        </div>
      </div>

      <div className="relative z-10 flex flex-col items-center gap-3 pb-4">
        <LoadingSpinner size="lg" />
        <p className="text-xs font-medium tracking-wide text-muted-foreground">
          {message}
        </p>
      </div>
    </div>
  );
}

/**
 * Brief branded mobile splash overlay shown once per session on small screens.
 * Non-blocking and skips automatically after a short fade.
 */
export function MobileSplashOverlay() {
  const [visible, setVisible] = useState(false);
  const [fading, setFading] = useState(false);

  useEffect(() => {
    try {
      if (typeof window === "undefined") return;
      if (window.innerWidth >= 768) return;
      if (sessionStorage.getItem("mavix-splash-seen")) return;

      sessionStorage.setItem("mavix-splash-seen", "1");
      setVisible(true);

      const fadeTimer = setTimeout(() => setFading(true), 550);
      const hideTimer = setTimeout(() => setVisible(false), 850);

      return () => {
        clearTimeout(fadeTimer);
        clearTimeout(hideTimer);
      };
    } catch {
      // Ignore storage errors
    }
  }, []);

  if (!visible) return null;

  return (
    <div
      className={cn(
        "fixed inset-0 z-[100] md:hidden transition-opacity duration-300",
        fading ? "opacity-0 pointer-events-none" : "opacity-100"
      )}
    >
      <MavixLoadingScreen message="Connect. Share. Explore." />
    </div>
  );
}
