import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { SiteHeader } from "@/components/marketing/site-header";
import { SiteFooter } from "@/components/marketing/site-footer";
import { SimulateurFacturation } from "@/components/simulateurs/simulateur-facturation";

export const metadata: Metadata = {
  title: "Combien dois-je facturer ? Simulateur gratuit — ArtisanRDV",
  description:
    "Calculez votre taux horaire, journalier ou votre chiffre d'affaires nécessaire selon votre revenu visé et votre statut (micro-entreprise, EI au réel, société). Gratuit, sans inscription.",
};

export default function SimulateurFacturationPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <main className="flex-1 bg-surface">
        <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
          <Link href="/simulateurs" className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-foreground">
            <ArrowLeft className="size-3.5" /> Tous les simulateurs
          </Link>
          <h1 className="mt-2 text-2xl font-semibold text-foreground sm:text-3xl">Combien dois-je facturer ?</h1>
          <p className="mt-3 max-w-2xl text-muted">
            Indiquez le revenu net que vous visez chaque mois, votre statut et votre rythme de travail : on calcule
            le chiffre d&apos;affaires, le taux journalier et le taux horaire nécessaires.
          </p>
          <div className="mt-6">
            <SimulateurFacturation />
          </div>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
