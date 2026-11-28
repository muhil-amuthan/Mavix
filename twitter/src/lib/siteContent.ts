export interface SiteFeature {
  title: string;
  description: string;
  icon: string;
}

export interface SiteFooterLink {
  label: string;
  href: string;
}

export interface SiteContentData {
  brandName: string;
  primaryTagline: string;
  secondaryTagline: string;
  heroHeadline: string;
  heroDescription: string;
  aboutTitle: string;
  aboutDescription: string;
  platformDescription: string;
  mission: string;
  vision: string;
  features: SiteFeature[];
  contactEmail: string;
  contactLocation: string;
  supportHours: string;
  footerText: string;
  footerLinks: SiteFooterLink[];
}

export const DEFAULT_SITE_CONTENT: SiteContentData = {
  brandName: "Mavix",
  primaryTagline: "Connect. Share. Explore.",
  secondaryTagline: "More than just tweets.",
  heroHeadline: "Welcome to Mavix",
  heroDescription:
    "Share real-time thoughts, rich media, and voice conversations across interest-driven communities.",
  aboutTitle: "About Mavix",
  aboutDescription:
    "Mavix is a modern microblogging platform built for fast, authentic conversations across technology, creativity, science, and culture.",
  platformDescription:
    "Built with verified Firebase identity, Cloudinary media hosting, real-time notifications, audio tweets, and tiered creator memberships.",
  mission:
    "Empower curious voices to connect meaningfully around shared interests without noise or friction.",
  vision:
    "A fast, creator-friendly social square where ideas, technical craft, and community conversations thrive.",
  features: [
    {
      title: "Fast & Secure",
      description:
        "Firebase-verified authentication paired with strict server-side authorization.",
      icon: "zap",
    },
    {
      title: "Privacy First",
      description:
        "Server-enforced permissions so only you control your profile, posts, and media.",
      icon: "shield",
    },
    {
      title: "Global Community",
      description:
        "Interest-driven onboarding connects you with voices in AI, science, design, and more.",
      icon: "globe",
    },
    {
      title: "Premium Experience",
      description:
        "Bronze, Silver, and Gold memberships with verified badges and expanded posting limits.",
      icon: "crown",
    },
  ],
  contactEmail: "support@mavix.app",
  contactLocation: "Chennai, India",
  supportHours: "Mon–Sat, 9:00 AM – 7:00 PM IST",
  footerText: "© 2026 Mavix. Connect. Share. Explore.",
  footerLinks: [
    { label: "About", href: "/about" },
    { label: "Plans", href: "/subscription" },
    { label: "Reset Password", href: "/forgot-password" },
  ],
};
