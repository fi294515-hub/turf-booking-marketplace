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
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-slate-50 text-slate-900 font-sans selection:bg-emerald-100 selection:text-emerald-900">
        {children}
      </body>
    </html>
  );
}
