import type { Metadata } from "next";
import { Anton, Inter } from "next/font/google";
import { BRAND } from "@/config/brand";
import "./globals.css";

const anton = Anton({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-anton",
  display: "swap",
});

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: `${BRAND.displayName} — Automated Party DJ`,
  description: BRAND.description,
  openGraph: {
    title: `${BRAND.displayName} — Automated Party DJ`,
    description: BRAND.description,
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: `${BRAND.displayName} — Automated Party DJ`,
    description: BRAND.description,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${anton.variable} ${inter.variable} antialiased`}
    >
      <body className="min-h-dvh bg-ink font-sans text-white">
        {children}
      </body>
    </html>
  );
}
