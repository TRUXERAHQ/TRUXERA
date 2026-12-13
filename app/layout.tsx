import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "TRUXERA | Fleet Operations",
  description: "Fleet operations and delivery monitoring for TRUXERA.",
};

const themeInitScript = `try{var t=localStorage.getItem("truxera-theme");document.documentElement.dataset.theme=["light","dark","binance","purple","terminal"].indexOf(t)>-1?t:"light";}catch(e){document.documentElement.dataset.theme="light";}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      data-theme="light"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
