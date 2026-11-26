"use client";
import { useState } from "react";
import axios from "@/lib/axios";

export default function AudioOtpModal({ email, onVerified }: any) {
  const [otp, setOtp] = useState("");

  const verifyOtp = async () => {
    const res = await axios.post("/otp/verify", { email, otp });
    if (res.data.verified) onVerified();
  };

  return (
    <div className="p-4 bg-card border border-border rounded-xl text-card-foreground">
      <input
        placeholder="Enter OTP"
        value={otp}
        onChange={(e) => setOtp(e.target.value)}
        className="border border-input bg-background text-foreground rounded-lg p-2 focus:outline-none focus:border-[#00B8FF]"
      />
      <button
        onClick={verifyOtp}
        className="ml-2 mavix-gradient-bg text-white rounded-full px-4 py-2 text-sm font-semibold"
      >
        Verify
      </button>
    </div>
  );
}
