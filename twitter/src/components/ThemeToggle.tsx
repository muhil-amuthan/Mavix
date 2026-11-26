"use client";

import React from "react";
import { Moon, Sun } from "lucide-react";
import { Button } from "./ui/button";
import { useTheme } from "@/context/ThemeContext";
import { cn } from "@/lib/utils";

interface ThemeToggleProps {
  compact?: boolean;
  className?: string;
}

export default function ThemeToggle({
  compact = false,
  className,
}: ThemeToggleProps) {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === "dark";

  return (
    <Button
      type="button"
      variant="outline"
      size={compact ? "icon" : "sm"}
      onClick={toggleTheme}
      aria-label={isDark ? "Switch to Light Mode" : "Switch to Dark Mode"}
      title={isDark ? "Switch to Light Mode" : "Switch to Dark Mode"}
      className={cn(
        "rounded-full border-border bg-card/80 text-foreground hover:border-[#00B8FF]/60 hover:bg-[#00B8FF]/10 hover:text-[#00B8FF] transition-all cursor-pointer",
        compact ? "h-9 w-9" : "h-9 px-3.5",
        className
      )}
    >
      {isDark ? (
        <Sun className="h-4 w-4 text-[#00B8FF]" />
      ) : (
        <Moon className="h-4 w-4 text-[#7047FF]" />
      )}
      {!compact && (
        <span className="text-xs font-semibold">
          {isDark ? "Light" : "Dark"}
        </span>
      )}
    </Button>
  );
}
