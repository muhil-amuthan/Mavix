"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslation } from "react-i18next";
import {
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Eye,
  EyeOff,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import axios from "@/lib/axios";
import {
  normalizeUsername,
  validateUsernameFormat,
  validatePhoneInput,
} from "@/lib/validation";
import InterestsSelector from "@/components/InterestsSelector";
import { MavixLogo } from "@/components/MavixLogo";
import ThemeToggle from "@/components/ThemeToggle";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";

export default function SignupPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const { user, signup, googlesignin, isAuthenticating, authError, clearAuthError } =
    useAuth();

  const [formData, setFormData] = useState({
    displayName: "",
    username: "",
    email: "",
    phone: "",
    password: "",
    confirmPassword: "",
  });
  const [interests, setInterests] = useState<string[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [usernameStatus, setUsernameStatus] = useState<{
    checking: boolean;
    available: boolean | null;
    message?: string;
  }>({ checking: false, available: null });

  useEffect(() => {
    if (user) {
      router.replace(user.profileCompleted ? "/" : "/onboarding");
    }
  }, [user, router]);

  useEffect(() => {
    const raw = formData.username;
    if (!raw.trim()) {
      setUsernameStatus({ checking: false, available: null });
      return;
    }
    const fmt = validateUsernameFormat(raw);
    if (!fmt.valid) {
      setUsernameStatus({ checking: false, available: false, message: fmt.error });
      return;
    }

    let cancelled = false;
    setUsernameStatus({ checking: true, available: null });
    const timer = setTimeout(async () => {
      try {
        const res = await axios.get<{ available: boolean; error?: string }>(
          "/api/users/check-username",
          { params: { username: fmt.normalized } }
        );
        if (!cancelled) {
          setUsernameStatus({
            checking: false,
            available: res.data.available,
            message: res.data.available
              ? `@${fmt.normalized} is available`
              : res.data.error || "Username is already taken",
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
  }, [formData.username]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};

    if (formData.displayName.trim().length < 2) {
      errs.displayName = t("auth.fullNameMin");
    }
    const uCheck = validateUsernameFormat(formData.username);
    if (!uCheck.valid) {
      errs.username = uCheck.error || "Invalid username";
    } else if (usernameStatus.available === false) {
      errs.username = usernameStatus.message || "Username is already taken";
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email.trim())) {
      errs.email = t("auth.invalidEmail");
    }
    const pCheck = validatePhoneInput(formData.phone);
    if (!pCheck.valid) {
      errs.phone = pCheck.error || "Invalid phone number";
    }
    if (formData.password.length < 6) {
      errs.password = t("auth.passwordMin");
    }
    if (formData.confirmPassword !== formData.password) {
      errs.confirmPassword = t("auth.passwordsMismatch");
    }
    if (interests.length < 2) {
      errs.interests = t("auth.selectTwoInterests");
    }

    setErrors(errs);
    clearAuthError();
    if (Object.keys(errs).length > 0 || submitting || isAuthenticating) return;

    try {
      setSubmitting(true);
      await signup({
        email: formData.email.trim(),
        password: formData.password,
        username: normalizeUsername(formData.username),
        displayName: formData.displayName.trim(),
        phone: pCheck.normalized,
        interests,
      });
      router.push("/");
    } catch (err: any) {
      setErrors({ general: err?.message || "Signup failed" });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      <header className="w-full max-w-4xl mx-auto px-6 py-5 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="p-2 rounded-full border border-border bg-card hover:border-[#00B8FF]/60 transition-colors"
            aria-label="Back to Mavix"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <MavixLogo layout="horizontal" size="sm" variant="gradient" />
        </div>
        <ThemeToggle compact />
      </header>

      <main className="flex-1 flex items-center justify-center px-4 pb-12">
        <Card className="w-full max-w-2xl bg-card border-border rounded-2xl shadow-2xl">
          <CardHeader className="text-center border-b border-border pb-5">
            <CardTitle className="text-2xl sm:text-3xl font-extrabold tracking-tight">
              Join <span className="mavix-gradient-text">Mavix</span>
            </CardTitle>
            <p className="text-sm text-muted-foreground">
              Connect. Share. Explore. Complete your details and choose at least two
              interests.
            </p>
          </CardHeader>

          <CardContent className="pt-6 space-y-5">
            {(errors.general || authError) && (
              <div className="rounded-xl bg-destructive/10 border border-destructive/30 px-4 py-3 text-destructive text-sm flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{errors.general || authError}</span>
              </div>
            )}

            <Button
              type="button"
              variant="outline"
              disabled={submitting || isAuthenticating}
              onClick={async () => {
                setErrors({});
                clearAuthError();
                const signedUser = await googlesignin();
                if (signedUser) {
                  router.push(signedUser.profileCompleted ? "/" : "/onboarding");
                }
              }}
              className="w-full h-11 rounded-full border-border hover:border-[#00B8FF]/60 font-semibold"
            >
              Continue with Google
            </Button>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="page-fullname">Full Name *</Label>
                  <Input
                    id="page-fullname"
                    value={formData.displayName}
                    onChange={(e) =>
                      setFormData((p) => ({ ...p, displayName: e.target.value }))
                    }
                    placeholder="Full name"
                    className="h-11 rounded-xl"
                  />
                  {errors.displayName && (
                    <p className="text-xs text-destructive">{errors.displayName}</p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="page-username">Unique Username *</Label>
                  <div className="relative">
                    <Input
                      id="page-username"
                      value={formData.username}
                      onChange={(e) =>
                        setFormData((p) => ({ ...p, username: e.target.value }))
                      }
                      placeholder="username"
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
                  {(errors.username || usernameStatus.message) && (
                    <p
                      className={`text-xs ${
                        errors.username || usernameStatus.available === false
                          ? "text-destructive"
                          : "text-emerald-500"
                      }`}
                    >
                      {errors.username || usernameStatus.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="page-email">Email Address *</Label>
                  <Input
                    id="page-email"
                    type="email"
                    value={formData.email}
                    onChange={(e) =>
                      setFormData((p) => ({ ...p, email: e.target.value }))
                    }
                    placeholder="you@example.com"
                    className="h-11 rounded-xl"
                  />
                  {errors.email && (
                    <p className="text-xs text-destructive">{errors.email}</p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="page-phone">Phone Number *</Label>
                  <Input
                    id="page-phone"
                    type="tel"
                    value={formData.phone}
                    onChange={(e) =>
                      setFormData((p) => ({ ...p, phone: e.target.value }))
                    }
                    placeholder="+91 9876543210 or +1..."
                    className="h-11 rounded-xl"
                  />
                  {errors.phone && (
                    <p className="text-xs text-destructive">{errors.phone}</p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="page-pass">Password *</Label>
                  <div className="relative">
                    <Input
                      id="page-pass"
                      type={showPassword ? "text" : "password"}
                      value={formData.password}
                      onChange={(e) =>
                        setFormData((p) => ({ ...p, password: e.target.value }))
                      }
                      placeholder="Min 6 characters"
                      className="h-11 rounded-xl pr-10"
                    />
                    <button
                      type="button"
                      aria-label="Toggle password visibility"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-3 text-muted-foreground"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                  {errors.password && (
                    <p className="text-xs text-destructive">{errors.password}</p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="page-confirm">Confirm Password *</Label>
                  <Input
                    id="page-confirm"
                    type={showPassword ? "text" : "password"}
                    value={formData.confirmPassword}
                    onChange={(e) =>
                      setFormData((p) => ({
                        ...p,
                        confirmPassword: e.target.value,
                      }))
                    }
                    placeholder="Confirm password"
                    className="h-11 rounded-xl"
                  />
                  {errors.confirmPassword && (
                    <p className="text-xs text-destructive">
                      {errors.confirmPassword}
                    </p>
                  )}
                </div>
              </div>

              <div className="pt-2 border-t border-border">
                <InterestsSelector
                  selected={interests}
                  onChange={setInterests}
                  minRequired={2}
                  error={errors.interests}
                />
              </div>

              <Button
                type="submit"
                disabled={submitting || isAuthenticating || interests.length < 2 || usernameStatus.available === false}
                className="w-full h-12 mavix-gradient-bg text-white font-semibold rounded-full border-0 text-base shadow-[0_6px_22px_rgba(0,184,255,0.28)]"
              >
                {submitting || isAuthenticating ? t("common.loading") : t("landing.createAccount")}
              </Button>
            </form>
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
