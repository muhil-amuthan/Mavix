"use client";

import { useEffect } from "react";
import { I18nextProvider } from "react-i18next";
import i18n, {
  applyVerifiedLanguage,
  isSupportedLanguage,
  LANGUAGE_STORAGE_KEY,
} from "@/lib/i18n";
import { useAuth } from "@/context/AuthContext";

export default function I18nProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user } = useAuth();

  useEffect(() => {
    if (user?.preferredLanguage && isSupportedLanguage(user.preferredLanguage)) {
      applyVerifiedLanguage(user.preferredLanguage);
      return;
    }

    try {
      const saved = localStorage.getItem(LANGUAGE_STORAGE_KEY);
      if (saved && isSupportedLanguage(saved)) {
        applyVerifiedLanguage(saved);
      }
    } catch {
      // Ignore storage access errors
    }
  }, [user?.preferredLanguage, user?._id]);

  return <I18nextProvider i18n={i18n}>{children}</I18nextProvider>;
}
