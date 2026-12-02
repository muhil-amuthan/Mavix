import i18n from "i18next";
import { initReactI18next } from "react-i18next";

import en from "@/locales/en.json";
import es from "@/locales/es.json";
import hi from "@/locales/hi.json";
import pt from "@/locales/pt.json";
import zh from "@/locales/zh.json";
import fr from "@/locales/fr.json";

export type SupportedLanguageCode = "en" | "es" | "hi" | "pt" | "zh" | "fr";

export interface LanguageOption {
  code: SupportedLanguageCode;
  nativeLabel: string;
  englishLabel: string;
  otpChannel: "email" | "mobile";
}

export const SUPPORTED_LANGUAGES: LanguageOption[] = [
  { code: "en", nativeLabel: "English", englishLabel: "English", otpChannel: "mobile" },
  { code: "es", nativeLabel: "Español", englishLabel: "Spanish", otpChannel: "mobile" },
  { code: "hi", nativeLabel: "हिंदी", englishLabel: "Hindi", otpChannel: "mobile" },
  { code: "pt", nativeLabel: "Português", englishLabel: "Portuguese", otpChannel: "mobile" },
  { code: "zh", nativeLabel: "中文", englishLabel: "Chinese", otpChannel: "mobile" },
  { code: "fr", nativeLabel: "Français", englishLabel: "French", otpChannel: "email" },
];

export const LANGUAGE_STORAGE_KEY = "mavix-language";

export function isSupportedLanguage(code: string): code is SupportedLanguageCode {
  return SUPPORTED_LANGUAGES.some((l) => l.code === code);
}

const resources = {
  en: { translation: en },
  es: { translation: es },
  hi: { translation: hi },
  pt: { translation: pt },
  zh: { translation: zh },
  fr: { translation: fr },
};

const initialLng =
  typeof window !== "undefined"
    ? (() => {
        try {
          const saved = localStorage.getItem(LANGUAGE_STORAGE_KEY) || "en";
          return isSupportedLanguage(saved) ? saved : "en";
        } catch {
          return "en";
        }
      })()
    : "en";

if (!i18n.isInitialized) {
  i18n.use(initReactI18next).init({
    resources,
    lng: initialLng,
    fallbackLng: "en",
    interpolation: {
      escapeValue: false,
    },
  });
}

export function applyVerifiedLanguage(lang: string) {
  const code = isSupportedLanguage(lang) ? lang : "en";
  if (i18n.language !== code) {
    i18n.changeLanguage(code);
  }
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(LANGUAGE_STORAGE_KEY, code);
      document.documentElement.lang = code;
    } catch {
      // Ignore storage failures
    }
  }
}

export default i18n;
