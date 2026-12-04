import type { Metadata } from "next";
import Link from "next/link";
import { Calculator, PiggyBank, Receipt } from "lucide-react";
import { SiteHeader } from "@/components/marketing/site-header";
import { SiteFooter } from "@/components/marketing/site-footer";
import { Card } from "@/components/ui/card";

export const metadata: Metadata = {
  title: "Simulateurs gratuits pour artisans et indépendants — ArtisanRDV",
  description:
    "Calculez gratuitement votre taux horaire, ce qu'il vous reste après charges, ou quand vous allez dépasser le seuil de TVA. Sans inscription.",
};

const SIMULATEURS = [
  {
    href: "/simulateurs/facturation",
    icone: Calculator,
    titre: "Combien dois-je facturer ?",
    description: "Votre taux horaire, journalier ou votre chiffre d'affaires nécessaire selon le revenu visé.",
  },
  {
    href: "/simulateurs/depenses",
    icone: PiggyBank,
    titre: "Combien puis-je dépenser ?",
    description: "Ce qu'il vous reste réellement après cotisations et impôt, à partir de votre chiffre d'affaires.",
  },
  {
    href: "/simulateurs/tva",
    icone: Receipt,
    titre: "Quand vais-je dépasser le seuil de TVA ?",
    description: "Estimez le mois où vous basculerez à la TVA selon votre rythme de facturation.",
  },
];

export default function SimulateursPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <main className="flex-1 bg-surface">
        <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
          <h1 className="text-2xl font-semibold text-foreground sm:text-3xl">
            Simulateurs gratuits pour artisans et indépendants
          </h1>
          <p className="mt-3 max-w-2xl text-muted">
            Trois outils rapides, sans inscription, pour y voir clair sur votre activité.
          </p>

          <div className="mt-8 space-y-4">
            {SIMULATEURS.map((s) => (
              <Link key={s.href} href={s.href}>
                <Card className="flex items-start gap-4 p-5 transition hover:border-brand">
                  <s.icone className="mt-0.5 size-6 shrink-0 text-brand" />
                  <div>
                    <h2 className="font-semibold text-foreground">{s.titre}</h2>
                    <p className="mt-1 text-sm text-muted">{s.description}</p>
                  </div>
                </Card>
              </Link>
            ))}
          </div>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
