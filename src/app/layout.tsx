import type { Metadata, Viewport } from "next";
import { Fredoka, Andika } from "next/font/google";
import "./globals.css";

// Self-hosted fonts via next/font/google (zero runtime external font requests)
const fredoka = Fredoka({
  subsets: ["latin"],
  weight: ["600"],
  variable: "--font-fredoka",
  display: "swap",
});

const andika = Andika({
  subsets: ["latin"],
  weight: ["400", "700"],
  variable: "--font-andika",
  display: "swap",
});

export const metadata: Metadata = {
  title: "KidHubby — Guided Tutoring for Young Children",
  description: "Guided daily lessons for children aged 5 to 8 (Grades 1 to 3)",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "KidHubby",
  },
};

// Removed userScalable=false to support pinch-zoom as mandated by accessibility guidelines
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#FFF8EC",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${fredoka.variable} ${andika.variable}`}>
      <head>
        <link rel="icon" href="/icons/icon-192.png" />
      </head>
      <body className="antialiased min-h-screen bg-cream text-ink font-body flex flex-col items-center">
        <div className="app-shell w-full max-w-[720px] min-h-screen flex flex-col bg-cream shadow-md">
          {children}
        </div>
        <script
          dangerouslySetInnerHTML={{
            __html: `
              if ('serviceWorker' in navigator) {
                window.addEventListener('load', function() {
                  navigator.serviceWorker.register('/sw.js');
                });
              }
            `,
          }}
        />
      </body>
    </html>
  );
}
