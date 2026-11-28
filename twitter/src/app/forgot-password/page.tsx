"use client";

import { useState } from "react";
import Link from "next/link";
import { sendPasswordResetEmail } from "firebase/auth";
import { auth } from "@/context/firebase";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { MavixLogo } from "@/components/MavixLogo";
import ThemeToggle from "@/components/ThemeToggle";
import { ArrowLeft, KeyRound } from "lucide-react";

export default function ForgotPasswordPage() {
  const [input, setInput] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || submitting) return;

    try {
      setSubmitting(true);
      const isEmail = trimmed.includes("@");

      if (isEmail) {
        await sendPasswordResetEmail(auth, trimmed);
      }

      const API = process.env.NEXT_PUBLIC_BACKEND_URL?.trim().replace(/\/+$/, "") || "";
      if (!API) {
        throw new Error("NEXT_PUBLIC_BACKEND_URL is not configured.");
      }
      const res = await fetch(`${API}/api/auth/forgot-password`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email: isEmail ? trimmed : undefined,
          phone: !isEmail ? trimmed : undefined,
          clientResetSent: isEmail,
        }),
      });

      const data = await res.json();
      setMessage(
        data.message ||
          "Password reset instructions have been sent to your email."
      );
    } catch (err: any) {
      setMessage(
        err?.code === "auth/user-not-found"
          ? "No account found with that email."
          : err?.message || "Unable to reach the server. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative min-h-screen bg-background text-foreground flex flex-col items-center justify-center p-4 overflow-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 mavix-horizon-glow"
      />

      <div className="absolute top-5 right-5 z-20">
        <ThemeToggle />
      </div>

      <Card className="relative z-10 w-full max-w-md bg-card/90 backdrop-blur-xl border-border shadow-2xl rounded-2xl">
        <CardHeader className="text-center space-y-3">
          <div className="flex justify-center">
            <MavixLogo
              layout="vertical"
              size="lg"
              variant="gradient"
              tagline="primary"
            />
          </div>
          <CardTitle className="text-2xl font-extrabold tracking-tight pt-2">
            Reset your password
          </CardTitle>
          <p className="text-sm text-muted-foreground">
            Enter your registered email or phone to receive a new password.
          </p>
        </CardHeader>

        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-5">
            <Input
              type="text"
              placeholder="Email or phone"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              className="h-12 rounded-xl"
            />

            <Button
              type="submit"
              disabled={submitting || !input.trim()}
              className="w-full mavix-gradient-bg text-white font-semibold rounded-full h-12 shadow-[0_6px_22px_rgba(0,184,255,0.28)] border-0"
            >
              <KeyRound size={16} className="mr-2" />
              {submitting ? "Generating..." : "Generate Password"}
            </Button>

            {message && (
              <p className="text-center text-muted-foreground text-sm bg-muted/60 rounded-xl p-3">
                {message}
              </p>
            )}

            <div className="pt-2 text-center">
              <Link
                href="/"
                className="inline-flex items-center gap-1.5 text-sm font-medium text-[#00B8FF] hover:text-[#7047FF] transition-colors"
              >
                <ArrowLeft className="h-4 w-4" />
                Back to Mavix
              </Link>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
