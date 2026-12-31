import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import Script from "next/script";
import { Toaster } from "sonner";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { AssistantLauncher } from "@/components/assistant/launcher";
import { ConfirmProvider } from "@/components/confirm-dialog";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-jakarta",
  display: "swap",
});

export const viewport: Viewport = { themeColor: "#013a65" };

export const metadata: Metadata = {
  title: { default: "CareSlot | Book clinic appointments in Karachi", template: "%s | CareSlot" },
  description: "See when Karachi clinic doctors are really free, hold a time online, and move or cancel it up to two hours before the visit.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={`${jakarta.variable} font-sans antialiased`}>
        <Script id="careslot-js-flag" strategy="beforeInteractive">
          {"document.documentElement.classList.add('js');"}
        </Script>
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-primary-foreground"
        >
          Skip to content
        </a>
        <ConfirmProvider>
          <SiteHeader />
          <main id="main-content" tabIndex={-1} className="outline-none">
            {children}
          </main>
          <SiteFooter />
          <AssistantLauncher />
        </ConfirmProvider>
        <Toaster theme="light" position="top-right" offset={{ top: 86, right: 24 }} mobileOffset={{ top: 82 }} richColors className="site-toaster" />
      </body>
    </html>
  );
}