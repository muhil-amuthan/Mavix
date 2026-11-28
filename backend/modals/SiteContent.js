import mongoose from "mongoose";

const FeatureItemSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    description: { type: String, required: true, trim: true },
    icon: { type: String, default: "sparkles" },
  },
  { _id: false }
);

const FooterLinkSchema = new mongoose.Schema(
  {
    label: { type: String, required: true, trim: true },
    href: { type: String, required: true, trim: true },
  },
  { _id: false }
);

const SiteContentSchema = new mongoose.Schema(
  {
    slug: {
      type: String,
      default: "mavix_main",
      unique: true,
    },
    brandName: { type: String, default: "Mavix", trim: true },
    primaryTagline: {
      type: String,
      default: "Connect. Share. Explore.",
      trim: true,
    },
    secondaryTagline: {
      type: String,
      default: "More than just tweets.",
      trim: true,
    },
    heroHeadline: {
      type: String,
      default: "Welcome to Mavix",
      trim: true,
    },
    heroDescription: {
      type: String,
      default:
        "Share real-time thoughts, rich media, and voice conversations across interest-driven communities.",
      trim: true,
    },
    aboutTitle: {
      type: String,
      default: "About Mavix",
      trim: true,
    },
    aboutDescription: {
      type: String,
      default:
        "Mavix is a modern microblogging platform built for fast, authentic conversations across technology, creativity, science, and culture.",
      trim: true,
    },
    platformDescription: {
      type: String,
      default:
        "Built with verified Firebase identity, Cloudinary media hosting, real-time notifications, audio tweets, and tiered creator memberships.",
      trim: true,
    },
    mission: {
      type: String,
      default:
        "Empower curious voices to connect meaningfully around shared interests without noise or friction.",
      trim: true,
    },
    vision: {
      type: String,
      default:
        "A fast, creator-friendly social square where ideas, technical craft, and community conversations thrive.",
      trim: true,
    },
    features: {
      type: [FeatureItemSchema],
      default: [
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
    },
    contactEmail: {
      type: String,
      default: "support@mavix.app",
      trim: true,
    },
    contactLocation: {
      type: String,
      default: "Chennai, India",
      trim: true,
    },
    supportHours: {
      type: String,
      default: "Mon–Sat, 9:00 AM – 7:00 PM IST",
      trim: true,
    },
    footerText: {
      type: String,
      default: "© 2026 Mavix. Connect. Share. Explore.",
      trim: true,
    },
    footerLinks: {
      type: [FooterLinkSchema],
      default: [
        { label: "About", href: "/about" },
        { label: "Plans", href: "/subscription" },
        { label: "Reset Password", href: "/forgot-password" },
      ],
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  { timestamps: true }
);

export default mongoose.models.SiteContent ||
  mongoose.model("SiteContent", SiteContentSchema);
