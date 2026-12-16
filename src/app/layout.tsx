import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { Toaster } from "@/components/ui/toaster";
import { ThemeProvider } from "@/components/theme-provider";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "AVYLISTEN — Écoutez vos documents",
    template: "%s · AVYLISTEN",
  },
  description:
    "Transformez vos PDF, Word, TXT et Markdown en audio. Choisissez votre voix, votre langue, votre vitesse, et écoutez vos documents n'importe où.",
  applicationName: "AVYLISTEN",
  keywords: [
    "AVYLISTEN",
    "lecture audio",
    "text to speech",
    "synthèse vocale",
    "PDF audio",
    "livre audio",
    "accessibilité",
  ],
  authors: [{ name: "AVYLISTEN" }],
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "AVYLISTEN",
  },
  openGraph: {
    title: "AVYLISTEN — Écoutez vos documents",
    description:
      "Vos documents PDF, Word et texte transformés en audio, avec des voix naturelles et un contrôle total.",
    siteName: "AVYLISTEN",
    type: "website",
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#059669" },
    { media: "(prefers-color-scheme: dark)", color: "#0a1210" },
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="fr" suppressHydrationWarning>
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased bg-background text-foreground`}
      >
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          {children}
          <Toaster />
        </ThemeProvider>
      </body>
    </html>
  );
}
