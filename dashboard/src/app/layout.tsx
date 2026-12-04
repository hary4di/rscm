import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "RSCM — Penarik Data Kobo",
  description: "Dasbor penarik dan pemantau data survei RSCM dari KoboToolbox",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id">
      <body className="min-h-screen">{children}</body>
    </html>
  );
}
