import type { Metadata } from "next";
import "./globals.css";

import { APP_NAME } from "@/lib/config/constants";

export const metadata: Metadata = {
  title: {
    default: `${APP_NAME} — Football Turf Booking Marketplace in Bangladesh`,
    template: `%s | ${APP_NAME}`,
  },
  description:
    "Discover, compare, and book verified football turfs across Bangladesh with real-time slot availability, direct owner payment verification, and transparent booking tracking.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="dark h-full antialiased">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:ital,wght@0,700;0,800;0,900;1,700;1,800;1,900&family=JetBrains+Mono:wght@500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=Space+Grotesk:wght@600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-full flex flex-col bg-paper text-ink font-sans selection:bg-lime selection:text-paper">
        {children}
      </body>
    </html>
  );
}
