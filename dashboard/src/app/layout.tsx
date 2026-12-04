import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "RSCM — Kobo Data Puller",
  description: "Dashboard for pulling and monitoring RSCM survey data from KoboToolbox",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id">
      <body className="min-h-screen">{children}</body>
    </html>
  );
}
