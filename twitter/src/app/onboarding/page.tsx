"use client";

import React, { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import OnboardingView from "@/components/OnboardingView";
import { MavixLoadingScreen } from "@/components/MavixSplash";

export default function OnboardingPage() {
  const router = useRouter();
  const { user, isLoading } = useAuth();

  useEffect(() => {
    if (!isLoading && !user) {
      router.replace("/");
    } else if (!isLoading && user?.profileCompleted) {
      router.replace("/");
    }
  }, [user, isLoading, router]);

  if (isLoading || !user) {
    return <MavixLoadingScreen message="Loading your Mavix profile..." />;
  }

  return <OnboardingView onCompleted={() => router.push("/")} />;
}
