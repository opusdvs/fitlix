import type { Metadata } from "next";
import type { ReactNode } from "react";
import "@fontsource-variable/manrope";
import "@fontsource/ibm-plex-mono/500.css";
import "../shared/ui/tokens.css";
import "./globals.css";

export const metadata: Metadata = {
  title: process.env.NODE_ENV === "development" ? "Fitlix — Окружение разработки" : "Fitlix",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ru">
      <body>{children}</body>
    </html>
  );
}
