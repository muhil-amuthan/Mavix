import React, { useState } from "react";
import { handlePayment } from "../lib/payment";

const plans = [
  { name: "FREE", price: 0 },
  { name: "BRONZE", price: 100 },
  { name: "SILVER", price: 300 },
  { name: "GOLD", price: 1000 },
];

const SubscriptionPage = () => {
  const [processing, setProcessing] = useState(null);

  const handleSubscribe = async (planName) => {
    if (planName === "FREE") {
      alert("Free plan is default");
      return;
    }

    setProcessing(planName);
    await handlePayment({
      plan: planName,
      onSuccess: (data) => {
        setProcessing(null);
        alert(data?.msg || `${planName} Plan Activated`);
      },
      onFailure: (message) => {
        setProcessing(null);
        alert(message || "Payment Failed");
      },
      onDismiss: () => setProcessing(null),
    });
  };

  return (
    <div style={{ padding: "40px" }}>
      <h2>Choose Subscription Plan</h2>

      <div style={{ display: "flex", gap: "20px", marginTop: "30px" }}>
        {plans.map((plan) => (
          <div
            key={plan.name}
            style={{
              border: "1px solid #ccc",
              padding: "20px",
              width: "200px",
            }}
          >
            <h3>{plan.name}</h3>

            <p>{plan.price === 0 ? "Free" : `₹${plan.price}/month`}</p>

            <button
              disabled={processing === plan.name}
              onClick={() => handleSubscribe(plan.name)}
            >
              {processing === plan.name ? "Processing..." : "Select"}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};

export default SubscriptionPage;
