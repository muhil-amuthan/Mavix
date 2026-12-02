import type { Metadata, Viewport } from "next";
import Script from "next/script";
import "./globals.css";
import I18nProvider from "@/components/I18nProvider";
import ChromeOtpModal from "@/components/ChromeOtpModal";
import { ThemeProvider } from "@/context/ThemeContext";
import { AuthProvider } from "@/context/AuthContext";
import { MAVIX_BRAND } from "@/lib/brand";

export const metadata: Metadata = {
  title: MAVIX_BRAND.metadata.title,
  description: MAVIX_BRAND.metadata.description,
  applicationName: MAVIX_BRAND.name,
  keywords: ["Mavix", "social", "microblogging", "tweets", "community"],
  icons: {
    icon: [{ url: "/mavix-icon.svg", type: "image/svg+xml" }],
    shortcut: "/mavix-icon.svg",
    apple: "/mavix-icon.svg",
  },
  openGraph: {
    title: MAVIX_BRAND.metadata.title,
    description: MAVIX_BRAND.metadata.description,
    siteName: MAVIX_BRAND.name,
    type: "website",
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: MAVIX_BRAND.colors.midnight },
    { media: "(prefers-color-scheme: light)", color: MAVIX_BRAND.colors.snow },
  ],
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var t=localStorage.getItem('mavix-theme');if(t==='light'||t==='dark'){document.documentElement.classList.remove('dark','light');document.documentElement.classList.add(t);document.documentElement.style.colorScheme=t;}}catch(e){}`,
          }}
        />
      </head>
      <body className="min-h-screen bg-background text-foreground antialiased">
        <ThemeProvider>
          <AuthProvider>
            <I18nProvider>
              {children}
              <ChromeOtpModal />
            </I18nProvider>
          </AuthProvider>
        </ThemeProvider>

        <Script
          src="https://checkout.razorpay.com/v1/checkout.js"
          strategy="lazyOnload"
        />
      </body>
    </html>
  );
}
