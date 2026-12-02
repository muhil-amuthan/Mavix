"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BadgeCheck,
  Bell,
  CreditCard,
  Globe,
  Languages,
  LockKeyhole,
  Pencil,
  Settings2,
  UserRound,
  Users,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/context/AuthContext";
import EditProfile from "./Editprofile";
import ThemeToggle from "./ThemeToggle";
import LanguageSwitcherCard from "./LanguageSwitcherCard";
import NotificationSettingsCard from "./NotificationSettingsCard";
import LoginHistorySection from "./LoginHistorySection";
import { Button } from "./ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/card";

type Section =
  | "profile"
  | "account"
  | "language"
  | "notifications"
  | "website"
  | "social"
  | "subscription"
  | "technical";

export default function SettingsPage({
  onNavigate,
}: {
  onNavigate?: (page: string) => void;
}) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [activeSection, setActiveSection] = useState<Section>("profile");
  const [editOpen, setEditOpen] = useState(false);

  if (!user) return null;

  const sections: {
    id: Section;
    label: string;
    description: string;
    icon: typeof UserRound;
  }[] = [
    { id: "profile", label: t("settings.sectionProfile"), description: t("settings.sectionProfileDesc"), icon: UserRound },
    { id: "account", label: t("settings.sectionAccount"), description: t("settings.sectionAccountDesc"), icon: LockKeyhole },
    { id: "language", label: t("settings.sectionLanguage"), description: t("settings.sectionLanguageDesc"), icon: Languages },
    { id: "notifications", label: t("settings.sectionNotifications"), description: t("settings.sectionNotificationsDesc"), icon: Bell },
    { id: "subscription", label: t("settings.sectionSubscription"), description: t("settings.sectionSubscriptionDesc"), icon: CreditCard },
    { id: "social", label: "Social", description: "Your community activity and profile", icon: Users },
    { id: "website", label: "Website", description: "Mavix brand and platform information", icon: Globe },
    { id: "technical", label: t("settings.sectionTechnical"), description: t("settings.sectionTechnicalDesc"), icon: Settings2 },
  ];

  const joinedDate = user.joinedDate
    ? new Date(user.joinedDate).toLocaleDateString(undefined, { month: "long", year: "numeric" })
    : "Not available";
  const plan = (user.subscription || "FREE").toUpperCase();

  const sectionContent = () => {
    switch (activeSection) {
      case "profile":
        return (
          <Card className="bg-card border-border rounded-2xl">
            <CardHeader>
              <CardTitle>{t("settings.sectionProfile")}</CardTitle>
              <CardDescription>{t("settings.sectionProfileDesc")}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center gap-4 rounded-xl border border-border bg-background/60 p-4">
                <img src={user.avatar} alt="" className="h-14 w-14 rounded-full object-cover border border-border" />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold truncate">{user.displayName}</p>
                  <p className="text-sm text-muted-foreground truncate">@{user.username}</p>
                </div>
                <Button onClick={() => setEditOpen(true)} className="rounded-full mavix-gradient-bg text-white border-0">
                  <Pencil className="h-4 w-4 mr-2" /> {t("feed.edit")}
                </Button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Info label={t("auth.fullName")} value={user.displayName} />
                <Info label={t("auth.username")} value={`@${user.username}`} />
                <Info label="Location" value={user.location || "Not added"} />
                <Info label="Website" value={user.website || "Not added"} />
              </div>
              <Info label="Bio" value={user.bio || "Add a short introduction about yourself."} />
            </CardContent>
          </Card>
        );
      case "account":
        return (
          <div className="space-y-4">
            <Card className="bg-card border-border rounded-2xl">
              <CardHeader>
                <CardTitle>{t("settings.sectionAccount")}</CardTitle>
                <CardDescription>{t("settings.sectionAccountDesc")}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <Info label={t("auth.emailAddress")} value={user.email || "Not available"} />
                <Info label={t("auth.phoneNumber")} value={`${user.phone || "Not added"} (${user.phoneVerified ? t("profile.verified") : t("profile.unverified")})`} />
                <Info label={t("auth.username")} value={`@${user.username}`} />
                <Info label={t("profile.joined")} value={joinedDate} />
                <Info label="Account ID" value={user._id} />
              </CardContent>
            </Card>
            <LoginHistorySection />
          </div>
        );
      case "language":
        return <LanguageSwitcherCard onMissingPhoneAction={() => setEditOpen(true)} />;
      case "notifications":
        return <NotificationSettingsCard />;
      case "website":
        return (
          <Card className="bg-card border-border rounded-2xl">
            <CardHeader><CardTitle>Mavix</CardTitle><CardDescription>{t("brand.tagline")}</CardDescription></CardHeader>
            <CardContent className="space-y-4">
              <div className="rounded-2xl border border-[#00B8FF]/25 bg-gradient-to-br from-[#00B8FF]/10 to-[#7047FF]/10 p-5">
                <p className="text-2xl font-extrabold tracking-tight">{t("brand.name")}</p>
                <p className="mt-1 text-sm text-muted-foreground">{t("brand.tagline")}</p>
                <p className="mt-3 text-sm">{t("brand.secondaryTagline")}</p>
              </div>
              <Info label="Live website" value="https://mavix-muhi.vercel.app" />
              <Info label="Backend service" value="https://mavix-backend-sent.onrender.com" />
            </CardContent>
          </Card>
        );
      case "social":
        return (
          <Card className="bg-card border-border rounded-2xl">
            <CardHeader><CardTitle>Social</CardTitle><CardDescription>Your community activity and profile</CardDescription></CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <Stat label={t("profile.followers")} value={user.followersCount ?? user.followers?.length ?? 0} />
                <Stat label={t("profile.following")} value={user.followingCount ?? user.following?.length ?? 0} />
              </div>
              <Button variant="outline" className="w-full rounded-full" onClick={() => onNavigate?.("profile")}>
                {t("nav.profile")} <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </CardContent>
          </Card>
        );
      case "subscription":
        return (
          <Card className="bg-card border-border rounded-2xl">
            <CardHeader>
              <CardTitle>{t("settings.sectionSubscription")}</CardTitle>
              <CardDescription>{t("settings.sectionSubscriptionDesc")}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="rounded-xl border border-[#7047FF]/30 bg-[#7047FF]/10 p-4">
                <div className="flex items-center gap-2 text-[#A78BFA]">
                  <BadgeCheck className="h-5 w-5" />
                  <span className="text-sm font-semibold">{t("subscription.planLabel")}</span>
                </div>
                <p className="mt-2 text-2xl font-extrabold">{plan}</p>
                {user.subscriptionExpiry && (
                  <p className="text-xs text-muted-foreground mt-1">
                    {t("subscription.renewalLabel")}: {new Date(user.subscriptionExpiry).toLocaleDateString()}
                  </p>
                )}
              </div>
              <Link href="/subscription" className="inline-flex w-full items-center justify-center rounded-full mavix-gradient-bg px-5 py-3 font-semibold text-white">
                {t("profile.managePlan")} <ArrowRight className="ml-2 h-4 w-4" />
              </Link>
              <p className="text-xs text-muted-foreground">Payments remain in Razorpay TEST MODE (10:00 AM – 11:00 AM IST).</p>
            </CardContent>
          </Card>
        );
      case "technical":
        return (
          <Card className="bg-card border-border rounded-2xl">
            <CardHeader>
              <CardTitle>{t("settings.sectionTechnical")}</CardTitle>
              <CardDescription>{t("settings.sectionTechnicalDesc")}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center justify-between gap-4 rounded-xl border border-border p-4">
                <div>
                  <p className="font-semibold">{t("settings.appearance")}</p>
                  <p className="text-sm text-muted-foreground">{t("settings.appearanceDesc")}</p>
                </div>
                <ThemeToggle />
              </div>
              <Info label="Authentication provider" value="Firebase Authentication" />
              <Info label="Frontend" value="Next.js · React · TypeScript" />
              <Info label="Backend" value="Node.js · Express · MongoDB" />
            </CardContent>
          </Card>
        );
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-20 border-b border-border bg-background/90 px-4 py-4 backdrop-blur-md sm:px-6">
        <div className="mx-auto max-w-5xl">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#00B8FF]">{t("settings.mavixAccount")}</p>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight">{t("settings.title")}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{t("settings.subtitle")}</p>
        </div>
      </header>
      <div className="mx-auto grid max-w-5xl gap-5 px-4 py-6 sm:px-6 lg:grid-cols-[240px_minmax(0,1fr)]">
        <nav aria-label="Settings sections" className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:flex lg:flex-col">
          {sections.map((section) => {
            const Icon = section.icon;
            const selected = activeSection === section.id;
            return (
              <button
                key={section.id}
                type="button"
                onClick={() => setActiveSection(section.id)}
                aria-current={selected ? "page" : undefined}
                className={`flex min-w-0 items-center gap-2 rounded-xl border px-3 py-3 text-left transition-colors cursor-pointer ${
                  selected
                    ? "border-[#00B8FF]/40 bg-[#00B8FF]/10 text-[#00B8FF]"
                    : "border-border bg-card text-muted-foreground hover:bg-accent hover:text-foreground"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="min-w-0">
                  <span className="block text-sm font-semibold">{section.label}</span>
                  <span className="hidden text-xs opacity-70 lg:block">{section.description}</span>
                </span>
              </button>
            );
          })}
        </nav>
        <section className="min-w-0" aria-live="polite">
          <div className="mb-4">
            <h2 className="text-lg font-bold">{sections.find((section) => section.id === activeSection)?.label}</h2>
            <p className="text-sm text-muted-foreground">{sections.find((section) => section.id === activeSection)?.description}</p>
          </div>
          {sectionContent()}
        </section>
      </div>
      <EditProfile isOpen={editOpen} onClose={() => setEditOpen(false)} />
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-border bg-background/50 px-4 py-3">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className="mt-1 break-words text-sm font-semibold">{value}</p>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-border bg-background/50 p-4">
      <p className="text-2xl font-extrabold tabular-nums">{value}</p>
      <p className="text-sm text-muted-foreground">{label}</p>
    </div>
  );
}
