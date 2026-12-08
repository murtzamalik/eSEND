import type { Metadata } from "next";
import { Figtree, Sora } from "next/font/google";
import "./globals.css";

const display = Sora({
  subsets: ["latin"],
  variable: "--font-display",
  weight: ["500", "600", "700"],
});

const body = Figtree({
  subsets: ["latin"],
  variable: "--font-body",
  weight: ["400", "500", "600", "700"],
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
