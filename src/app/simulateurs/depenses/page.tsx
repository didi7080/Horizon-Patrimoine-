import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { SiteHeader } from "@/components/marketing/site-header";
import { SiteFooter } from "@/components/marketing/site-footer";
import { SimulateurDepenses } from "@/components/simulateurs/simulateur-depenses";

export const metadata: Metadata = {
  title: "Combien puis-je dépenser ? Simulateur gratuit — ArtisanRDV",
  description:
    "Calculez ce qu'il vous reste réellement après cotisations sociales et impôt, à partir de votre chiffre d'affaires en micro-entreprise. Gratuit, sans inscription.",
};

export default function SimulateurDepensesPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <main className="flex-1 bg-surface">
        <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
          <Link href="/simulateurs" className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-foreground">
            <ArrowLeft className="size-3.5" /> Tous les simulateurs
          </Link>
          <h1 className="mt-2 text-2xl font-semibold text-foreground sm:text-3xl">Combien puis-je dépenser ?</h1>
          <p className="mt-3 max-w-2xl text-muted">
            Indiquez votre chiffre d&apos;affaires mensuel et votre activité : on calcule ce qu&apos;il vous reste
            réellement une fois les cotisations (et l&apos;impôt, si vous êtes au versement libératoire) retirés.
          </p>
          <div className="mt-6">
            <SimulateurDepenses />
          </div>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
