"use client";

import React, { useState } from "react";
import {
  Home,
  Search,
  Bell,
  Mail,
  Bookmark,
  User,
  MoreHorizontal,
  Settings,
  LogOut,
  Globe,
  Feather,
  ShieldAlert,
  Info,
  Crown,
} from "lucide-react";
import Link from "next/link";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../ui/dropdown-menu";

import { Button } from "../ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "../ui/avatar";
import { MavixIcon, MavixLogo } from "../MavixLogo";
import ThemeToggle from "../ThemeToggle";
import UserBadge from "../UserBadge";

import { useAuth } from "@/context/AuthContext";
import { useTranslation } from "react-i18next";
import {
  SUPPORTED_LANGUAGES,
  SupportedLanguageCode,
  applyVerifiedLanguage,
} from "@/lib/i18n";
import axios from "@/lib/axios";

interface SidebarProps {
  currentPage?: string;
  onNavigate?: (page: string) => void;
  unreadNotifications?: number;
}

export default function Sidebar({
  currentPage = "home",
  onNavigate,
  unreadNotifications = 0,
}: SidebarProps) {
  const { user, setUser, logout } = useAuth();
  const { t } = useTranslation();

  const isAdmin = Boolean(user?.isAdmin || user?.role === "admin");
  const currentLang = (user?.preferredLanguage || "en") as SupportedLanguageCode;

  const [showOtp, setShowOtp] = useState(false);
  const [selectedLanguage, setSelectedLanguage] = useState<SupportedLanguageCode | "">("");
  const [otpChannel, setOtpChannel] = useState<"email" | "sms">("sms");
  const [maskedTarget, setMaskedTarget] = useState("");
  const [otp, setOtp] = useState("");
  const [otpBusy, setOtpBusy] = useState(false);
  const [otpError, setOtpError] = useState("");

  /* VERIFIED LANGUAGE OTP FLOW (French -> Email OTP, All others -> Mobile OTP) */
  const changeLanguage = async (lang: SupportedLanguageCode) => {
    if (lang === currentLang) return;
    setOtpError("");

    try {
      setOtpBusy(true);
      const res = await axios.post<{
        channel: "email" | "sms";
        maskedTarget: string;
      }>("/api/language/send-otp", {
        language: lang,
      });

      setSelectedLanguage(lang);
      setOtpChannel(res.data.channel);
      setMaskedTarget(res.data.maskedTarget || "");
      setOtp("");
      setShowOtp(true);
    } catch (error: any) {
      const msg =
        error?.response?.data?.error ||
        error?.response?.data?.message ||
        "Unable to initiate language verification.";
      alert(msg);
      if (
        error?.response?.data?.code === "PHONE_MISSING" ||
        error?.response?.data?.code === "PHONE_UNVERIFIED"
      ) {
        onNavigate?.("settings");
      }
    } finally {
      setOtpBusy(false);
    }
  };

  const verifyOtp = async () => {
    if (!selectedLanguage || !otp.trim() || otpBusy) return;
    try {
      setOtpBusy(true);
      setOtpError("");
      const res = await axios.post<{
        verified?: boolean;
        message?: string;
        language: string;
        user?: any;
      }>("/api/language/verify-otp", {
        language: selectedLanguage,
        otp: otp.trim(),
      });

      if (res?.data?.verified || res?.data?.message === "OTP verified") {
        applyVerifiedLanguage(res.data.language || selectedLanguage);
        if (res.data.user) {
          setUser(res.data.user);
        }
        setShowOtp(false);
        setOtp("");
      }
    } catch (err: any) {
      setOtpError(
        err?.response?.data?.error ||
          err?.response?.data?.message ||
          "Invalid or expired OTP"
      );
    } finally {
      setOtpBusy(false);
    }
  };

  /* NAVIGATION */
  const navigation = [
    { name: t("nav.home"), icon: Home, page: "home" },
    { name: t("nav.explore"), icon: Search, page: "explore" },
    { name: t("nav.notifications"), icon: Bell, page: "notifications", badge: true },
    { name: t("nav.messages"), icon: Mail, page: "messages" },
    { name: t("nav.bookmarks"), icon: Bookmark, page: "bookmarks" },
    { name: t("nav.profile"), icon: User, page: "profile" },
    { name: t("nav.settings"), icon: Settings, page: "settings" },
  ];

  const selectedLangObj = SUPPORTED_LANGUAGES.find(
    (l) => l.code === selectedLanguage
  );

  return (
    <div className="sticky top-0 flex flex-col h-screen w-full bg-sidebar text-sidebar-foreground">
      {/* BRAND LOGO + THEME TOGGLE */}
      <div className="p-3 lg:px-4 lg:py-4 flex items-center justify-center lg:justify-between gap-2">
        <button
          type="button"
          onClick={() => onNavigate?.("home")}
          className="cursor-pointer focus:outline-none"
          aria-label="Mavix Home"
        >
          <span className="hidden lg:inline-flex">
            <MavixLogo layout="horizontal" size="sm" variant="gradient" />
          </span>
          <span className="lg:hidden inline-flex">
            <MavixIcon size="md" variant="gradient" />
          </span>
        </button>

        <div className="hidden lg:block">
          <ThemeToggle compact />
        </div>
      </div>

      {/* NAVIGATION */}
      <nav className="flex-1 px-2 overflow-y-auto">
        <ul className="space-y-1.5">
          {navigation.map((item) => {
            const Icon = item.icon;
            const isActive = currentPage === item.page;

            return (
              <li key={item.page}>
                <Button
                  variant="ghost"
                  className={`w-full justify-center lg:justify-start text-lg py-6 px-3 lg:px-4 rounded-full transition-colors ${
                    isActive
                      ? "font-bold text-[#00B8FF] bg-[#00B8FF]/10 hover:bg-[#00B8FF]/15"
                      : "font-medium text-foreground hover:bg-accent hover:text-[#00B8FF]"
                  }`}
                  onClick={() => onNavigate?.(item.page)}
                >
                  <div className="relative flex items-center lg:mr-4">
                    <Icon className="h-6 w-6" />
                    {item.badge && unreadNotifications > 0 && (
                      <span className="lg:hidden absolute -top-1.5 -right-2 bg-[#00B8FF] text-[#050B1A] font-bold text-[10px] rounded-full h-4 min-w-4 px-1 flex items-center justify-center">
                        {unreadNotifications > 99 ? "99+" : unreadNotifications}
                      </span>
                    )}
                  </div>

                  <span className="hidden lg:inline truncate">{item.name}</span>

                  {item.badge && unreadNotifications > 0 && (
                    <span className="hidden lg:flex ml-auto bg-[#00B8FF] text-[#050B1A] font-bold text-xs rounded-full h-5 min-w-5 px-1.5 items-center justify-center">
                      {unreadNotifications > 99 ? "99+" : unreadNotifications}
                    </span>
                  )}
                </Button>
              </li>
            );
          })}

          <li>
            <Link
              href="/subscription"
              className="flex items-center justify-center lg:justify-start text-lg py-3.5 px-3 lg:px-4 rounded-full font-medium text-foreground hover:bg-accent hover:text-[#00B8FF] transition-colors"
            >
              <Crown className="h-6 w-6 lg:mr-4 text-amber-400" />
              <span className="hidden lg:inline">{t("nav.premium")}</span>
            </Link>
          </li>

          <li>
            <Link
              href="/about"
              className="flex items-center justify-center lg:justify-start text-lg py-3.5 px-3 lg:px-4 rounded-full font-medium text-foreground hover:bg-accent hover:text-[#00B8FF] transition-colors"
            >
              <Info className="h-6 w-6 lg:mr-4" />
              <span className="hidden lg:inline">{t("nav.about")}</span>
            </Link>
          </li>

          {isAdmin && (
            <li>
              <Link
                href="/admin"
                className="flex items-center justify-center lg:justify-start text-lg py-3.5 px-3 lg:px-4 rounded-full font-semibold text-[#7047FF] hover:bg-[#7047FF]/10 transition-colors"
              >
                <ShieldAlert className="h-6 w-6 lg:mr-4" />
                <span className="hidden lg:inline">{t("nav.admin")}</span>
              </Link>
            </li>
          )}
        </ul>

        {/* POST BUTTON */}
        <div className="mt-6 px-1 lg:px-2">
          <Button
            onClick={() => onNavigate?.("home")}
            className="w-full mavix-gradient-bg text-white font-bold py-3 h-12 rounded-full text-base shadow-[0_6px_22px_rgba(0,184,255,0.28)] border-0"
          >
            <Feather className="h-5 w-5 lg:hidden" />
            <span className="hidden lg:inline">{t("nav.post")}</span>
          </Button>
        </div>

        {/* TABLET COMPACT THEME TOGGLE */}
        <div className="mt-4 flex justify-center lg:hidden">
          <ThemeToggle compact />
        </div>

        {/* QUICK LANGUAGE SWITCHER */}
        <div className="hidden lg:block mt-6 px-4 text-muted-foreground text-sm">
          <div className="flex items-center mb-2 font-medium text-foreground/80">
            <Globe className="mr-2 h-4 w-4 text-[#00B8FF]" />
            {t("nav.language")}
          </div>

          <div className="grid grid-cols-2 gap-1.5 text-xs">
            {SUPPORTED_LANGUAGES.map((lang) => (
              <button
                key={lang.code}
                type="button"
                disabled={otpBusy}
                onClick={() => changeLanguage(lang.code)}
                className={`text-left cursor-pointer hover:text-[#00B8FF] transition-colors py-0.5 ${
                  currentLang === lang.code
                    ? "text-[#00B8FF] font-bold"
                    : ""
                }`}
              >
                {lang.nativeLabel}
              </button>
            ))}
          </div>
        </div>
      </nav>

      {/* USER MENU */}
      {user && (
        <div className="p-2 lg:p-4 border-t border-border">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                className="w-full justify-center lg:justify-start p-2 lg:p-3 rounded-full hover:bg-accent"
              >
                <Avatar className="h-10 w-10 lg:mr-3">
                  <AvatarImage src={user?.avatar} alt={user?.displayName} />
                  <AvatarFallback>
                    {user?.displayName?.[0] ?? "U"}
                  </AvatarFallback>
                </Avatar>

                <div className="hidden lg:block flex-1 text-left min-w-0">
                  <div className="flex items-center gap-1 text-foreground font-semibold truncate">
                    <span className="truncate">{user?.displayName}</span>
                    <UserBadge user={user} />
                  </div>
                  <div className="text-muted-foreground text-sm truncate">
                    @{user?.username}
                  </div>
                </div>

                <MoreHorizontal className="hidden lg:block h-5 w-5 text-muted-foreground" />
              </Button>
            </DropdownMenuTrigger>

            <DropdownMenuContent className="w-56 bg-popover border-border text-popover-foreground">
              <DropdownMenuItem
                className="hover:bg-accent cursor-pointer"
                onClick={() => onNavigate?.("settings")}
              >
                <Settings className="mr-2 h-4 w-4 text-[#00B8FF]" />
                {t("nav.settings")}
              </DropdownMenuItem>

              <DropdownMenuSeparator className="bg-border" />

              <DropdownMenuItem
                className="hover:bg-accent cursor-pointer text-destructive focus:text-destructive"
                onClick={logout}
              >
                <LogOut className="mr-2 h-4 w-4" />
                {t("nav.logout")} @{user?.username}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      )}

      {/* LANGUAGE VERIFICATION OTP MODAL */}
      {showOtp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="bg-card border border-border p-6 rounded-2xl w-full max-w-sm shadow-2xl space-y-3">
            <h2 className="text-foreground font-bold text-lg">
              {t("language.verifyTitle")}
            </h2>
            <p className="text-xs text-muted-foreground">
              {otpChannel === "email"
                ? t("language.emailOtpPrompt", {
                    target: maskedTarget,
                    language: selectedLangObj?.nativeLabel || selectedLanguage,
                  })
                : t("language.smsOtpPrompt", {
                    target: maskedTarget,
                    language: selectedLangObj?.nativeLabel || selectedLanguage,
                  })}
            </p>

            {otpError && (
              <p className="text-xs text-destructive font-medium">{otpError}</p>
            )}

            <input
              value={otp}
              onChange={(e) => setOtp(e.target.value)}
              className="w-full p-2.5 bg-background border border-input rounded-xl text-foreground text-center font-mono tracking-widest focus:outline-none focus:border-[#00B8FF]"
              placeholder={t("language.otpPlaceholder")}
              maxLength={8}
            />

            <div className="flex gap-2 pt-1">
              <Button
                variant="outline"
                className="flex-1 rounded-full"
                onClick={() => {
                  setShowOtp(false);
                  setOtp("");
                  setOtpError("");
                }}
              >
                {t("common.cancel")}
              </Button>
              <Button
                disabled={otpBusy || !otp.trim()}
                className="flex-1 mavix-gradient-bg text-white rounded-full border-0"
                onClick={verifyOtp}
              >
                {otpBusy ? t("common.loading") : t("language.verifyAndSwitch")}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
