"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, AlertCircle, Loader2, LogOut, Sparkles } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/context/AuthContext";
import axiosInstance from "@/lib/axios";
import {
  normalizeUsername,
  validateUsernameFormat,
  validatePhoneInput,
} from "@/lib/validation";
import InterestsSelector from "./InterestsSelector";
import { MavixLogo } from "./MavixLogo";
import ThemeToggle from "./ThemeToggle";
import { Card, CardContent, CardHeader, CardTitle } from "./ui/card";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Button } from "./ui/button";

interface OnboardingViewProps {
  onCompleted?: () => void;
}

export default function OnboardingView({ onCompleted }: OnboardingViewProps) {
  const { t } = useTranslation();
  const { user, completeOnboarding, logout } = useAuth();

  const [displayName, setDisplayName] = useState(user?.displayName || "");
  const [username, setUsername] = useState(user?.username || "");
  const [phone, setPhone] = useState(user?.phone || "");
  const [interests, setInterests] = useState<string[]>(user?.interests || []);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [usernameStatus, setUsernameStatus] = useState<{
    checking: boolean;
    available: boolean | null;
    message?: string;
  }>({ checking: false, available: null });

  useEffect(() => {
    if (user) {
      setDisplayName((prev) => prev || user.displayName || "");
      setUsername((prev) => prev || user.username || "");
      setPhone((prev) => prev || user.phone || "");
      if (user.interests?.length) setInterests(user.interests);
    }
  }, [user?._id]);

  useEffect(() => {
    const raw = username;
    if (!raw.trim()) {
      setUsernameStatus({ checking: false, available: null });
      return;
    }
    const fmt = validateUsernameFormat(raw);
    if (!fmt.valid) {
      setUsernameStatus({
        checking: false,
        available: false,
        message: fmt.error,
      });
      return;
    }

    let cancelled = false;
    setUsernameStatus({ checking: true, available: null });
    const timer = setTimeout(async () => {
      try {
        const res = await axiosInstance.get<{
          available: boolean;
          error?: string;
        }>("/api/users/check-username", {
          params: {
            username: fmt.normalized,
            excludeUserId: user?._id,
          },
        });
        if (!cancelled) {
          setUsernameStatus({
            checking: false,
            available: res.data.available,
            message: res.data.available
              ? `@${fmt.normalized} is available`
              : res.data.error || "Username is taken",
          });
        }
      } catch {
        if (!cancelled) setUsernameStatus({ checking: false, available: null });
      }
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [username, user?._id]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};

    if (displayName.trim().length < 2) {
      errs.displayName = "Full name must be at least 2 characters";
    }
    const uCheck = validateUsernameFormat(username);
    if (!uCheck.valid) {
      errs.username = uCheck.error || "Invalid username";
    } else if (usernameStatus.available === false) {
      errs.username = usernameStatus.message || "Username is already taken";
    }

    const pCheck = validatePhoneInput(phone);
    if (!pCheck.valid) {
      errs.phone = pCheck.error || "Invalid phone number";
    }

    if (interests.length < 2) {
      errs.interests = "Select at least 2 interests to personalize Mavix";
    }

    setFieldErrors(errs);
    if (Object.keys(errs).length > 0 || saving) return;

    try {
      setSaving(true);
      setError("");
      await completeOnboarding({
        displayName: displayName.trim(),
        username: normalizeUsername(username),
        phone: pCheck.normalized,
        interests,
      });
      onCompleted?.();
    } catch (err: any) {
      setError(
        err?.response?.data?.error ||
          err?.message ||
          "Could not save profile details"
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      <header className="w-full max-w-4xl mx-auto px-6 py-4 flex items-center justify-between">
        <MavixLogo layout="horizontal" size="sm" variant="gradient" />
        <div className="flex items-center gap-2">
          <ThemeToggle compact />
          <Button
            variant="outline"
            size="sm"
            onClick={logout}
            className="rounded-full"
          >
            <LogOut className="h-4 w-4 mr-1.5" />
            {t("nav.logout")}
          </Button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-8">
        <Card className="w-full max-w-2xl bg-card border-border rounded-2xl shadow-xl">
          <CardHeader className="space-y-2 border-b border-border pb-5">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#00B8FF]/10 border border-[#00B8FF]/30 text-[#00B8FF] text-xs font-semibold w-fit">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Complete Your Onboarding</span>
            </div>
            <CardTitle className="text-2xl font-extrabold tracking-tight">
              Finish setting up your Mavix profile
            </CardTitle>
            <p className="text-sm text-muted-foreground">
              Confirm your unique username, add a valid phone number, and select at
              least two interests to unlock the Mavix feed.
            </p>
          </CardHeader>

          <CardContent className="pt-6">
            {error && (
              <div className="mb-4 rounded-xl bg-destructive/10 border border-destructive/30 px-4 py-3 text-destructive text-sm flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="onb-name">Full Name *</Label>
                  <Input
                    id="onb-name"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Your full name"
                    className="h-11 rounded-xl"
                  />
                  {fieldErrors.displayName && (
                    <p className="text-xs text-destructive">
                      {fieldErrors.displayName}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="onb-email">Verified Email</Label>
                  <Input
                    id="onb-email"
                    value={user?.email || ""}
                    disabled
                    className="h-11 rounded-xl opacity-75"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="onb-username">Unique Username *</Label>
                  <div className="relative">
                    <Input
                      id="onb-username"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="e.g. muhil_dev"
                      className="h-11 rounded-xl pr-9"
                    />
                    {usernameStatus.checking && (
                      <Loader2 className="h-4 w-4 animate-spin text-muted-foreground absolute right-3 top-3.5" />
                    )}
                    {!usernameStatus.checking && usernameStatus.available === true && (
                      <CheckCircle2 className="h-4 w-4 text-emerald-500 absolute right-3 top-3.5" />
                    )}
                    {!usernameStatus.checking && usernameStatus.available === false && (
                      <AlertCircle className="h-4 w-4 text-destructive absolute right-3 top-3.5" />
                    )}
                  </div>
                  {(fieldErrors.username || usernameStatus.message) && (
                    <p
                      className={`text-xs ${
                        fieldErrors.username || usernameStatus.available === false
                          ? "text-destructive"
                          : "text-emerald-500"
                      }`}
                    >
                      {fieldErrors.username || usernameStatus.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="onb-phone">Phone Number *</Label>
                  <Input
                    id="onb-phone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 9876543210 or +1..."
                    className="h-11 rounded-xl"
                  />
                  {fieldErrors.phone ? (
                    <p className="text-xs text-destructive">{fieldErrors.phone}</p>
                  ) : (
                    <p className="text-[11px] text-muted-foreground">
                      Saved unverified until OTP verification succeeds
                    </p>
                  )}
                </div>
              </div>

              <div className="pt-2 border-t border-border">
                <InterestsSelector
                  selected={interests}
                  onChange={(next) => {
                    setInterests(next);
                    if (fieldErrors.interests) {
                      setFieldErrors((p) => ({ ...p, interests: "" }));
                    }
                  }}
                  minRequired={2}
                  error={fieldErrors.interests}
                />
              </div>

              <Button
                type="submit"
                disabled={saving || interests.length < 2 || usernameStatus.available === false}
                className="w-full h-12 mavix-gradient-bg text-white font-semibold rounded-full border-0 text-base shadow-[0_6px_22px_rgba(0,184,255,0.28)]"
              >
                {saving ? "Saving your profile..." : "Complete Setup & Enter Mavix"}
              </Button>
            </form>
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
