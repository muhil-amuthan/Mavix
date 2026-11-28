"use client";

import Mainlayout from "@/components/layout/Mainlayout";
import ProfilePage from "@/components/ProfilePage";
import Landing from "@/components/Landing";
import { useAuth } from "@/context/AuthContext";

export default function ProfileRoutePage() {
  const { user } = useAuth();

  if (!user) {
    return (
      <Mainlayout>
        <Landing />
      </Mainlayout>
    );
  }

  return (
    <Mainlayout>
      <ProfilePage />
    </Mainlayout>
  );
}
