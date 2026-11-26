"use client";

import React, { useId } from "react";
import { cn } from "@/lib/utils";
import { MAVIX_BRAND } from "@/lib/brand";

export type MavixIconVariant =
  | "gradient"
  | "monochrome"
  | "app-dark"
  | "app-light";

export type MavixLogoSize = "xs" | "sm" | "md" | "lg" | "xl" | "2xl";

export interface MavixIconProps {
  size?: MavixLogoSize;
  variant?: MavixIconVariant;
  className?: string;
}

const ICON_SIZE_MAP: Record<MavixLogoSize, string> = {
  xs: "h-5 w-5",
  sm: "h-7 w-7",
  md: "h-9 w-9",
  lg: "h-12 w-12",
  xl: "h-20 w-20",
  "2xl": "h-32 w-32 sm:h-40 sm:w-40",
};

/**
 * Reusable M-shaped bird emblem SVG matching the Mavix brand reference.
 * Uses a unique gradient ID per instance to avoid SVG <defs> collisions.
 */
export function MavixIcon({
  size = "md",
  variant = "gradient",
  className,
}: MavixIconProps) {
  const uid = useId().replace(/:/g, "");
  const gradId = `mavix-grad-${uid}`;
  const glowId = `mavix-glow-${uid}`;

  const isTile = variant === "app-dark" || variant === "app-light";
  const fillAttr =
    variant === "monochrome" ? "currentColor" : `url(#${gradId})`;

  const birdSvg = (
    <>
      <defs>
        <linearGradient
          id={gradId}
          x1="10%"
          y1="8%"
          x2="92%"
          y2="92%"
        >
          <stop offset="0%" stopColor="#00E0FF" />
          <stop offset="48%" stopColor="#00B8FF" />
          <stop offset="100%" stopColor="#7047FF" />
        </linearGradient>
        <radialGradient id={glowId} cx="50%" cy="45%" r="55%">
          <stop offset="0%" stopColor="#00B8FF" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#7047FF" stopOpacity="0" />
        </radialGradient>
      </defs>

      {variant === "app-dark" && (
        <>
          <rect
            x="2"
            y="2"
            width="96"
            height="96"
            rx="24"
            fill="#050B1A"
            stroke="#1E2D52"
            strokeWidth="2.5"
          />
          <rect x="2" y="2" width="96" height="96" rx="24" fill={`url(#${glowId})`} />
        </>
      )}

      {variant === "app-light" && (
        <rect
          x="2"
          y="2"
          width="96"
          height="96"
          rx="24"
          fill="#F8FAFF"
          stroke="#D7E3F8"
          strokeWidth="2.5"
        />
      )}

      <g transform={isTile ? "translate(14, 15) scale(0.72)" : undefined}>
        {/* Primary M-shaped bird silhouette: swept left speed-feathers + central M + right-facing head & beak */}
        <path
          fill={fillAttr}
          d="M12 10 L35 28 L50 47 L63 29 C68 22 76 17 83 18 C85 18 86 20 85 22 L95 25 L84 32 C85 40 82 49 77 56 L86 88 L58 67 L50 76 L42 67 L14 88 L22 52 L11 43 L22 43 L10 30 L24 31 Z"
        />
        {/* Crisp inner feather notch for aerodynamic depth */}
        <path
          fill={
            variant === "app-dark"
              ? "#050B1A"
              : variant === "app-light"
              ? "#F8FAFF"
              : "rgba(5, 11, 26, 0.28)"
          }
          d="M27 42 L44 55 L41 61 L25 48 Z"
        />
      </g>
    </>
  );

  return (
    <svg
      viewBox="0 0 100 100"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="Mavix bird logo"
      className={cn("shrink-0 select-none", ICON_SIZE_MAP[size], className)}
    >
      {birdSvg}
    </svg>
  );
}

export interface MavixWordmarkProps {
  size?: MavixLogoSize;
  tagline?: "none" | "primary" | "secondary";
  align?: "left" | "center";
  className?: string;
}

const WORDMARK_TEXT_MAP: Record<MavixLogoSize, string> = {
  xs: "text-base",
  sm: "text-xl",
  md: "text-2xl",
  lg: "text-3xl",
  xl: "text-4xl",
  "2xl": "text-5xl sm:text-6xl",
};

const TAGLINE_TEXT_MAP: Record<MavixLogoSize, string> = {
  xs: "text-[10px]",
  sm: "text-xs",
  md: "text-xs",
  lg: "text-sm",
  xl: "text-base",
  "2xl": "text-base sm:text-lg",
};

/**
 * Reusable Mavix wordmark + optional primary or secondary tagline.
 */
export function MavixWordmark({
  size = "md",
  tagline = "none",
  align = "left",
  className,
}: MavixWordmarkProps) {
  return (
    <div
      className={cn(
        "flex flex-col leading-none select-none",
        align === "center" ? "items-center text-center" : "items-start text-left",
        className
      )}
    >
      <span
        className={cn(
          "font-extrabold tracking-tight text-foreground",
          WORDMARK_TEXT_MAP[size]
        )}
      >
        {MAVIX_BRAND.name}
      </span>

      {tagline === "primary" && (
        <span
          className={cn(
            "mt-1.5 font-medium tracking-[0.14em] text-muted-foreground",
            TAGLINE_TEXT_MAP[size]
          )}
        >
          Connect · Share · Explore
        </span>
      )}

      {tagline === "secondary" && (
        <span
          className={cn(
            "mt-1.5 font-medium text-muted-foreground",
            TAGLINE_TEXT_MAP[size]
          )}
        >
          More than just{" "}
          <span className="mavix-gradient-text font-semibold underline decoration-[#00B8FF]/60 underline-offset-4">
            tweets.
          </span>
        </span>
      )}
    </div>
  );
}

export interface MavixLogoProps {
  layout?: "horizontal" | "vertical" | "icon" | "wordmark";
  size?: MavixLogoSize;
  variant?: MavixIconVariant;
  tagline?: "none" | "primary" | "secondary";
  className?: string;
}

/**
 * Unified Mavix logo lockup supporting horizontal, vertical, icon-only,
 * and wordmark-only layouts.
 */
export function MavixLogo({
  layout = "horizontal",
  size = "md",
  variant = "gradient",
  tagline = "none",
  className,
}: MavixLogoProps) {
  if (layout === "icon") {
    return <MavixIcon size={size} variant={variant} className={className} />;
  }

  if (layout === "wordmark") {
    return (
      <MavixWordmark
        size={size}
        tagline={tagline}
        className={className}
      />
    );
  }

  if (layout === "vertical") {
    return (
      <div
        className={cn(
          "inline-flex flex-col items-center justify-center gap-3 text-center",
          className
        )}
      >
        <MavixIcon size={size} variant={variant} />
        <MavixWordmark size={size} tagline={tagline} align="center" />
      </div>
    );
  }

  return (
    <div
      className={cn(
        "inline-flex items-center gap-2.5",
        className
      )}
    >
      <MavixIcon size={size} variant={variant} />
      <MavixWordmark size={size} tagline={tagline} align="left" />
    </div>
  );
}

export default MavixLogo;
