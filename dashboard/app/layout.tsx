import type { Metadata } from "next";
import { Pixelify_Sans, Press_Start_2P, VT323 } from "next/font/google";
import { THEME_BOOT_SCRIPT } from "./_lib/theme";
import "./globals.css";

// Retro pixel fonts:
//   Press Start 2P - titles and labels (font-pixel)
//   Pixelify Sans  - body text, readable at normal sizes (font-sans)
//   VT323          - numbers and dialog text (font-readout)
const pixel = Press_Start_2P({ weight: "400", subsets: ["latin"], variable: "--font-press" });
const body = Pixelify_Sans({ subsets: ["latin"], variable: "--font-pixelify" });
const readout = VT323({ weight: "400", subsets: ["latin"], variable: "--font-vt" });

export const metadata: Metadata = {
  title: "Digital Pot",
  description: "Monitor and talk to your plants",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${pixel.variable} ${body.variable} ${readout.variable} h-full`}
      suppressHydrationWarning // the theme script below adjusts <html> before React loads
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
      </head>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
