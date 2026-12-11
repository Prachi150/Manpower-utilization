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
  title: "Manpower Visibility",
  description: "Who is running which reliability tests, and how much of their time is covered",
};

/**
 * Lays the page out for a 1920 px wide screen and scales it to fit narrower ones (1024 px and up), so a laptop at
 * 100% browser zoom shows as many cards as a large monitor: what LG saw at 67% zoom. Set before the first paint,
 * and again when the window is resized. Below 1024 px (tablets, phones) the page is not scaled.
 * The window's own width (outerWidth) is measured, not the page's (innerWidth): browser zoom changes the page's
 * width but not the window's, so Ctrl +/- still zooms in and out on top of this.
 */
const FIT_TO_WIDTH = `(function(){var W=1920,MIN=1024;function fit(){var w=window.outerWidth||window.innerWidth;document.documentElement.style.zoom=w>=MIN&&w<W?String(w/W):'';}fit();window.addEventListener('resize',fit);})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
      // The zoom style is set by FIT_TO_WIDTH before React hydrates.
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: FIT_TO_WIDTH }} />
      </head>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
