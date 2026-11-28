"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
  Crown,
  Check,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { MavixLogo } from "@/components/MavixLogo";
import ThemeToggle from "@/components/ThemeToggle";
import { useAuth } from "@/context/AuthContext";
import { handlePayment } from "@/lib/payment";
import axiosInstance from "@/lib/axios";

interface SubscriptionPlanItem {
  key: "BRONZE" | "SILVER" | "GOLD";
  label: string;
  priceInr: number;
  amountPaise: number;
  tweetLimit: number;
  durationDays: number;
  description: string;
  features: string[];
  badgeText?: string;
  highlighted?: boolean;
  isActive?: boolean;
}

interface SubscriptionInfo {
  plan: string;
  tweetLimit: number;
  tweetsUsed: number;
  status: string;
  endDate?: string | null;
}

const FALLBACK_PLANS: SubscriptionPlanItem[] = [
  {
    key: "BRONZE",
    label: "Bronze",
    priceInr: 100,
    amountPaise: 10000,
    tweetLimit: 3,
    durationDays: 30,
    description:
      "Ideal starter membership to move beyond the Free 1-post/month quota.",
    features: [
      "Up to 3 posts per month (vs 1 on Free)",
      "Image & audio uploads via Cloudinary",
      "PDF payment invoice & email receipt",
    ],
    badgeText: "Starter Tier",
  },
  {
    key: "SILVER",
    label: "Silver",
    priceInr: 300,
    amountPaise: 30000,
    tweetLimit: 5,
    durationDays: 30,
    description:
      "Built for active voices sharing more weekly updates and media.",
    features: [
      "Up to 5 posts per month (+2 more than Bronze)",
      "Includes all Bronze media & audio capabilities",
      "30-day tracked quota & invoice receipts",
    ],
    badgeText: "Creator Tier",
  },
  {
    key: "GOLD",
    label: "Gold",
    priceInr: 1000,
    amountPaise: 100000,
    tweetLimit: -1,
    durationDays: 30,
    description:
      "Unlimited posting and the official Gold membership badge across Mavix.",
    features: [
      "Unlimited posts per month (no monthly cap vs Silver)",
      "Gold membership badge on profile, posts & comments",
      "Includes all Silver media, audio & PDF receipts",
    ],
    badgeText: "Most Popular",
    highlighted: true,
  },
];

export default function SubscriptionPage() {
  const { user, refreshUser } = useAuth();
  const [plans, setPlans] = useState<SubscriptionPlanItem[]>(FALLBACK_PLANS);
  const [processingPlan, setProcessingPlan] = useState<string | null>(null);
  const [subscription, setSubscription] = useState<SubscriptionInfo | null>(
    null
  );
  const [statusMessage, setStatusMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const loadSubscription = async () => {
    try {
      const plansRes = await axiosInstance.get<SubscriptionPlanItem[]>(
        "/api/subscription/plans"
      );
      if (Array.isArray(plansRes.data) && plansRes.data.length > 0) {
        setPlans(plansRes.data.filter((p) => p.isActive !== false));
      }
    } catch {
      // Keep fallback plans if offline
    }

    if (!user) return;
    try {
      const res = await axiosInstance.get<SubscriptionInfo>(
        "/api/subscription/me"
      );
      setSubscription(res.data);
    } catch {
      // Fallback to user fields
    }
  };

  useEffect(() => {
    loadSubscription();
  }, [user?._id]);

  const handleSubscribe = async (plan: string) => {
    if (!user) {
      setStatusMessage({
        type: "error",
        text: "Please sign in to Mavix before subscribing to a plan.",
      });
      return;
    }

    setStatusMessage(null);
    setProcessingPlan(plan);

    await handlePayment({
      plan,
      user,
      onSuccess: async (data) => {
        setProcessingPlan(null);
        setStatusMessage({
          type: "success",
          text:
            data?.msg ||
            `${plan} subscription activated! Your account limits and badges are now updated.`,
        });
        await refreshUser();
        await loadSubscription();
      },
      onFailure: (message) => {
        setProcessingPlan(null);
        setStatusMessage({
          type: "error",
          text: message || "Payment failed. No subscription was activated.",
        });
      },
      onDismiss: () => {
        setProcessingPlan(null);
      },
    });
  };

  const activePlan = (
    subscription?.plan ||
    user?.subscription ||
    "FREE"
  ).toUpperCase();

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      <header className="w-full max-w-5xl mx-auto px-6 py-5 flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Link
            href="/"
            className="p-2 rounded-full border border-border bg-card hover:border-[#00B8FF]/60 transition-colors"
            aria-label="Back to Mavix"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <MavixLogo layout="horizontal" size="sm" variant="gradient" />
        </div>
        <ThemeToggle />
      </header>

      <div className="flex-1 flex flex-col justify-center items-center px-6 py-10">
        <div className="text-center max-w-2xl mb-8 space-y-2.5">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#00B8FF]/10 border border-[#00B8FF]/30 text-[#00B8FF] text-xs font-semibold">
            <Crown className="h-3.5 w-3.5" />
            <span>Mavix Memberships • Razorpay Test Mode</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight">
            Upgrade your <span className="mavix-gradient-text">Mavix</span>{" "}
            experience
          </h1>
          <p className="text-muted-foreground text-sm">
            Free tier includes 1 post/month. Choose a membership below — limits
            and Gold badges are enforced directly by the backend after payment
            verification.
          </p>
          {user && (
            <p className="text-xs text-muted-foreground pt-1">
              Current plan:{" "}
              <strong className="text-foreground">{activePlan}</strong> • Posts
              used this month:{" "}
              <strong className="text-foreground">
                {subscription?.tweetsUsed ?? user.tweetsThisMonth ?? 0}
              </strong>
              {subscription?.tweetLimit && subscription.tweetLimit !== -1
                ? ` / ${subscription.tweetLimit}`
                : subscription?.tweetLimit === -1
                ? " (Unlimited)"
                : ""}
              {subscription?.endDate
                ? ` • Valid until ${new Date(
                    subscription.endDate
                  ).toLocaleDateString()}`
                : ""}
            </p>
          )}
        </div>

        {statusMessage && (
          <div
            className={`mb-6 w-full max-w-5xl rounded-2xl border px-4 py-3 flex items-center gap-3 text-sm ${
              statusMessage.type === "success"
                ? "bg-emerald-500/10 border-emerald-500/40 text-emerald-400"
                : "bg-destructive/10 border-destructive/40 text-destructive"
            }`}
          >
            {statusMessage.type === "success" ? (
              <CheckCircle2 className="h-5 w-5 shrink-0" />
            ) : (
              <AlertCircle className="h-5 w-5 shrink-0" />
            )}
            <span>{statusMessage.text}</span>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 w-full max-w-5xl">
          {plans.map((plan) => {
            const isCurrent = activePlan === plan.key;
            const isBusy = processingPlan === plan.key;
            const limitText =
              plan.tweetLimit === -1
                ? "Unlimited posts / month"
                : `${plan.tweetLimit} posts / ${plan.durationDays} days`;

            return (
              <Card
                key={plan.key}
                className={`bg-card border-border text-card-foreground rounded-2xl transition-all hover:border-[#00B8FF]/60 shadow-lg ${
                  plan.highlighted || plan.key === "GOLD"
                    ? "border-[#7047FF]/60 shadow-[0_8px_30px_rgba(112,71,255,0.18)]"
                    : ""
                }`}
              >
                <CardContent className="p-6 flex flex-col justify-between h-full space-y-5">
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <h2 className="text-2xl font-extrabold tracking-tight">
                        {plan.label}
                      </h2>
                      {plan.badgeText && (
                        <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[#00B8FF]/10 border border-[#00B8FF]/30 text-[#00B8FF]">
                          {plan.badgeText}
                        </span>
                      )}
                    </div>

                    <div>
                      <p className="text-3xl font-extrabold mavix-gradient-text">
                        ₹{plan.priceInr.toLocaleString("en-IN")}
                        <span className="text-xs font-medium text-muted-foreground">
                          {" "}
                          / {plan.durationDays} days
                        </span>
                      </p>
                      <p className="text-xs font-semibold text-foreground/80 mt-1">
                        {limitText}
                      </p>
                    </div>

                    <p className="text-sm text-muted-foreground">
                      {plan.description}
                    </p>

                    <ul className="space-y-2 pt-2 border-t border-border/70">
                      {plan.features.map((feat, i) => (
                        <li
                          key={i}
                          className="flex items-start gap-2 text-xs sm:text-sm text-foreground/90"
                        >
                          <Check className="h-4 w-4 text-[#00B8FF] shrink-0 mt-0.5" />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <Button
                    onClick={() => handleSubscribe(plan.key)}
                    disabled={Boolean(processingPlan) || isCurrent}
                    className="mavix-gradient-bg text-white font-semibold rounded-full w-full h-11 border-0"
                  >
                    {isBusy
                      ? "Processing..."
                      : isCurrent
                      ? "Current Plan"
                      : `Choose ${plan.label}`}
                  </Button>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>
    </div>
  );
}
