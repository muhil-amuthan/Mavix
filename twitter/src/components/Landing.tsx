"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, ShieldCheck, Zap, Globe, Crown, Sparkles } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "./ui/button";
import AuthModal from "./Authmodel";
import { MavixIcon, MavixLogo } from "./MavixLogo";
import ThemeToggle from "./ThemeToggle";
import { MobileSplashOverlay } from "./MavixSplash";
import { useAuth } from "@/context/AuthContext";
import Feed from "./Feed";
import { useRouter } from "next/navigation";
import axiosInstance from "@/lib/axios";
import {
  DEFAULT_SITE_CONTENT,
  SiteContentData,
} from "@/lib/siteContent";

function renderFeatureIcon(icon?: string) {
  switch (icon) {
    case "zap":
      return <Zap className="h-4 w-4 text-[#00B8FF] shrink-0" />;
    case "shield":
      return <ShieldCheck className="h-4 w-4 text-[#00B8FF] shrink-0" />;
    case "globe":
      return <Globe className="h-4 w-4 text-[#7047FF] shrink-0" />;
    case "crown":
      return <Crown className="h-4 w-4 text-[#7047FF] shrink-0" />;
    default:
      return <Sparkles className="h-4 w-4 text-[#00B8FF] shrink-0" />;
  }
}

export default function LandingPage() {
  const { t } = useTranslation();
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authMode, setAuthMode] = useState<"login" | "signup">("signup");
  const [siteContent, setSiteContent] =
    useState<SiteContentData>(DEFAULT_SITE_CONTENT);
  const { user, googlesignin, isAuthenticating, authError, clearAuthError } =
    useAuth();
  const router = useRouter();

  useEffect(() => {
    axiosInstance
      .get<SiteContentData>("/api/content")
      .then((res) => {
        if (res.data) {
          setSiteContent({ ...DEFAULT_SITE_CONTENT, ...res.data });
        }
      })
      .catch(() => {});
  }, []);

  const openAuthModal = (mode: "login" | "signup") => {
    setAuthMode(mode);
    setShowAuthModal(true);
  };

  if (user) {
    return <Feed />;
  }

  return (
    <div className="relative min-h-screen bg-background text-foreground flex flex-col justify-between overflow-hidden">
      <MobileSplashOverlay />

      {/* Top Navigation Strip */}
      <header className="relative z-20 w-full max-w-7xl mx-auto px-6 sm:px-10 pt-5 flex items-center justify-between">
        <MavixLogo layout="horizontal" size="sm" variant="gradient" />
        <div className="flex items-center gap-4">
          <Link
            href="/about"
            className="text-sm font-medium text-muted-foreground hover:text-[#00B8FF] transition-colors hidden sm:inline"
          >
            {t("landing.about")}
          </Link>
          <Link
            href="/subscription"
            className="text-sm font-medium text-muted-foreground hover:text-[#00B8FF] transition-colors hidden sm:inline"
          >
            {t("landing.plans")}
          </Link>
          <ThemeToggle />
        </div>
      </header>

      {/* Main Split Hero */}
      <div className="relative z-10 flex-1 w-full max-w-7xl mx-auto flex flex-col lg:flex-row items-center justify-center px-6 sm:px-10 py-8 lg:py-12 gap-10 lg:gap-16">
        {/* Left side — Auth Actions */}
        <div className="w-full max-w-md lg:flex-1 flex flex-col justify-center order-2 lg:order-1">
          <div className="space-y-8">
            <div className="space-y-3">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-[#00B8FF]/30 bg-[#00B8FF]/10 text-[#00B8FF] text-xs font-semibold tracking-wide">
                <span>{siteContent.secondaryTagline}</span>
              </div>

              <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight leading-[1.08] text-foreground">
                {siteContent.heroHeadline.includes(siteContent.brandName) ? (
                  <>
                    {siteContent.heroHeadline.split(siteContent.brandName)[0]}
                    <span className="mavix-gradient-text">
                      {siteContent.brandName}
                    </span>
                  </>
                ) : (
                  <span className="mavix-gradient-text">
                    {siteContent.heroHeadline}
                  </span>
                )}
              </h1>

              <p className="text-lg sm:text-xl font-semibold text-muted-foreground tracking-wide">
                {siteContent.primaryTagline}
              </p>
              <p className="text-sm text-muted-foreground leading-relaxed">
                {siteContent.heroDescription}
              </p>
            </div>

            <div className="space-y-3.5 max-w-sm">
              {authError && !showAuthModal && (
                <div className="rounded-xl bg-destructive/10 border border-destructive/30 px-3.5 py-2.5 text-destructive text-sm flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{authError}</span>
                </div>
              )}

              <Button
                variant="outline"
                disabled={isAuthenticating}
                className="w-full py-3 rounded-full border-border bg-card hover:bg-accent hover:border-[#00B8FF]/60 text-foreground font-semibold text-base h-12 shadow-sm transition-all"
                onClick={async () => {
                  clearAuthError();
                  const res = await googlesignin();
                  if (res && !res.profileCompleted) {
                    router.push("/onboarding");
                  }
                }}
              >
                <svg
                  className="h-5 w-5 mr-2 shrink-0"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                  />
                </svg>
                {t("landing.continueWithGoogle")}
              </Button>

              <div className="relative py-1">
                <div className="absolute inset-0 flex items-center">
                  <span className="w-full border-t border-border" />
                </div>
                <div className="relative flex justify-center text-xs uppercase">
                  <span className="bg-background px-3 text-muted-foreground font-medium">
                    {t("landing.or")}
                  </span>
                </div>
              </div>

              <Button
                className="w-full mavix-gradient-bg text-white font-semibold py-3 rounded-full text-base h-12 shadow-[0_8px_28px_rgba(0,184,255,0.28)] border-0 transition-all"
                onClick={() => openAuthModal("signup")}
              >
                {t("landing.createAccount")}
              </Button>
            </div>

            <div className="space-y-4 pt-2 max-w-sm">
              <p className="text-base font-bold text-foreground">
                {t("landing.alreadyHaveAccount")}
              </p>

              <Button
                variant="outline"
                className="w-full py-3 rounded-full border-border bg-card/50 hover:bg-accent hover:border-[#00B8FF]/60 text-[#00B8FF] font-semibold text-base h-12 transition-all"
                onClick={() => openAuthModal("login")}
              >
                {t("landing.logIn")}
              </Button>

              <div className="flex items-center justify-between text-sm">
                <button
                  type="button"
                  onClick={() => router.push("/forgot-password")}
                  className="text-[#00B8FF] hover:text-[#7047FF] font-medium transition-colors cursor-pointer"
                >
                  {t("landing.forgotPassword")}
                </button>
                <Link
                  href="/signup"
                  className="text-muted-foreground hover:text-foreground font-medium transition-colors"
                >
                  {t("landing.fullSignupPage")} →
                </Link>
              </div>
            </div>
          </div>
        </div>

        {/* Right side — Brand Horizon Showcase */}
        <div className="w-full max-w-md lg:max-w-lg lg:flex-1 order-1 lg:order-2 space-y-4">
          <div className="relative rounded-3xl border border-border bg-card/70 backdrop-blur-xl p-8 sm:p-12 flex flex-col items-center justify-center text-center overflow-hidden shadow-2xl">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 mavix-horizon-glow"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-24 left-1/2 -translate-x-1/2 h-40 w-[135%] rounded-[100%] border-t border-[#00B8FF]/45 shadow-[0_-12px_50px_rgba(0,184,255,0.28)]"
            />

            <div className="relative z-10 flex flex-col items-center gap-5 py-4 lg:py-8">
              <div className="relative">
                <div
                  aria-hidden="true"
                  className="absolute inset-0 rounded-full bg-[#00B8FF]/20 blur-2xl scale-110"
                />
                <MavixIcon
                  size="2xl"
                  variant="gradient"
                  className="relative drop-shadow-[0_12px_32px_rgba(0,184,255,0.35)]"
                />
              </div>

              <div className="space-y-2">
                <p className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
                  {siteContent.brandName}
                </p>
                <p className="text-xs sm:text-sm font-medium tracking-[0.18em] uppercase text-muted-foreground">
                  {siteContent.primaryTagline}
                </p>
                <p className="text-xs text-muted-foreground max-w-sm pt-2">
                  {siteContent.mission}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Trust / Feature Strip + Dynamic Footer */}
      <footer className="relative z-10 border-t border-border bg-card/40 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-6 sm:px-10 py-4 grid grid-cols-2 lg:grid-cols-4 gap-4 text-xs sm:text-sm font-medium text-muted-foreground">
          {siteContent.features.slice(0, 4).map((feat, idx) => (
            <div
              key={`${feat.title}-${idx}`}
              className="flex items-center justify-center lg:justify-start gap-2"
            >
              {renderFeatureIcon(feat.icon)}
              <span>{feat.title}</span>
            </div>
          ))}
        </div>

        <div className="border-t border-border/60 max-w-7xl mx-auto px-6 sm:px-10 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground">
          <span>{siteContent.footerText}</span>
          <div className="flex flex-wrap items-center gap-4">
            <span>{siteContent.contactEmail}</span>
            {siteContent.footerLinks.map((lnk) => (
              <Link
                key={lnk.href}
                href={lnk.href}
                className="hover:text-[#00B8FF] transition-colors"
              >
                {lnk.label}
              </Link>
            ))}
          </div>
        </div>
      </footer>

      <AuthModal
        isOpen={showAuthModal}
        onClose={() => setShowAuthModal(false)}
        initialMode={authMode}
      />
    </div>
  );
}
