import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";

// Fonts are kept in the repo (variable Sora and Figtree, latin subset, SIL Open Font License) so the
// build never has to download them from Google Fonts.
const display = localFont({
  src: "./fonts/sora-latin.woff2",
  variable: "--font-display",
  weight: "500 700",
  display: "swap",
});

const body = localFont({
  src: "./fonts/figtree-latin.woff2",
  variable: "--font-body",
  weight: "400 700",
  display: "swap",
});

export const metadata: Metadata = {
  title: "eSEND — Live EHCP delivery",
  description: "Live record of EHCP provision and impact for UK schools",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-GB">
      <body className={`${display.variable} ${body.variable} min-h-screen antialiased`}>{children}</body>
    </html>
  );
}
