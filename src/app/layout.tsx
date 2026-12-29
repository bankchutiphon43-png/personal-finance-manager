import type { Metadata, Viewport } from "next";
import "./globals.css";
import { FinanceProvider } from "@/components/FinanceProvider";

export const metadata: Metadata = {
  title: "MoneyFlow — จัดการการเงินส่วนตัว",
  description:
    "เว็บแอปบันทึกรายรับ-รายจ่าย วางแผนงบประมาณ เป้าหมายการออม และวิเคราะห์การเงินส่วนตัว รองรับมือถือและคอมพิวเตอร์",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "MoneyFlow",
  },
  icons: {
    icon: "/icons/icon-192.svg",
    apple: "/icons/icon-192.svg",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#2563EB" },
    { media: "(prefers-color-scheme: dark)", color: "#090E1A" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="th" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Thai:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-dvh bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
        <FinanceProvider>{children}</FinanceProvider>
      </body>
    </html>
  );
}
