import type { Metadata } from "next";
import localFont from "next/font/local";
import { ClerkProvider } from "@clerk/nextjs";
import Footer from "../components/layout/Footer";
import ShopProviders from "../components/shop/ShopProviders";
import "./globals.css";
import { LegalModalProvider } from "../components/legal/LegalModal";
import SmoothScroll from "../components/layout/SmoothScroll";

const joan = localFont({
  src: "../public/fonts/Joan-Regular.ttf",
  variable: "--font-joan",
  display: "swap",
});

const yaldevi = localFont({
  src: [
    {
      path: "../public/fonts/YaldeviColombo-ExtraLight.ttf",
      weight: "200",
    },
    {
      path: "../public/fonts/YaldeviColombo-Light.ttf",
      weight: "300",
    },
    {
      path: "../public/fonts/YaldeviColombo-Regular.ttf",
      weight: "400",
    },
    {
      path: "../public/fonts/YaldeviColombo-Medium.ttf",
      weight: "500",
    },
    {
      path: "../public/fonts/YaldeviColombo-SemiBold.ttf",
      weight: "600",
    },
    {
      path: "../public/fonts/YaldeviColombo-Bold.ttf",
      weight: "700",
    },
  ],
  variable: "--yaldevi-font",
  display: "swap",
});

const lindenHill = localFont({
  src: [
    {
      path: "../public/fonts/LindenHill-Regular.ttf",
      weight: "400",
      style: "normal",
    },
    {
      path: "../public/fonts/LindenHill-Italic.ttf",
      weight: "400",
      style: "italic",
    },
  ],
  variable: "--font-linden",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Kirthya",
  description: "Discover Kirthya collections",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <ClerkProvider>
      <html lang="en">
        <body
          className={`${joan.variable} ${yaldevi.variable} ${lindenHill.variable}`}
        >
          <SmoothScroll>
            <ShopProviders>
              <LegalModalProvider>
                {children}
                <Footer />
              </LegalModalProvider>
            </ShopProviders>
          </SmoothScroll>
        </body>
      </html>
    </ClerkProvider>
  );
}