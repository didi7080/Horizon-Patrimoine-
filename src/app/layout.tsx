import type { Metadata, Viewport } from "next";
import { Geist } from "next/font/google";
import { Toaster } from "sonner";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "ArtisanRDV — Rendez-vous et gestion d'entreprise pour les artisans",
  description:
    "ArtisanRDV réunit la prise de rendez-vous en ligne et la gestion de votre entreprise : devis, factures électroniques, chantiers, équipe et dépenses. Le Doctolib des artisans.",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "ArtisanRDV",
  },
};

export const viewport: Viewport = {
  themeColor: "#1d6f5c",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="fr" className={`${geistSans.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col bg-background text-foreground">
        {children}
        <Toaster position="top-center" richColors closeButton />
      </body>
    </html>
  );
}
