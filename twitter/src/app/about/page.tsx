"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useTranslation } from "react-i18next";
import {
  ArrowLeft,
  ShieldCheck,
  Zap,
  Globe,
  Crown,
  Sparkles,
  Mail,
  MapPin,
  Clock,
  Target,
  Eye,
} from "lucide-react";
import { MavixLogo } from "@/components/MavixLogo";
import ThemeToggle from "@/components/ThemeToggle";
import { Card, CardContent } from "@/components/ui/card";
import axiosInstance from "@/lib/axios";
import {
  DEFAULT_SITE_CONTENT,
  SiteContentData,
} from "@/lib/siteContent";

function FeatureIcon({ name }: { name?: string }) {
  switch (name) {
    case "zap":
      return <Zap className="h-5 w-5 text-[#00B8FF]" />;
    case "shield":
      return <ShieldCheck className="h-5 w-5 text-[#00B8FF]" />;
    case "globe":
      return <Globe className="h-5 w-5 text-[#7047FF]" />;
    case "crown":
      return <Crown className="h-5 w-5 text-[#7047FF]" />;
    default:
      return <Sparkles className="h-5 w-5 text-[#00B8FF]" />;
  }
}

export default function AboutPage() {
  const { t } = useTranslation();
  const [content, setContent] = useState<SiteContentData>(DEFAULT_SITE_CONTENT);

  useEffect(() => {
    axiosInstance
      .get<SiteContentData>("/api/content")
      .then((res) => {
        if (res.data) setContent({ ...DEFAULT_SITE_CONTENT, ...res.data });
      })
      .catch(() => {});
  }, []);

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      <header className="w-full max-w-6xl mx-auto px-6 py-5 flex items-center justify-between">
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
        <div className="flex items-center gap-3">
            <Link
            href="/subscription"
            className="text-sm font-semibold text-[#00B8FF] hover:underline"
          >
            {t("landing.plans")}
          </Link>
          <ThemeToggle compact />
        </div>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-6 py-8 space-y-10">
        {/* Hero */}
        <section className="rounded-3xl border border-border bg-card/80 p-8 sm:p-10 space-y-4 shadow-xl relative overflow-hidden">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 mavix-horizon-glow"
          />
          <div className="relative z-10 max-w-3xl space-y-3">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#00B8FF]/10 border border-[#00B8FF]/30 text-[#00B8FF] text-xs font-semibold">
              {content.secondaryTagline}
            </span>
            <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight">
              {content.aboutTitle}
            </h1>
            <p className="text-base sm:text-lg text-foreground/90 leading-relaxed">
              {content.aboutDescription}
            </p>
            <p className="text-sm text-muted-foreground leading-relaxed">
              {content.platformDescription}
            </p>
          </div>
        </section>

        {/* Mission & Vision */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <Card className="bg-card border-border rounded-2xl">
            <CardContent className="p-6 space-y-2.5">
              <div className="flex items-center gap-2 text-[#00B8FF] font-bold">
                <Target className="h-5 w-5" />
                <h2>Our Mission</h2>
              </div>
              <p className="text-muted-foreground text-sm leading-relaxed">
                {content.mission}
              </p>
            </CardContent>
          </Card>

          <Card className="bg-card border-border rounded-2xl">
            <CardContent className="p-6 space-y-2.5">
              <div className="flex items-center gap-2 text-[#7047FF] font-bold">
                <Eye className="h-5 w-5" />
                <h2>Our Vision</h2>
              </div>
              <p className="text-muted-foreground text-sm leading-relaxed">
                {content.vision}
              </p>
            </CardContent>
          </Card>
        </section>

        {/* Features */}
        <section className="space-y-4">
          <h2 className="text-2xl font-extrabold tracking-tight">
            Platform Highlights
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {content.features.map((feat, idx) => (
              <Card key={`${feat.title}-${idx}`} className="bg-card border-border rounded-2xl">
                <CardContent className="p-5 space-y-2">
                  <FeatureIcon name={feat.icon} />
                  <h3 className="font-bold text-foreground">{feat.title}</h3>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    {feat.description}
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>

        {/* Contact Info */}
        <section>
          <Card className="bg-card border-border rounded-2xl">
            <CardContent className="p-6">
              <h2 className="text-xl font-extrabold mb-4">Contact &amp; Support</h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
                <div className="flex items-center gap-3">
                  <Mail className="h-4 w-4 text-[#00B8FF] shrink-0" />
                  <div>
                    <p className="text-xs text-muted-foreground">Email</p>
                    <p className="font-semibold">{content.contactEmail}</p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <MapPin className="h-4 w-4 text-[#7047FF] shrink-0" />
                  <div>
                    <p className="text-xs text-muted-foreground">Location</p>
                    <p className="font-semibold">{content.contactLocation}</p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <Clock className="h-4 w-4 text-[#00B8FF] shrink-0" />
                  <div>
                    <p className="text-xs text-muted-foreground">Support Hours</p>
                    <p className="font-semibold">{content.supportHours}</p>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </section>
      </main>

      <footer className="border-t border-border bg-card/40 py-5 px-6">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-4 text-xs text-muted-foreground">
          <span>{content.footerText}</span>
          <div className="flex items-center gap-4">
            {content.footerLinks.map((lnk) => (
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
    </div>
  );
}
