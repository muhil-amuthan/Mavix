import SiteContent from "../modals/SiteContent.js";

const DEFAULT_CONTENT = {
  slug: "mavix_main",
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

export async function getOrCreateSiteContent() {
  let doc = await SiteContent.findOne({ slug: "mavix_main" });
  if (!doc) {
    doc = await SiteContent.create(DEFAULT_CONTENT);
  }
  return doc;
}

export async function updateSiteContent(payload, adminUserId) {
  await getOrCreateSiteContent();

  const allowedStrings = [
    "brandName",
    "primaryTagline",
    "secondaryTagline",
    "heroHeadline",
    "heroDescription",
    "aboutTitle",
    "aboutDescription",
    "platformDescription",
    "mission",
    "vision",
    "contactEmail",
    "contactLocation",
    "supportHours",
    "footerText",
  ];

  const updates = { updatedBy: adminUserId || null };
  for (const field of allowedStrings) {
    if (typeof payload?.[field] === "string") {
      updates[field] = payload[field].trim();
    }
  }

  if (Array.isArray(payload?.features)) {
    updates.features = payload.features
      .filter((f) => f && typeof f.title === "string" && typeof f.description === "string")
      .slice(0, 8)
      .map((f) => ({
        title: f.title.trim(),
        description: f.description.trim(),
        icon: typeof f.icon === "string" ? f.icon.trim() : "sparkles",
      }));
  }

  if (Array.isArray(payload?.footerLinks)) {
    updates.footerLinks = payload.footerLinks
      .filter((l) => l && typeof l.label === "string" && typeof l.href === "string")
      .slice(0, 8)
      .map((l) => ({
        label: l.label.trim(),
        href: l.href.trim(),
      }));
  }

  return await SiteContent.findOneAndUpdate(
    { slug: "mavix_main" },
    { $set: updates },
    { new: true }
  );
}
