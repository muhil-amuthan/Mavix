"use client";

import React, { useState } from "react";
import { ShieldCheck, Mail, AlertCircle, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/context/AuthContext";
import { Card, CardContent, CardHeader, CardTitle } from "./ui/card";
import { Input } from "./ui/input";
import { Button } from "./ui/button";

export default function ChromeOtpModal() {
  const { t } = useTranslation();
  const {
    chromeChallenge,
    verifyChromeLoginOtp,
    resendChromeLoginOtp,
    cancelChromeLoginChallenge,
  } = useAuth();

  const [otp, setOtp] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");

  if (!chromeChallenge) return null;

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otp.trim() || submitting) return;
    try {
      setSubmitting(true);
      setError("");
      setInfo("");
      await verifyChromeLoginOtp(otp.trim());
      setOtp("");
    } catch (err: any) {
      setError(err?.message || "Invalid or expired OTP");
    } finally {
      setSubmitting(false);
    }
  };

  const handleResend = async () => {
    if (resending) return;
    try {
      setResending(true);
      setError("");
      await resendChromeLoginOtp();
      setInfo("A new 6-digit verification code was sent to your email.");
    } catch (err: any) {
      setError(err?.message || "Unable to resend OTP yet");
    } finally {
      setResending(false);
    }
  };

  const handleCancel = async () => {
    setOtp("");
    setError("");
    setInfo("");
    await cancelChromeLoginChallenge();
  };

  return (
    <div className="fixed inset-0 z-[80] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <Card className="w-full max-w-md bg-card border-border text-card-foreground rounded-2xl shadow-2xl">
        <CardHeader className="relative pb-3">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={handleCancel}
            aria-label={t("common.close")}
            className="absolute right-4 top-4 rounded-full"
          >
            <X className="h-4 w-4" />
          </Button>
          <div className="flex items-center gap-2 text-[#00B8FF] text-xs font-semibold uppercase tracking-wider mb-1">
            <ShieldCheck className="h-4 w-4" />
            <span>{chromeChallenge.environment?.browserDisplay || "Google Chrome"}</span>
          </div>
          <CardTitle className="text-xl font-extrabold">
            {t("auth.chromeOtpTitle")}
          </CardTitle>
          <p className="text-sm text-muted-foreground pt-1">
            {t("auth.chromeOtpDesc", { email: chromeChallenge.maskedEmail })}
          </p>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="flex items-center gap-2 rounded-xl bg-muted/50 border border-border px-3 py-2.5 text-xs text-muted-foreground">
            <Mail className="h-4 w-4 text-[#00B8FF] shrink-0" />
            <span>
              {chromeChallenge.environment?.os} •{" "}
              {chromeChallenge.environment?.deviceCategory}
            </span>
          </div>

          {error && (
            <div className="rounded-xl bg-destructive/10 border border-destructive/30 px-3.5 py-2.5 text-destructive text-sm flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {info && (
            <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-3.5 py-2.5 text-emerald-500 text-sm">
              {info}
            </div>
          )}

          <form onSubmit={handleVerify} className="space-y-3">
            <Input
              value={otp}
              onChange={(e) => setOtp(e.target.value)}
              placeholder={t("auth.chromeOtpInput")}
              maxLength={8}
              autoFocus
              className="h-11 rounded-xl tracking-widest text-center font-mono text-lg"
            />

            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={handleCancel}
                disabled={submitting}
                className="flex-1 rounded-full"
              >
                {t("auth.cancel")}
              </Button>
              <Button
                type="submit"
                disabled={submitting || !otp.trim()}
                className="flex-1 mavix-gradient-bg text-white rounded-full border-0 font-semibold"
              >
                {submitting ? t("common.loading") : t("auth.verifyAndSignIn")}
              </Button>
            </div>
          </form>

          <div className="text-center">
            <button
              type="button"
              onClick={handleResend}
              disabled={resending}
              className="text-xs font-semibold text-[#00B8FF] hover:underline cursor-pointer"
            >
              {resending ? t("common.loading") : t("auth.resendOtp")}
            </button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
