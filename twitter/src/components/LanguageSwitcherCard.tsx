"use client";

import React, { useState } from "react";
import {
  Globe,
  Mail,
  Smartphone,
  CheckCircle2,
  AlertCircle,
  ShieldCheck,
  X,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/context/AuthContext";
import axiosInstance from "@/lib/axios";
import {
  SUPPORTED_LANGUAGES,
  SupportedLanguageCode,
  applyVerifiedLanguage,
} from "@/lib/i18n";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/card";
import { Button } from "./ui/button";
import { Input } from "./ui/input";

interface LanguageSwitcherCardProps {
  onMissingPhoneAction?: () => void;
}

export default function LanguageSwitcherCard({
  onMissingPhoneAction,
}: LanguageSwitcherCardProps) {
  const { t } = useTranslation();
  const { user, setUser } = useAuth();

  const currentLang = (user?.preferredLanguage || "en") as SupportedLanguageCode;

  // Language OTP modal state
  const [pendingLang, setPendingLang] = useState<SupportedLanguageCode | null>(
    null
  );
  const [otpChannel, setOtpChannel] = useState<"email" | "sms">("sms");
  const [maskedTarget, setMaskedTarget] = useState("");
  const [otpInput, setOtpInput] = useState("");
  const [sendingLangOtp, setSendingLangOtp] = useState(false);
  const [verifyingLangOtp, setVerifyingLangOtp] = useState(false);

  // Mobile verification inline state (for unverified phones)
  const [showPhoneVerify, setShowPhoneVerify] = useState(false);
  const [phoneOtpSent, setPhoneOtpSent] = useState(false);
  const [phoneOtp, setPhoneOtp] = useState("");
  const [phoneBusy, setPhoneBusy] = useState(false);

  const [banner, setBanner] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  if (!user) return null;

  const initiateLanguageSwitch = async (langCode: SupportedLanguageCode) => {
    if (langCode === currentLang || sendingLangOtp) return;
    setBanner(null);

    const opt = SUPPORTED_LANGUAGES.find((l) => l.code === langCode);
    if (!opt) return;

    if (langCode !== "fr") {
      if (!user.phone) {
        setBanner({ type: "error", text: t("language.missingPhone") });
        return;
      }
      if (!user.phoneVerified) {
        setShowPhoneVerify(true);
        setBanner({ type: "error", text: t("language.unverifiedPhone") });
        return;
      }
    }

    try {
      setSendingLangOtp(true);
      const res = await axiosInstance.post<{
        sent: boolean;
        channel: "email" | "sms";
        maskedTarget: string;
        message: string;
      }>("/api/language/send-otp", { language: langCode });

      setPendingLang(langCode);
      setOtpChannel(res.data.channel);
      setMaskedTarget(
        res.data.maskedTarget ||
          (langCode === "fr" ? user.email : user.phone || "")
      );
      setOtpInput("");
    } catch (err: any) {
      const code = err?.response?.data?.code;
      if (code === "PHONE_UNVERIFIED") {
        setShowPhoneVerify(true);
      }
      setBanner({
        type: "error",
        text:
          err?.response?.data?.error ||
          err?.response?.data?.message ||
          "Failed to send verification OTP.",
      });
    } finally {
      setSendingLangOtp(false);
    }
  };

  const handleVerifyLanguageOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingLang || !otpInput.trim() || verifyingLangOtp) return;

    try {
      setVerifyingLangOtp(true);
      setBanner(null);
      const res = await axiosInstance.post<{
        verified: boolean;
        language: string;
        user: any;
      }>("/api/language/verify-otp", {
        language: pendingLang,
        otp: otpInput.trim(),
      });

      if (res.data?.verified) {
        applyVerifiedLanguage(res.data.language);
        if (res.data.user) {
          setUser(res.data.user);
        }
        setPendingLang(null);
        setOtpInput("");
        setBanner({
          type: "success",
          text: `Language updated to ${
            SUPPORTED_LANGUAGES.find((l) => l.code === res.data.language)
              ?.nativeLabel || res.data.language
          }.`,
        });
      }
    } catch (err: any) {
      setBanner({
        type: "error",
        text:
          err?.response?.data?.error ||
          err?.response?.data?.message ||
          "Invalid or expired OTP.",
      });
    } finally {
      setVerifyingLangOtp(false);
    }
  };

  const handleSendPhoneVerificationOtp = async () => {
    if (phoneBusy) return;
    try {
      setPhoneBusy(true);
      setBanner(null);
      await axiosInstance.post("/api/users/phone/send-otp");
      setPhoneOtpSent(true);
      setBanner({
        type: "success",
        text: `Mobile verification OTP sent to ${user.phone}.`,
      });
    } catch (err: any) {
      setBanner({
        type: "error",
        text:
          err?.response?.data?.error ||
          "Unable to send mobile verification OTP.",
      });
    } finally {
      setPhoneBusy(false);
    }
  };

  const handleVerifyPhoneOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!phoneOtp.trim() || phoneBusy) return;
    try {
      setPhoneBusy(true);
      setBanner(null);
      const res = await axiosInstance.post<{ verified: boolean; user: any }>(
        "/api/users/phone/verify-otp",
        { otp: phoneOtp.trim() }
      );
      if (res.data?.verified && res.data?.user) {
        setUser(res.data.user);
        setShowPhoneVerify(false);
        setPhoneOtpSent(false);
        setPhoneOtp("");
        setBanner({
          type: "success",
          text: "Mobile number verified! You can now switch languages using mobile OTP.",
        });
      }
    } catch (err: any) {
      setBanner({
        type: "error",
        text: err?.response?.data?.error || "Invalid or expired mobile OTP.",
      });
    } finally {
      setPhoneBusy(false);
    }
  };

  const pendingOption = SUPPORTED_LANGUAGES.find((l) => l.code === pendingLang);

  return (
    <Card className="bg-card border-border rounded-2xl">
      <CardHeader>
        <div className="flex items-center gap-2">
          <Globe className="h-5 w-5 text-[#00B8FF]" />
          <CardTitle>{t("language.title")}</CardTitle>
        </div>
        <CardDescription>{t("language.subtitle")}</CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="rounded-xl border border-border bg-muted/40 p-3.5 text-xs text-muted-foreground space-y-1.5">
          <p className="flex items-center gap-2">
            <Mail className="h-3.5 w-3.5 text-[#00B8FF] shrink-0" />
            <span>{t("language.frenchRule")}</span>
          </p>
          <p className="flex items-center gap-2">
            <Smartphone className="h-3.5 w-3.5 text-[#7047FF] shrink-0" />
            <span>{t("language.otherRule")}</span>
          </p>
        </div>

        {/* Contact Verification Status */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="rounded-xl border border-border bg-background/60 p-3 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-muted-foreground">{t("auth.emailAddress")}</p>
              <p className="font-semibold truncate">{user.email}</p>
            </div>
            <span className="px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-500 font-semibold shrink-0">
              {t("profile.verified")}
            </span>
          </div>

          <div className="rounded-xl border border-border bg-background/60 p-3 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-muted-foreground">{t("auth.phoneNumber")}</p>
              <p className="font-semibold truncate">
                {user.phone || "Not added"}
              </p>
            </div>
            {user.phone ? (
              user.phoneVerified ? (
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-500 font-semibold shrink-0">
                  {t("profile.verified")}
                </span>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setShowPhoneVerify((v) => !v)}
                  className="h-7 rounded-full text-xs border-[#00B8FF]/50 text-[#00B8FF]"
                >
                  {t("profile.verifyPhoneBtn")}
                </Button>
              )
            ) : onMissingPhoneAction ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={onMissingPhoneAction}
                className="h-7 rounded-full text-xs"
              >
                Add
              </Button>
            ) : (
              <span className="px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-500 font-semibold">
                Missing
              </span>
            )}
          </div>
        </div>

        {/* Inline Mobile Verification Flow */}
        {showPhoneVerify && user.phone && !user.phoneVerified && (
          <div className="rounded-xl border border-[#00B8FF]/35 bg-[#00B8FF]/5 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-sm font-bold flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[#00B8FF]" />
                {t("language.verifyMobileTitle")} ({user.phone})
              </p>
              <button
                type="button"
                onClick={() => setShowPhoneVerify(false)}
                className="text-muted-foreground hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {!phoneOtpSent ? (
              <Button
                type="button"
                size="sm"
                disabled={phoneBusy}
                onClick={handleSendPhoneVerificationOtp}
                className="mavix-gradient-bg text-white rounded-full border-0"
              >
                {phoneBusy ? t("common.loading") : t("language.sendMobileOtp")}
              </Button>
            ) : (
              <form onSubmit={handleVerifyPhoneOtp} className="flex gap-2">
                <Input
                  value={phoneOtp}
                  onChange={(e) => setPhoneOtp(e.target.value)}
                  placeholder={t("language.otpPlaceholder")}
                  maxLength={8}
                  className="h-10 rounded-xl"
                />
                <Button
                  type="submit"
                  size="sm"
                  disabled={phoneBusy || !phoneOtp.trim()}
                  className="mavix-gradient-bg text-white rounded-full border-0 px-4"
                >
                  {phoneBusy
                    ? t("common.loading")
                    : t("language.verifyMobileCode")}
                </Button>
              </form>
            )}
          </div>
        )}

        {banner && (
          <div
            className={`rounded-xl border px-3.5 py-2.5 text-sm flex items-center gap-2 ${
              banner.type === "success"
                ? "bg-emerald-500/10 border-emerald-500/35 text-emerald-500"
                : "bg-destructive/10 border-destructive/35 text-destructive"
            }`}
          >
            {banner.type === "success" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" />
            )}
            <span>{banner.text}</span>
          </div>
        )}

        {/* Language Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          {SUPPORTED_LANGUAGES.map((lang) => {
            const isActive = currentLang === lang.code;
            return (
              <button
                key={lang.code}
                type="button"
                disabled={sendingLangOtp || isActive}
                onClick={() => initiateLanguageSwitch(lang.code)}
                className={`rounded-xl border p-3 text-left transition-all cursor-pointer ${
                  isActive
                    ? "border-[#00B8FF] bg-[#00B8FF]/10 text-foreground"
                    : "border-border bg-background/60 hover:border-[#00B8FF]/50 hover:bg-accent"
                } disabled:cursor-default`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-bold text-sm">{lang.nativeLabel}</span>
                  {isActive && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#00B8FF] text-[#050B1A]">
                      {t("language.activeLabel")}
                    </span>
                  )}
                </div>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {lang.englishLabel} •{" "}
                  {lang.otpChannel === "email" ? "Email OTP" : "Mobile OTP"}
                </p>
              </button>
            );
          })}
        </div>

        {/* OTP Verification Modal */}
        {pendingLang && (
          <div className="fixed inset-0 z-[70] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
            <Card className="w-full max-w-md bg-card border-border text-card-foreground rounded-2xl shadow-2xl">
              <CardHeader className="relative">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => {
                    setPendingLang(null);
                    setOtpInput("");
                  }}
                  className="absolute right-4 top-4 rounded-full"
                >
                  <X className="h-4 w-4" />
                </Button>
                <CardTitle className="text-lg font-extrabold">
                  {t("language.verifyTitle")}
                </CardTitle>
                <CardDescription>
                  {otpChannel === "email"
                    ? t("language.emailOtpPrompt", {
                        target: maskedTarget,
                        language: pendingOption?.nativeLabel || pendingLang,
                      })
                    : t("language.smsOtpPrompt", {
                        target: maskedTarget,
                        language: pendingOption?.nativeLabel || pendingLang,
                      })}
                </CardDescription>
              </CardHeader>

              <CardContent>
                <form onSubmit={handleVerifyLanguageOtp} className="space-y-4">
                  <Input
                    value={otpInput}
                    onChange={(e) => setOtpInput(e.target.value)}
                    placeholder={t("language.otpPlaceholder")}
                    maxLength={8}
                    autoFocus
                    className="h-11 rounded-xl text-center font-mono tracking-widest text-lg"
                  />

                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        setPendingLang(null);
                        setOtpInput("");
                      }}
                      className="flex-1 rounded-full"
                    >
                      {t("common.cancel")}
                    </Button>
                    <Button
                      type="submit"
                      disabled={verifyingLangOtp || !otpInput.trim()}
                      className="flex-1 mavix-gradient-bg text-white rounded-full border-0 font-semibold"
                    >
                      {verifyingLangOtp
                        ? t("common.loading")
                        : t("language.verifyAndSwitch")}
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
