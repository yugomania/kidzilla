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
  title: "Kidzilla — Guided Learning for Young Children",
  description: "Guided daily Mathematics and English lessons for children aged 5 to 8 (Grades 1 to 3)",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Kidzilla",
  },
};

// Pinch-zoom remains enabled for accessibility
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#FFF8E7",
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
      <body className="antialiased min-h-screen bg-cream text-ink font-body flex flex-col">
        <div className="app-shell w-full min-h-screen flex flex-col bg-cream">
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
