"use client";

import { useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { handlePayment } from "@/lib/payment";
import { MavixLogo } from "./MavixLogo";

export default function SubscriptionPlans() {
  const { user, refreshUser } = useAuth();
  const [loading, setLoading] = useState<string | null>(null);

  const plans = [
    {
      name: "BRONZE",
      title: "Bronze",
      price: "₹100 / month",
      tweets: "3 posts / month • Image & audio uploads",
    },
    {
      name: "SILVER",
      title: "Silver",
      price: "₹300 / month",
      tweets: "5 posts / month • All Bronze features",
    },
    {
      name: "GOLD",
      title: "Gold",
      price: "₹1,000 / month",
      tweets: "Unlimited posts • Gold profile badge",
    },
  ];

  const handleSubscribe = async (plan: string) => {
    if (!user?.email) {
      alert("Please login first");
      return;
    }

    setLoading(plan);
    await handlePayment({
      plan,
      user,
      onSuccess: async (data) => {
        setLoading(null);
        await refreshUser();
        alert(data?.msg || `${plan} subscription activated!`);
      },
      onFailure: (message) => {
        setLoading(null);
        alert(message || "Payment failed");
      },
      onDismiss: () => setLoading(null),
    });
  };

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col items-center py-14 px-4">
      <MavixLogo
        layout="vertical"
        size="lg"
        variant="gradient"
        tagline="secondary"
        className="mb-8"
      />

      <h1 className="text-3xl sm:text-4xl font-extrabold mb-10 tracking-tight">
        Choose a Plan
      </h1>

      <div className="flex flex-col gap-6 w-full max-w-xl">
        {plans.map((plan) => (
          <div
            key={plan.name}
            className="bg-card border border-border rounded-2xl p-8 text-center shadow-sm hover:border-[#00B8FF]/60 transition-colors"
          >
            <h2 className="text-2xl font-extrabold mb-2">{plan.title}</h2>

            <p className="text-muted-foreground mb-6">
              {plan.price} — {plan.tweets}
            </p>

            <button
              onClick={() => handleSubscribe(plan.name)}
              disabled={loading === plan.name}
              className="w-full mavix-gradient-bg text-white font-semibold rounded-full py-3 cursor-pointer"
            >
              {loading === plan.name ? "Processing..." : "Subscribe"}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
