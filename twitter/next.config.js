/** @type {import('next').NextConfig} */
const nextConfig = {
  // ── Environment variables passed to the browser bundle ──────────────────────
  // All NEXT_PUBLIC_* vars in .env.local are automatically available; listing
  // them here additionally for explicit documentation.
  env: {
    NEXT_PUBLIC_BACKEND_URL: process.env.NEXT_PUBLIC_BACKEND_URL,
  },

  // ── Google Fonts ─────────────────────────────────────────────────────────────
  // optimizeFonts: false avoids a build-time network fetch to fonts.googleapis.com.
  // The Inter font will still load at runtime from Google CDN in the browser.
  optimizeFonts: false,

  // ── Allowed image hosts ───────────────────────────────────────────────────────
  images: {
    domains: [
      "res.cloudinary.com",        // Mavix Cloudinary CDN
      "images.unsplash.com",
      "images.pexels.com",         // default avatar
      "i.ibb.co",                  // legacy imgbb tweets
      "lh3.googleusercontent.com", // Google profile photos
    ],
  },
};

module.exports = nextConfig;
