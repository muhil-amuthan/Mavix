"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  KeyRound,
  ShieldCheck,
  Sparkles,
  Copy,
  Check,
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { MavixLogo } from "@/components/MavixLogo";
import ThemeToggle from "@/components/ThemeToggle";
import axiosInstance from "@/lib/axios";

type Step = "request" | "verify" | "reset" | "done";

export default function ForgotPasswordPage() {
  const { t } = useTranslation();

  const [step, setStep] = useState<Step>("request");
  const [identifier, setIdentifier] = useState("");
  const [otp, setOtp] = useState("");
  const [resetToken, setResetToken] = useState("");

  // Letters-only password generator state
  const [generatedPassword, setGeneratedPassword] = useState("");
  const [copied, setCopied] = useState(false);
  const [generating, setGenerating] = useState(false);

  // New password form state
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [infoMsg, setInfoMsg] = useState("");

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = identifier.trim();
    if (!trimmed || submitting) return;

    try {
      setSubmitting(true);
      setErrorMsg("");
      setInfoMsg("");

      const res = await axiosInstance.post<{
        requested: boolean;
        message: string;
      }>("/api/auth/forgot-password/request", { identifier: trimmed });

      setInfoMsg(res.data.message);
      setStep("verify");
    } catch (err: any) {
      const serverMsg =
        err?.response?.data?.message ||
        err?.response?.data?.error ||
        err?.message ||
        "Unable to process password reset request.";
      setErrorMsg(serverMsg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otp.trim() || submitting) return;

    try {
      setSubmitting(true);
      setErrorMsg("");
      setInfoMsg("");

      const res = await axiosInstance.post<{
        verified: boolean;
        resetToken: string;
        message: string;
      }>("/api/auth/forgot-password/verify-otp", {
        identifier: identifier.trim(),
        otp: otp.trim(),
      });

      if (res.data?.verified && res.data?.resetToken) {
        setResetToken(res.data.resetToken);
        setInfoMsg(res.data.message);
        setStep("reset");
      }
    } catch (err: any) {
      setErrorMsg(
        err?.response?.data?.message ||
          err?.response?.data?.error ||
          "Invalid or expired verification code."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleGeneratePassword = async () => {
    if (generating) return;
    try {
      setGenerating(true);
      setCopied(false);
      setErrorMsg("");
      const res = await axiosInstance.post<{ password: string }>(
        "/api/auth/password-generator",
        { length: 14 }
      );
      if (res.data?.password) {
        setGeneratedPassword(res.data.password);
      }
    } catch (err: any) {
      setErrorMsg(
        err?.response?.data?.error || "Failed to generate password."
      );
    } finally {
      setGenerating(false);
    }
  };

  const handleCopyGenerated = async () => {
    if (!generatedPassword) return;
    try {
      await navigator.clipboard.writeText(generatedPassword);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard fallback handled smoothly
    }
  };

  const handleUseGenerated = () => {
    if (!generatedPassword) return;
    setNewPassword(generatedPassword);
    setConfirmPassword(generatedPassword);
    setShowPassword(true);
  };

  const handleCompleteReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    if (newPassword.length < 6) {
      setErrorMsg(t("auth.passwordMin"));
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg(t("auth.passwordsMismatch"));
      return;
    }

    try {
      setSubmitting(true);
      setErrorMsg("");
      setInfoMsg("");

      const res = await axiosInstance.post<{
        reset: boolean;
        message: string;
      }>("/api/auth/forgot-password/reset", {
        resetToken,
        newPassword,
      });

      if (res.data?.reset) {
        setStep("done");
      }
    } catch (err: any) {
      setErrorMsg(
        err?.response?.data?.message ||
          err?.response?.data?.error ||
          "Unable to reset password."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative min-h-screen bg-background text-foreground flex flex-col items-center justify-center p-4 overflow-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 mavix-horizon-glow"
      />

      <div className="absolute top-5 right-5 z-20">
        <ThemeToggle />
      </div>

      <Card className="relative z-10 w-full max-w-lg bg-card/90 backdrop-blur-xl border-border shadow-2xl rounded-2xl">
        <CardHeader className="text-center space-y-3">
          <div className="flex justify-center">
            <MavixLogo
              layout="vertical"
              size="lg"
              variant="gradient"
              tagline="primary"
            />
          </div>
          <CardTitle className="text-2xl font-extrabold tracking-tight pt-2">
            {t("forgotPassword.title")}
          </CardTitle>
          <p className="text-sm text-muted-foreground">
            {t("forgotPassword.subtitle")}
          </p>
        </CardHeader>

        <CardContent className="space-y-4">
          {errorMsg && (
            <div className="rounded-xl bg-destructive/10 border border-destructive/30 px-3.5 py-2.5 text-destructive text-sm flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {infoMsg && (
            <div className="rounded-xl bg-[#00B8FF]/10 border border-[#00B8FF]/30 px-3.5 py-2.5 text-foreground text-sm flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-[#00B8FF] shrink-0" />
              <span>{infoMsg}</span>
            </div>
          )}

          {step === "request" && (
            <form onSubmit={handleRequestOtp} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="fp-identifier">
                  {t("forgotPassword.identifierLabel")}
                </Label>
                <Input
                  id="fp-identifier"
                  type="text"
                  placeholder={t("forgotPassword.identifierPlaceholder")}
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  className="h-12 rounded-xl"
                />
              </div>

              <Button
                type="submit"
                disabled={submitting || !identifier.trim()}
                className="w-full mavix-gradient-bg text-white font-semibold rounded-full h-12 shadow-[0_6px_22px_rgba(0,184,255,0.28)] border-0"
              >
                <KeyRound size={16} className="mr-2" />
                {submitting
                  ? t("forgotPassword.sendingOtp")
                  : t("forgotPassword.sendOtpBtn")}
              </Button>
            </form>
          )}

          {step === "verify" && (
            <form onSubmit={handleVerifyOtp} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="fp-otp">{t("forgotPassword.otpLabel")}</Label>
                <Input
                  id="fp-otp"
                  type="text"
                  maxLength={8}
                  placeholder={t("forgotPassword.otpPlaceholder")}
                  value={otp}
                  onChange={(e) => setOtp(e.target.value)}
                  autoFocus
                  className="h-12 rounded-xl text-center font-mono tracking-widest text-lg"
                />
              </div>

              <Button
                type="submit"
                disabled={submitting || !otp.trim()}
                className="w-full mavix-gradient-bg text-white font-semibold rounded-full h-12 border-0"
              >
                <ShieldCheck size={16} className="mr-2" />
                {submitting
                  ? t("forgotPassword.verifyingOtp")
                  : t("forgotPassword.verifyOtpBtn")}
              </Button>
            </form>
          )}

          {step === "reset" && (
            <div className="space-y-5">
              {/* Cryptographic Letters-Only Password Generator */}
              <div className="rounded-2xl border border-[#00B8FF]/30 bg-[#00B8FF]/5 p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-[#00B8FF]" />
                  <h3 className="text-sm font-bold">
                    {t("forgotPassword.generatorTitle")}
                  </h3>
                </div>
                <p className="text-xs text-muted-foreground">
                  {t("forgotPassword.generatorDesc")}
                </p>

                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handleGeneratePassword}
                    disabled={generating}
                    className="rounded-full border-[#00B8FF]/50 text-[#00B8FF]"
                  >
                    {generating
                      ? t("forgotPassword.generating")
                      : t("forgotPassword.generateBtn")}
                  </Button>

                  {generatedPassword && (
                    <>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={handleCopyGenerated}
                        className="rounded-full"
                      >
                        {copied ? (
                          <>
                            <Check className="h-3.5 w-3.5 mr-1 text-emerald-500" />
                            {t("forgotPassword.copied")}
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5 mr-1" />
                            {t("forgotPassword.copyBtn")}
                          </>
                        )}
                      </Button>

                      <Button
                        type="button"
                        size="sm"
                        onClick={handleUseGenerated}
                        className="rounded-full mavix-gradient-bg text-white border-0"
                      >
                        {t("forgotPassword.usePasswordBtn")}
                      </Button>
                    </>
                  )}
                </div>

                {generatedPassword && (
                  <div className="rounded-xl bg-background border border-border px-3 py-2 font-mono text-sm tracking-wider select-all text-center font-bold text-[#00B8FF]">
                    {generatedPassword}
                  </div>
                )}
              </div>

              <form onSubmit={handleCompleteReset} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="fp-new-pass">
                    {t("forgotPassword.newPasswordLabel")}
                  </Label>
                  <div className="relative">
                    <Input
                      id="fp-new-pass"
                      type={showPassword ? "text" : "password"}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="h-11 rounded-xl pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-3 top-3 text-muted-foreground"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="fp-confirm-pass">
                    {t("forgotPassword.confirmNewPasswordLabel")}
                  </Label>
                  <Input
                    id="fp-confirm-pass"
                    type={showPassword ? "text" : "password"}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="h-11 rounded-xl"
                  />
                </div>

                <Button
                  type="submit"
                  disabled={submitting || !newPassword || !confirmPassword}
                  className="w-full mavix-gradient-bg text-white font-semibold rounded-full h-12 border-0"
                >
                  {submitting
                    ? t("forgotPassword.updating")
                    : t("forgotPassword.resetPasswordBtn")}
                </Button>
              </form>
            </div>
          )}

          {step === "done" && (
            <div className="text-center space-y-4 py-2">
              <CheckCircle2 className="h-12 w-12 text-emerald-500 mx-auto" />
              <h3 className="text-lg font-extrabold">
                {t("forgotPassword.successTitle")}
              </h3>
              <p className="text-sm text-muted-foreground">
                {t("forgotPassword.successDesc")}
              </p>
              <Link href="/" className="block">
                <Button className="w-full mavix-gradient-bg text-white rounded-full border-0 h-11 font-semibold">
                  {t("forgotPassword.backToLogin")}
                </Button>
              </Link>
            </div>
          )}

          <div className="pt-2 text-center">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-[#00B8FF] hover:text-[#7047FF] transition-colors"
            >
              <ArrowLeft className="h-4 w-4" />
              {t("nav.backToMavix")}
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
