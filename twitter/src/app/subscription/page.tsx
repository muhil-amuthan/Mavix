"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
  Crown,
  Check,
  Clock,
  Download,
  CreditCard,
  History,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { MavixLogo } from "@/components/MavixLogo";
import ThemeToggle from "@/components/ThemeToggle";
import { useAuth } from "@/context/AuthContext";
import { handlePayment } from "@/lib/payment";
import axiosInstance from "@/lib/axios";

interface SubscriptionPlanItem {
  key: "FREE" | "BRONZE" | "SILVER" | "GOLD";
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

interface PaymentWindowMeta {
  allowed: boolean;
  windowLabel: string;
  currentIstTime?: string;
}

interface SubscriptionInfo {
  plan: string;
  label?: string;
  priceInr?: number;
  tweetLimit: number;
  tweetsUsed: number;
  status: string;
  startDate?: string | null;
  endDate?: string | null;
  renewalDate?: string | null;
  paymentWindow?: PaymentWindowMeta;
}

interface TransactionItem {
  _id: string;
  plan: string;
  amount: number;
  status: string;
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  invoiceNumber?: string;
  verifiedAt?: string;
  createdAt: string;
}

interface SubscriptionHistoryItem {
  _id: string;
  plan: string;
  priceInr: number;
  tweetLimit: number;
  startDate: string;
  endDate?: string | null;
  status: string;
  transactionId?: string | null;
  invoiceNumber?: string | null;
  source?: string;
  createdAt: string;
}

const FALLBACK_PLANS: SubscriptionPlanItem[] = [
  {
    key: "FREE",
    label: "Free",
    priceInr: 0,
    amountPaise: 0,
    tweetLimit: 1,
    durationDays: 30,
    description: "Default starter plan with 1 tweet per month.",
    features: [
      "Maximum 1 tweet per month",
      "Standard feed, search & social interactions",
      "Upgrade anytime during 10:00 AM – 11:00 AM IST",
    ],
    badgeText: "Default Tier",
  },
  {
    key: "BRONZE",
    label: "Bronze",
    priceInr: 100,
    amountPaise: 10000,
    tweetLimit: 3,
    durationDays: 30,
    description:
      "Ideal starter membership to move beyond the Free 1-tweet/month quota.",
    features: [
      "Maximum 3 tweets per month",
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
      "Maximum 5 tweets per month",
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
      "Unlimited tweets per month",
      "Gold membership badge on profile, posts & comments",
      "Includes all Silver media, audio & PDF receipts",
    ],
    badgeText: "Most Popular",
    highlighted: true,
  },
];

export default function SubscriptionPage() {
  const { t } = useTranslation();
  const { user, refreshUser } = useAuth();
  const [plans, setPlans] = useState<SubscriptionPlanItem[]>(FALLBACK_PLANS);
  const [processingPlan, setProcessingPlan] = useState<string | null>(null);
  const [subscription, setSubscription] = useState<SubscriptionInfo | null>(
    null
  );
  const [paymentWindow, setPaymentWindow] = useState<PaymentWindowMeta | null>(
    null
  );
  const [transactions, setTransactions] = useState<TransactionItem[]>([]);
  const [subHistory, setSubHistory] = useState<SubscriptionHistoryItem[]>([]);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const loadSubscriptionData = async () => {
    try {
      const [plansRes, windowRes] = await Promise.all([
        axiosInstance.get<SubscriptionPlanItem[]>(
          "/api/subscription/plans?includeFree=true"
        ),
        axiosInstance.get<PaymentWindowMeta>("/api/payment/window-status"),
      ]);
      if (Array.isArray(plansRes.data) && plansRes.data.length > 0) {
        setPlans(plansRes.data.filter((p) => p.isActive !== false));
      }
      if (windowRes.data) {
        setPaymentWindow(windowRes.data);
      }
    } catch {
      // Keep fallback plans if offline
    }

    if (!user) return;
    try {
      const [subRes, txRes, histRes] = await Promise.all([
        axiosInstance.get<SubscriptionInfo>("/api/subscription/me"),
        axiosInstance.get<TransactionItem[]>("/api/payment/transactions"),
        axiosInstance.get<SubscriptionHistoryItem[]>(
          "/api/subscription/history"
        ),
      ]);
      setSubscription(subRes.data);
      if (subRes.data?.paymentWindow) {
        setPaymentWindow(subRes.data.paymentWindow);
      }
      setTransactions(txRes.data || []);
      setSubHistory(histRes.data || []);
    } catch {
      // Fallback gracefully
    }
  };

  useEffect(() => {
    loadSubscriptionData();
  }, [user?._id]);

  const handleSubscribe = async (plan: string) => {
    if (plan === "FREE") return;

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
            `${plan} subscription activated! Your invoice has been emailed and limits updated.`,
        });
        await refreshUser();
        await loadSubscriptionData();
      },
      onFailure: async (message) => {
        setProcessingPlan(null);
        setStatusMessage({
          type: "error",
          text: message || "Payment failed. No subscription was activated.",
        });
        await loadSubscriptionData();
      },
      onDismiss: async () => {
        setProcessingPlan(null);
        setStatusMessage({
          type: "error",
          text: "Payment checkout was cancelled.",
        });
        await loadSubscriptionData();
      },
    });
  };

  const handleDownloadInvoice = async (tx: TransactionItem) => {
    try {
      setDownloadingId(tx._id);
      const res = await axiosInstance.get<Blob>(
        `/api/payment/invoices/${tx._id}/download`,
        { responseType: "blob" }
      );
      const blobUrl = URL.createObjectURL(res.data);
      const anchor = document.createElement("a");
      anchor.href = blobUrl;
      anchor.download = `${tx.invoiceNumber || "mavix-invoice"}.pdf`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(blobUrl);
    } catch (err: any) {
      setStatusMessage({
        type: "error",
        text:
          err?.response?.data?.error ||
          "Unable to download invoice PDF right now.",
      });
    } finally {
      setDownloadingId(null);
    }
  };

  const activePlan = (
    subscription?.plan ||
    user?.subscription ||
    "FREE"
  ).toUpperCase();

  const currentPriceInr =
    subscription?.priceInr ??
    plans.find((p) => p.key === activePlan)?.priceInr ??
    0;

  const renewalDate = subscription?.renewalDate || subscription?.endDate || user?.subscriptionExpiry;

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      <header className="w-full max-w-6xl mx-auto px-6 py-5 flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Link
            href="/"
            className="p-2 rounded-full border border-border bg-card hover:border-[#00B8FF]/60 transition-colors"
            aria-label={t("nav.backToMavix")}
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <MavixLogo layout="horizontal" size="sm" variant="gradient" />
        </div>
        <ThemeToggle />
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-6 py-6 space-y-8">
        {/* Title */}
        <div className="text-center max-w-2xl mx-auto space-y-2.5">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#00B8FF]/10 border border-[#00B8FF]/30 text-[#00B8FF] text-xs font-semibold">
            <Crown className="h-3.5 w-3.5" />
            <span>{t("subscription.badge")}</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight">
            {t("subscription.title")}
          </h1>
          <p className="text-muted-foreground text-sm">
            {t("subscription.subtitle")}
          </p>
        </div>

        {/* Server IST Payment Window Banner */}
        {paymentWindow && (
          <div
            className={`rounded-2xl border px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-sm ${
              paymentWindow.allowed
                ? "bg-emerald-500/10 border-emerald-500/35 text-emerald-500"
                : "bg-amber-500/10 border-amber-500/35 text-amber-500"
            }`}
          >
            <div className="flex items-center gap-2 font-medium">
              <Clock className="h-4 w-4 shrink-0" />
              <span>
                {paymentWindow.allowed
                  ? t("subscription.windowOpen")
                  : t("subscription.windowClosed")}
              </span>
            </div>
            {paymentWindow.currentIstTime && (
              <span className="text-xs font-mono">
                Server IST: {paymentWindow.currentIstTime}
              </span>
            )}
          </div>
        )}

        {/* Current Subscription Summary Card */}
        {user && (
          <Card className="bg-card border-border rounded-2xl shadow-sm">
            <CardContent className="p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-extrabold flex items-center gap-2">
                  <Crown className="h-5 w-5 text-[#00B8FF]" />
                  {t("subscription.currentSummary")}
                </h2>
                <span className="text-xs font-bold px-3 py-1 rounded-full bg-emerald-500/10 text-emerald-500 border border-emerald-500/30">
                  {subscription?.status || "ACTIVE"}
                </span>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-sm">
                <div className="p-3 rounded-xl bg-muted/40 border border-border">
                  <p className="text-xs text-muted-foreground">
                    {t("subscription.planLabel")}
                  </p>
                  <p className="font-extrabold text-[#00B8FF] text-lg">
                    {activePlan}
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-muted/40 border border-border">
                  <p className="text-xs text-muted-foreground">
                    {t("subscription.priceLabel")}
                  </p>
                  <p className="font-extrabold text-lg">
                    ₹{Number(currentPriceInr).toLocaleString("en-IN")}/mo
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-muted/40 border border-border">
                  <p className="text-xs text-muted-foreground">
                    {t("subscription.renewalLabel")}
                  </p>
                  <p className="font-semibold">
                    {renewalDate
                      ? new Date(renewalDate).toLocaleDateString()
                      : activePlan === "FREE"
                      ? "No expiry"
                      : "Active"}
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-muted/40 border border-border">
                  <p className="text-xs text-muted-foreground">
                    {t("subscription.usageLabel")}
                  </p>
                  <p className="font-semibold">
                    {subscription?.tweetsUsed ?? user.tweetsThisMonth ?? 0}
                    {subscription?.tweetLimit === -1
                      ? " (Unlimited)"
                      : ` / ${subscription?.tweetLimit ?? 1}`}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {statusMessage && (
          <div
            className={`rounded-2xl border px-4 py-3 flex items-center gap-3 text-sm ${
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

        {/* All 4 Subscription Plans */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {plans.map((plan) => {
            const isCurrent = activePlan === plan.key;
            const isBusy = processingPlan === plan.key;
            const isFree = plan.key === "FREE";
            const limitText =
              plan.tweetLimit === -1
                ? "Unlimited tweets / month"
                : `Maximum ${plan.tweetLimit} tweet${
                    plan.tweetLimit === 1 ? "" : "s"
                  } / month`;

            return (
              <Card
                key={plan.key}
                className={`bg-card border-border text-card-foreground rounded-2xl transition-all hover:border-[#00B8FF]/60 shadow-lg ${
                  plan.highlighted || plan.key === "GOLD"
                    ? "border-[#7047FF]/60 shadow-[0_8px_30px_rgba(112,71,255,0.18)]"
                    : ""
                }`}
              >
                <CardContent className="p-5 flex flex-col justify-between h-full space-y-5">
                  <div className="space-y-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-xl font-extrabold tracking-tight">
                        {plan.label}
                      </h2>
                      {plan.badgeText && (
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#00B8FF]/10 border border-[#00B8FF]/30 text-[#00B8FF]">
                          {plan.badgeText}
                        </span>
                      )}
                    </div>

                    <div>
                      <p className="text-3xl font-extrabold mavix-gradient-text">
                        ₹{plan.priceInr.toLocaleString("en-IN")}
                        <span className="text-xs font-medium text-muted-foreground">
                          {" "}
                          / month
                        </span>
                      </p>
                      <p className="text-xs font-semibold text-foreground/85 mt-1">
                        {limitText}
                      </p>
                    </div>

                    <p className="text-xs sm:text-sm text-muted-foreground">
                      {plan.description}
                    </p>

                    <ul className="space-y-2 pt-2 border-t border-border/70">
                      {plan.features.map((feat, i) => (
                        <li
                          key={i}
                          className="flex items-start gap-2 text-xs text-foreground/90"
                        >
                          <Check className="h-3.5 w-3.5 text-[#00B8FF] shrink-0 mt-0.5" />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {isFree ? (
                    <Button
                      disabled
                      variant="outline"
                      className="rounded-full w-full h-10"
                    >
                      {isCurrent
                        ? t("subscription.currentPlanBtn")
                        : t("subscription.freeTierNote")}
                    </Button>
                  ) : (
                    <Button
                      onClick={() => handleSubscribe(plan.key)}
                      disabled={
                        Boolean(processingPlan) ||
                        isCurrent ||
                        (paymentWindow !== null && !paymentWindow.allowed)
                      }
                      className="mavix-gradient-bg text-white font-semibold rounded-full w-full h-10 border-0"
                    >
                      {isBusy
                        ? t("subscription.processing")
                        : isCurrent
                        ? t("subscription.currentPlanBtn")
                        : t("subscription.choosePlan", { plan: plan.label })}
                    </Button>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>

        {/* Payment & Subscription History */}
        {user && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pb-10">
            <Card className="bg-card border-border rounded-2xl">
              <CardContent className="p-5 space-y-3">
                <div className="flex items-center gap-2">
                  <CreditCard className="h-4 w-4 text-[#00B8FF]" />
                  <h3 className="font-bold">{t("subscription.paymentHistory")}</h3>
                </div>

                {transactions.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    {t("subscription.noTransactions")}
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {transactions.map((tx) => {
                      const isCaptured =
                        tx.status === "CAPTURED" || tx.status === "SUCCESS";
                      return (
                        <div
                          key={tx._id}
                          className="flex flex-wrap items-center justify-between gap-2 text-sm p-3 rounded-xl bg-muted/30 border border-border"
                        >
                          <div>
                            <p className="font-semibold">
                              {tx.plan} — ₹{tx.amount}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {new Date(tx.createdAt).toLocaleString()}
                              {tx.invoiceNumber ? ` • ${tx.invoiceNumber}` : ""}
                            </p>
                            {tx.razorpayPaymentId && (
                              <p className="text-[11px] font-mono text-muted-foreground">
                                {tx.razorpayPaymentId}
                              </p>
                            )}
                          </div>

                          <div className="flex items-center gap-2">
                            <span
                              className={`text-xs font-semibold px-2.5 py-0.5 rounded-full ${
                                isCaptured
                                  ? "bg-emerald-500/10 text-emerald-500"
                                  : tx.status === "FAILED"
                                  ? "bg-destructive/10 text-destructive"
                                  : "bg-muted text-muted-foreground"
                              }`}
                            >
                              {tx.status}
                            </span>

                            {isCaptured && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={downloadingId === tx._id}
                                onClick={() => handleDownloadInvoice(tx)}
                                className="h-7 rounded-full text-xs"
                              >
                                <Download className="h-3 w-3 mr-1" />
                                {t("subscription.downloadInvoice")}
                              </Button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>

            <Card className="bg-card border-border rounded-2xl">
              <CardContent className="p-5 space-y-3">
                <div className="flex items-center gap-2">
                  <History className="h-4 w-4 text-[#7047FF]" />
                  <h3 className="font-bold">
                    {t("subscription.subscriptionHistory")}
                  </h3>
                </div>

                {subHistory.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    {t("subscription.noSubHistory")}
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {subHistory.map((item) => (
                      <div
                        key={item._id}
                        className="flex items-center justify-between gap-2 text-sm p-3 rounded-xl bg-muted/30 border border-border"
                      >
                        <div>
                          <p className="font-semibold">
                            {item.plan} (₹{item.priceInr}/mo •{" "}
                            {item.tweetLimit === -1
                              ? "Unlimited"
                              : `${item.tweetLimit} tweets`}
                            )
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {new Date(item.startDate).toLocaleDateString()}
                            {item.endDate
                              ? ` → ${new Date(
                                  item.endDate
                                ).toLocaleDateString()}`
                              : ""}
                          </p>
                        </div>
                        <span
                          className={`text-xs font-semibold px-2.5 py-0.5 rounded-full ${
                            item.status === "ACTIVE"
                              ? "bg-emerald-500/10 text-emerald-500"
                              : "bg-muted text-muted-foreground"
                          }`}
                        >
                          {item.status}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        )}
      </main>
    </div>
  );
}
