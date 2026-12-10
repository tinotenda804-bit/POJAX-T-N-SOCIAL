import type { Metadata } from "next";
import "./globals.css";
import SplashScreen from "@/components/SplashScreen";

export const metadata: Metadata = {
  title: {
    default: "POJAX SOCIAL",
    template: "%s | POJAX SOCIAL",
  },
  description:
    "POJAX SOCIAL — Connect. Share. Create. Learn. Grow.",
  icons: {
    icon: "/pojax-logo.jpg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-[#0b1324] font-sans text-white">
        <SplashScreen>{children}</SplashScreen>
      </body>
    </html>
  );
}