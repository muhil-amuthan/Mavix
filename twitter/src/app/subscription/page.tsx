"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, AlertCircle, Crown } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { MavixLogo } from "@/components/MavixLogo";
import ThemeToggle from "@/components/ThemeToggle";
import { useAuth } from "@/context/AuthContext";
import { handlePayment } from "@/lib/payment";
import axiosInstance from "@/lib/axios";

interface SubscriptionInfo {
  plan: string;
  tweetLimit: number;
  tweetsUsed: number;
  status: string;
  endDate?: string | null;
}

export default function SubscriptionPage() {
  const { user, refreshUser } = useAuth();
  const [processingPlan, setProcessingPlan] = useState<string | null>(null);
  const [subscription, setSubscription] = useState<SubscriptionInfo | null>(null);
  const [statusMessage, setStatusMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const plans = [
    { name: "BRONZE", tweets: "3 tweets / month", price: "₹100 / month" },
    { name: "SILVER", tweets: "5 tweets / month", price: "₹300 / month" },
    { name: "GOLD", tweets: "Unlimited tweets", price: "₹1000 / month" },
  ];

  const loadSubscription = async () => {
    if (!user) return;
    try {
      const res = await axiosInstance.get<SubscriptionInfo>(
        "/api/subscription/me"
      );
      setSubscription(res.data);
    } catch {
      // Fallback to user fields if backend unavailable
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
            `${plan} subscription activated! Your account limits are now updated.`,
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
        <div className="text-center max-w-xl mb-8 space-y-2">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#00B8FF]/10 border border-[#00B8FF]/30 text-[#00B8FF] text-xs font-semibold">
            <Crown className="h-3.5 w-3.5" />
            <span>Mavix Premium • Test Mode</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight">
            Upgrade your <span className="mavix-gradient-text">Mavix</span>{" "}
            experience
          </h1>
          <p className="text-muted-foreground text-sm">
            More than just tweets. Current plan:{" "}
            <strong className="text-foreground">{activePlan}</strong>
            {subscription?.endDate
              ? ` (valid until ${new Date(subscription.endDate).toLocaleDateString()})`
              : ""}
          </p>
        </div>

        {statusMessage && (
          <div
            className={`mb-6 w-full max-w-4xl rounded-2xl border px-4 py-3 flex items-center gap-3 text-sm ${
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

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 w-full max-w-4xl">
          {plans.map((plan) => {
            const isCurrent = activePlan === plan.name;
            const isBusy = processingPlan === plan.name;

            return (
              <Card
                key={plan.name}
                className={`bg-card border-border text-card-foreground rounded-2xl transition-all hover:border-[#00B8FF]/60 shadow-lg ${
                  plan.name === "GOLD"
                    ? "border-[#7047FF]/60 shadow-[0_8px_30px_rgba(112,71,255,0.18)]"
                    : ""
                }`}
              >
                <CardContent className="p-6 text-center flex flex-col justify-between h-full">
                  <div>
                    <h2 className="text-2xl font-extrabold mb-2 tracking-tight">
                      {plan.name}
                    </h2>

                    <p className="text-muted-foreground mb-4">{plan.tweets}</p>

                    <p className="text-xl font-bold mb-6 mavix-gradient-text">
                      {plan.price}
                    </p>
                  </div>

                  <Button
                    onClick={() => handleSubscribe(plan.name)}
                    disabled={Boolean(processingPlan) || isCurrent}
                    className="mavix-gradient-bg text-white font-semibold rounded-full w-full h-11 border-0"
                  >
                    {isBusy
                      ? "Processing..."
                      : isCurrent
                      ? "Current Plan"
                      : "Subscribe"}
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
