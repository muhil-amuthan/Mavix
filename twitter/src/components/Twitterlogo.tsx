"use client";

import React from "react";
import { MavixIcon, MavixLogoSize } from "./MavixLogo";

interface TwitterLogoProps {
  className?: string;
  size?: "sm" | "md" | "lg" | "xl";
}

export default function TwitterLogo({
  className = "",
  size = "md",
}: TwitterLogoProps) {
  const mappedSize: MavixLogoSize = size;
  return <MavixIcon size={mappedSize} variant="gradient" className={className} />;
}
