"use client";

import React, { useEffect, useState } from "react";
import { X, Eye, EyeOff, CheckCircle2, AlertCircle, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/context/AuthContext";
import axios from "@/lib/axios";
import {
  normalizeUsername,
  validateUsernameFormat,
  validatePhoneInput,
} from "@/lib/validation";

import LoadingSpinner from "./loading-spinner";
import InterestsSelector from "./InterestsSelector";
import { Button } from "./ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "./ui/card";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Separator } from "./ui/separator";
import { MavixLogo } from "./MavixLogo";

type AuthMode = "login" | "signup" | "forgot";

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialMode?: AuthMode;
}

export default function AuthModal({
  isOpen,
  onClose,
  initialMode = "login",
}: AuthModalProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const {
    login,
    signup,
    googlesignin,
    isAuthenticating,
    authError,
    clearAuthError,
    chromeChallenge,
  } = useAuth();

  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);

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
  const [infoMsg, setInfoMsg] = useState("");

  const [usernameStatus, setUsernameStatus] = useState<{
    checking: boolean;
    available: boolean | null;
    message?: string;
  }>({ checking: false, available: null });

  useEffect(() => {
    if (isOpen) {
      setMode(initialMode);
      setErrors({});
      setInfoMsg("");
      clearAuthError();
    }
  }, [initialMode, isOpen]);

  useEffect(() => {
    if (chromeChallenge && isOpen) {
      onClose();
    }
  }, [chromeChallenge, isOpen, onClose]);

  // Debounced live username availability check during signup
  useEffect(() => {
    if (!isOpen || mode !== "signup") return;
    const raw = formData.username;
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
        const res = await axios.get<{
          valid: boolean;
          available: boolean;
          error?: string;
        }>("/api/users/check-username", {
          params: { username: fmt.normalized },
        });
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
        if (!cancelled) {
          setUsernameStatus({ checking: false, available: null });
        }
      }
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [formData.username, mode, isOpen]);

  if (!isOpen) return null;

  const validateForm = () => {
    const newErrors: Record<string, string> = {};

    const email = formData.email.trim();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      newErrors.email = t("auth.invalidEmail");
    }

    if (mode !== "forgot") {
      if (!formData.password) {
        newErrors.password = t("auth.passwordRequired");
      } else if (mode === "signup" && formData.password.length < 6) {
        newErrors.password = t("auth.passwordMin");
      }
    }

    if (mode === "signup") {
      if (formData.displayName.trim().length < 2) {
        newErrors.displayName = t("auth.fullNameMin");
      }

      const uCheck = validateUsernameFormat(formData.username);
      if (!uCheck.valid) {
        newErrors.username = uCheck.error || "Invalid username";
      } else if (usernameStatus.available === false) {
        newErrors.username = usernameStatus.message || "Username is already taken";
      }

      const pCheck = validatePhoneInput(formData.phone);
      if (!pCheck.valid) {
        newErrors.phone = pCheck.error || "Invalid phone number";
      }

      if (formData.confirmPassword !== formData.password) {
        newErrors.confirmPassword = t("auth.passwordsMismatch");
      }

      if (interests.length < 2) {
        newErrors.interests = t("auth.selectTwoInterests");
      }
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateForm() || isAuthenticating || submitting) return;

    setErrors({});
    setInfoMsg("");
    clearAuthError();
    try {
      setSubmitting(true);

      if (mode === "login") {
        await login(formData.email, formData.password);
        onClose();
        return;
      }

      if (mode === "signup") {
        const phoneNormalized = validatePhoneInput(formData.phone).normalized;
        await signup({
          email: formData.email.trim(),
          password: formData.password,
          username: normalizeUsername(formData.username),
          displayName: formData.displayName.trim(),
          phone: phoneNormalized,
          interests,
        });
        onClose();
        router.push("/");
        return;
      }

      if (mode === "forgot") {
        onClose();
        router.push("/forgot-password");
      }
    } catch (err: any) {
      setErrors({
        general:
          err?.response?.data?.message ||
          err?.response?.data?.error ||
          err?.message ||
          "Something went wrong",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleInputChange = (field: string, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    if (errors[field] || errors.general) {
      setErrors((prev) => ({ ...prev, [field]: "", general: "" }));
    }
    if (authError) {
      clearAuthError();
    }
  };

  const canSubmitSignup =
    mode !== "signup" ||
    (formData.displayName.trim().length >= 2 &&
      formData.username.trim().length >= 3 &&
      usernameStatus.available !== false &&
      formData.email.trim().length > 0 &&
      formData.phone.trim().length >= 7 &&
      formData.password.length >= 6 &&
      formData.confirmPassword === formData.password &&
      interests.length >= 2);

  return (
    <div className="fixed inset-0 bg-black/75 backdrop-blur-sm flex items-center justify-center z-50 p-3 sm:p-4">
      <Card
        className={`w-full ${
          mode === "signup" ? "max-w-2xl" : "max-w-md"
        } bg-card border-border text-card-foreground shadow-2xl rounded-2xl max-h-[92vh] overflow-y-auto`}
      >
        <CardHeader className="relative pb-4">
          <Button
            variant="ghost"
            size="icon"
            aria-label="Close authentication modal"
            className="absolute right-4 top-4 rounded-full hover:bg-accent"
            onClick={onClose}
          >
            <X className="h-5 w-5" />
          </Button>

          <div className="text-center flex flex-col items-center">
            <MavixLogo
              layout="vertical"
              size="md"
              variant="gradient"
              className="mb-3"
            />
            <CardTitle className="text-2xl font-extrabold tracking-tight">
              {mode === "login" && t("auth.signInTitle")}
              {mode === "signup" && t("auth.signUpTitle")}
              {mode === "forgot" && t("forgotPassword.title")}
            </CardTitle>
            <p className="text-xs text-muted-foreground mt-1">
              {t("brand.tagline")}
            </p>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {(errors.general || authError) && (
            <div className="rounded-xl bg-destructive/10 border border-destructive/30 px-3.5 py-2.5 text-destructive text-sm flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{errors.general || authError}</span>
            </div>
          )}

          {infoMsg && (
            <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-3.5 py-2.5 text-emerald-500 text-sm flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{infoMsg}</span>
            </div>
          )}

          {mode !== "forgot" && (
            <>
              <Button
                type="button"
                variant="outline"
                disabled={isAuthenticating || submitting}
                onClick={async () => {
                  setErrors({});
                  setInfoMsg("");
                  clearAuthError();
                  const res = await googlesignin();
                  if (res) onClose();
                }}
                className="w-full h-11 rounded-full border-border hover:border-[#00B8FF]/60 font-semibold"
              >
                Continue with Google
              </Button>
              <div className="relative py-1">
                <div className="absolute inset-0 flex items-center">
                  <span className="w-full border-t border-border" />
                </div>
                <div className="relative flex justify-center text-xs uppercase">
                  <span className="bg-card px-3 text-muted-foreground font-medium">
                    or
                  </span>
                </div>
              </div>
            </>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "signup" ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1">
                  <Label htmlFor="signup-fullname">Full Name *</Label>
                  <Input
                    id="signup-fullname"
                    placeholder="e.g. Ananya Sharma"
                    value={formData.displayName}
                    onChange={(e) =>
                      handleInputChange("displayName", e.target.value)
                    }
                    className="h-10 rounded-xl"
                  />
                  {errors.displayName && (
                    <p className="text-xs text-destructive">{errors.displayName}</p>
                  )}
                </div>

                <div className="space-y-1">
                  <Label htmlFor="signup-username">Unique Username *</Label>
                  <div className="relative">
                    <Input
                      id="signup-username"
                      placeholder="e.g. ananya_dev"
                      value={formData.username}
                      onChange={(e) =>
                        handleInputChange("username", e.target.value)
                      }
                      className="h-10 rounded-xl pr-8"
                    />
                    {usernameStatus.checking && (
                      <Loader2 className="h-4 w-4 animate-spin text-muted-foreground absolute right-2.5 top-3" />
                    )}
                    {!usernameStatus.checking && usernameStatus.available === true && (
                      <CheckCircle2 className="h-4 w-4 text-emerald-500 absolute right-2.5 top-3" />
                    )}
                    {!usernameStatus.checking && usernameStatus.available === false && (
                      <AlertCircle className="h-4 w-4 text-destructive absolute right-2.5 top-3" />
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

                <div className="space-y-1">
                  <Label htmlFor="signup-email">Email Address *</Label>
                  <Input
                    id="signup-email"
                    type="email"
                    placeholder="you@example.com"
                    value={formData.email}
                    onChange={(e) => handleInputChange("email", e.target.value)}
                    className="h-10 rounded-xl"
                  />
                  {errors.email && (
                    <p className="text-xs text-destructive">{errors.email}</p>
                  )}
                </div>

                <div className="space-y-1">
                  <Label htmlFor="signup-phone">Phone Number *</Label>
                  <Input
                    id="signup-phone"
                    type="tel"
                    placeholder="+91 9876543210 or +1..."
                    value={formData.phone}
                    onChange={(e) => handleInputChange("phone", e.target.value)}
                    className="h-10 rounded-xl"
                  />
                  {errors.phone ? (
                    <p className="text-xs text-destructive">{errors.phone}</p>
                  ) : (
                    <p className="text-[11px] text-muted-foreground">
                      Supports 10-digit Indian or +country code
                    </p>
                  )}
                </div>

                <div className="space-y-1">
                  <Label htmlFor="signup-password">Password *</Label>
                  <div className="relative">
                    <Input
                      id="signup-password"
                      type={showPassword ? "text" : "password"}
                      placeholder="Min 6 characters"
                      value={formData.password}
                      onChange={(e) =>
                        handleInputChange("password", e.target.value)
                      }
                      className="h-10 rounded-xl pr-9"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      aria-label="Toggle password visibility"
                      className="absolute right-1 top-1/2 -translate-y-1/2 rounded-full"
                      onClick={() => setShowPassword(!showPassword)}
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4 text-muted-foreground" />
                      ) : (
                        <Eye className="h-4 w-4 text-muted-foreground" />
                      )}
                    </Button>
                  </div>
                  {errors.password && (
                    <p className="text-xs text-destructive">{errors.password}</p>
                  )}
                </div>

                <div className="space-y-1">
                  <Label htmlFor="signup-confirm">Confirm Password *</Label>
                  <div className="relative">
                    <Input
                      id="signup-confirm"
                      type={showConfirmPassword ? "text" : "password"}
                      placeholder="Re-enter password"
                      value={formData.confirmPassword}
                      onChange={(e) =>
                        handleInputChange("confirmPassword", e.target.value)
                      }
                      className="h-10 rounded-xl pr-9"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      aria-label="Toggle confirm password visibility"
                      className="absolute right-1 top-1/2 -translate-y-1/2 rounded-full"
                      onClick={() =>
                        setShowConfirmPassword(!showConfirmPassword)
                      }
                    >
                      {showConfirmPassword ? (
                        <EyeOff className="h-4 w-4 text-muted-foreground" />
                      ) : (
                        <Eye className="h-4 w-4 text-muted-foreground" />
                      )}
                    </Button>
                  </div>
                  {errors.confirmPassword && (
                    <p className="text-xs text-destructive">
                      {errors.confirmPassword}
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <>
                <div className="space-y-1">
                  <Input
                    type="email"
                    placeholder="Email"
                    value={formData.email}
                    onChange={(e) => handleInputChange("email", e.target.value)}
                    className="h-11 rounded-xl"
                  />
                  {errors.email && (
                    <p className="text-xs text-destructive mt-1">{errors.email}</p>
                  )}
                </div>

                {mode !== "forgot" && (
                  <div className="space-y-1">
                    <div className="relative">
                      <Input
                        type={showPassword ? "text" : "password"}
                        placeholder="Password"
                        value={formData.password}
                        onChange={(e) =>
                          handleInputChange("password", e.target.value)
                        }
                        className="h-11 rounded-xl pr-10"
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="absolute right-1 top-1/2 -translate-y-1/2 rounded-full"
                        onClick={() => setShowPassword(!showPassword)}
                      >
                        {showPassword ? (
                          <EyeOff className="h-4 w-4 text-muted-foreground" />
                        ) : (
                          <Eye className="h-4 w-4 text-muted-foreground" />
                        )}
                      </Button>
                    </div>
                    {errors.password && (
                      <p className="text-xs text-destructive mt-1">
                        {errors.password}
                      </p>
                    )}
                  </div>
                )}
              </>
            )}

            {mode === "signup" && (
              <div className="pt-2 border-t border-border">
                <InterestsSelector
                  selected={interests}
                  onChange={(next) => {
                    setInterests(next);
                    if (errors.interests) {
                      setErrors((prev) => ({ ...prev, interests: "" }));
                    }
                  }}
                  minRequired={2}
                  error={errors.interests}
                />
              </div>
            )}

            {mode === "login" && (
              <div className="text-right">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    router.push("/forgot-password");
                  }}
                  className="text-sm text-[#00B8FF] hover:text-[#7047FF] hover:underline font-medium cursor-pointer"
                >
                  {t("landing.forgotPassword")}
                </button>
              </div>
            )}

            <Button
              type="submit"
              disabled={isAuthenticating || submitting || (mode === "signup" && !canSubmitSignup)}
              className="w-full h-11 mavix-gradient-bg text-white font-semibold rounded-full shadow-[0_6px_20px_rgba(0,184,255,0.28)] border-0"
            >
              {isAuthenticating || submitting ? (
                <LoadingSpinner size="sm" />
              ) : mode === "signup" ? (
                t("auth.createMavixAccount")
              ) : mode === "forgot" ? (
                t("forgotPassword.title")
              ) : (
                t("auth.signIn")
              )}
            </Button>
          </form>

          <Separator />

          <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
            {mode !== "forgot" ? (
              <div className="w-full text-center">
                {mode === "login" ? "No account?" : "Already have an account?"}
                <Button
                  type="button"
                  variant="link"
                  className="text-[#00B8FF] hover:text-[#7047FF] font-semibold"
                  onClick={() => {
                    setErrors({});
                    setInfoMsg("");
                    setMode(mode === "login" ? "signup" : "login");
                  }}
                >
                  {mode === "login" ? "Sign up" : "Sign in"}
                </Button>
              </div>
            ) : (
              <div className="w-full text-center">
                <Button
                  type="button"
                  variant="link"
                  className="text-[#00B8FF]"
                  onClick={() => setMode("login")}
                >
                  Back to Sign In
                </Button>
              </div>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
