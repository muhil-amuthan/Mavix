"use client";

import React from "react";
import { Check } from "lucide-react";
import { SUGGESTED_INTERESTS } from "@/lib/validation";

interface InterestsSelectorProps {
  selected: string[];
  onChange: (next: string[]) => void;
  minRequired?: number;
  disabled?: boolean;
  error?: string;
}

export default function InterestsSelector({
  selected,
  onChange,
  minRequired = 2,
  disabled = false,
  error,
}: InterestsSelectorProps) {
  const toggleInterest = (topic: string) => {
    if (disabled) return;
    const exists = selected.includes(topic);
    if (exists) {
      onChange(selected.filter((item) => item !== topic));
    } else {
      onChange([...selected, topic]);
    }
  };

  const count = selected.length;
  const satisfied = count >= minRequired;

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-semibold text-foreground">
          Select your interests
        </span>
        <span
          className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border ${
            satisfied
              ? "bg-emerald-500/10 border-emerald-500/40 text-emerald-500"
              : "bg-[#00B8FF]/10 border-[#00B8FF]/30 text-[#00B8FF]"
          }`}
        >
          {count} selected • Minimum {minRequired} required
        </span>
      </div>

      <div
        role="group"
        aria-label="Interests selection"
        className="flex flex-wrap gap-2"
      >
        {SUGGESTED_INTERESTS.map((topic) => {
          const isSelected = selected.includes(topic);
          return (
            <button
              key={topic}
              type="button"
              disabled={disabled}
              aria-pressed={isSelected}
              onClick={() => toggleInterest(topic)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs sm:text-sm font-medium border transition-all cursor-pointer ${
                isSelected
                  ? "mavix-gradient-bg text-white border-transparent shadow-[0_4px_14px_rgba(0,184,255,0.28)]"
                  : "bg-card/80 text-muted-foreground border-border hover:border-[#00B8FF]/60 hover:text-foreground"
              } ${disabled ? "opacity-60 cursor-not-allowed" : ""}`}
            >
              {isSelected && <Check className="h-3.5 w-3.5 shrink-0" />}
              <span>{topic}</span>
            </button>
          );
        })}
      </div>

      {error && <p className="text-xs text-destructive font-medium">{error}</p>}
    </div>
  );
}
