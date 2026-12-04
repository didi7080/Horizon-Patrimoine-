import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { SiteHeader } from "@/components/marketing/site-header";
import { SiteFooter } from "@/components/marketing/site-footer";
import { SimulateurTva } from "@/components/simulateurs/simulateur-tva";

export const metadata: Metadata = {
  title: "Quand vais-je dépasser le seuil de TVA ? Simulateur gratuit — ArtisanRDV",
  description:
    "Estimez le mois où vous basculerez à la TVA, selon votre chiffre d'affaires cumulé et votre rythme de facturation. Gratuit, sans inscription.",
};

export default function SimulateurTvaPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <main className="flex-1 bg-surface">
        <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
          <Link href="/simulateurs" className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-foreground">
            <ArrowLeft className="size-3.5" /> Tous les simulateurs
          </Link>
          <h1 className="mt-2 text-2xl font-semibold text-foreground sm:text-3xl">
            Quand vais-je dépasser le seuil de TVA ?
          </h1>
          <p className="mt-3 max-w-2xl text-muted">
            Indiquez votre chiffre d&apos;affaires cumulé depuis janvier et votre rythme mensuel moyen : on estime le
            moment où vous basculerez à la TVA.
          </p>
          <div className="mt-6">
            <SimulateurTva />
          </div>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
