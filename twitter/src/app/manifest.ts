import type { MetadataRoute } from "next";
import { MAVIX_BRAND } from "@/lib/brand";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: MAVIX_BRAND.metadata.title,
    short_name: MAVIX_BRAND.name,
    description: MAVIX_BRAND.metadata.description,
    start_url: "/",
    display: "standalone",
    background_color: MAVIX_BRAND.colors.midnight,
    theme_color: MAVIX_BRAND.colors.primaryBlue,
    icons: [
      {
        src: "/mavix-icon.svg",
        sizes: "any",
        type: "image/svg+xml",
      },
    ],
  };
}
