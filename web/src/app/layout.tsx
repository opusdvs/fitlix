import type { Metadata } from "next";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { ThemeDocument } from "../shared/ui/theme";
import "@fontsource-variable/manrope";
import "@fontsource/ibm-plex-mono/500.css";
import "../shared/ui/tokens.css";
import "./globals.css";

export const metadata: Metadata = {
  title: process.env.NODE_ENV === "development" ? "Fitlix — Окружение разработки" : "Fitlix",
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const cookie = "__Host-fitlix_theme";
  const saved = (await cookies()).get(cookie)?.value;
  return (
    <ThemeDocument
      cookie={cookie}
      initial={saved === "light" || saved === "dark" ? saved : undefined}
    >
      {children}
    </ThemeDocument>
  );
}
