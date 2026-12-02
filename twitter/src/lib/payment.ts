"use client";

import axios from "@/lib/axios";

declare global {
  interface Window {
    Razorpay: any;
  }
}

export interface RazorpayCheckoutCallbacks {
  plan: "BRONZE" | "SILVER" | "GOLD" | string;
  user?: {
    displayName?: string;
    email?: string;
  } | null;
  onSuccess?: (data: any) => void | Promise<void>;
  onFailure?: (message: string) => void;
  onDismiss?: () => void;
}

function loadRazorpayScript(): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);

  return new Promise((resolve) => {
    const existing = document.querySelector(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]'
    ) as HTMLScriptElement | null;

    if (existing) {
      existing.addEventListener("load", () => resolve(Boolean(window.Razorpay)));
      existing.addEventListener("error", () => resolve(false));
      return;
    }

    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export const handlePayment = async ({
  plan,
  user,
  onSuccess,
  onFailure,
  onDismiss,
}: RazorpayCheckoutCallbacks) => {
  try {
    const normalizedPlan = plan.trim().toUpperCase();

    // 1. Ensure Razorpay Standard Checkout SDK is loaded
    const sdkReady = await loadRazorpayScript();
    if (!sdkReady || !window.Razorpay) {
      throw new Error("Unable to load Razorpay Checkout. Check your network.");
    }

    // 2. Create order on backend (amount & IST time window enforced strictly server-side)
    const orderRes = await axios.post("/api/payment/create-order", {
      plan: normalizedPlan,
    });

    const { order, keyId } = orderRes.data;
    if (!order?.id || !keyId) {
      throw new Error("Invalid order response from backend");
    }

    // 3. Configure and open Razorpay Standard Checkout (TEST MODE)
    const options = {
      key: keyId,
      amount: order.amount,
      currency: order.currency || "INR",
      name: "Mavix",
      description: `Mavix ${normalizedPlan} Subscription`,
      order_id: order.id,
      prefill: {
        name: user?.displayName || "",
        email: user?.email || "",
      },
      theme: {
        color: "#00B8FF",
      },
      modal: {
        ondismiss: async () => {
          try {
            await axios.post("/api/payment/payment-cancelled", {
              razorpay_order_id: order.id,
              reason: "Checkout closed by user",
            });
          } catch {
            // Best-effort cancellation audit
          }
          onDismiss?.();
        },
      },
      handler: async function (response: {
        razorpay_order_id: string;
        razorpay_payment_id: string;
        razorpay_signature: string;
      }) {
        try {
          const verifyRes = await axios.post("/api/payment/verify-payment", {
            razorpay_order_id: response.razorpay_order_id,
            razorpay_payment_id: response.razorpay_payment_id,
            razorpay_signature: response.razorpay_signature,
            plan: normalizedPlan,
          });
          await onSuccess?.(verifyRes.data);
        } catch (verifyErr: any) {
          const msg =
            verifyErr?.response?.data?.error ||
            "Payment verification failed on server.";
          onFailure?.(msg);
        }
      },
    };

    const rzp = new window.Razorpay(options);

    rzp.on("payment.failed", async (failedResp: any) => {
      const errDetail =
        failedResp?.error?.description ||
        failedResp?.error?.reason ||
        "Payment failed";
      const failedPaymentId = failedResp?.error?.metadata?.payment_id || null;

      try {
        await axios.post("/api/payment/payment-failed", {
          razorpay_order_id: order.id,
          razorpay_payment_id: failedPaymentId,
          reason: errDetail,
        });
      } catch {
        // Non-blocking audit record
      }

      onFailure?.(errDetail);
    });

    rzp.open();
  } catch (err: any) {
    const msg =
      err?.response?.data?.error ||
      err?.response?.data?.msg ||
      err?.message ||
      "Unable to initiate payment";
    onFailure?.(msg);
  }
};
