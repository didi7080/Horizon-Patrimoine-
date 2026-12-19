import Link from "next/link";
import { BarChart3, CheckCircle2, Clock, Euro, Wallet, XCircle } from "lucide-react";
import { Card } from "@/components/ui/card";
import { getEntrepriseContext } from "@/lib/dashboard/context";
import { createAdminClient } from "@/lib/supabase/admin";
import { calculerRapport, type Periode } from "@/lib/rapports/calculs";
import { BarresEmpilees } from "@/components/dashboard/rapports/barres-empilees";
import { DonutChart } from "@/components/dashboard/rapports/donut-chart";
import { formatPrix } from "@/lib/utils";

export const revalidate = 0;

const LABELS_PERIODE: Record<Periode, string> = { mois: "Ce mois-ci", trimestre: "3 derniers mois", annee: "12 derniers mois" };
const LABELS_DEVIS: Record<string, { label: string; icon: typeof CheckCircle2 }> = {
  accepte: { label: "Acceptés", icon: CheckCircle2 },
  envoye: { label: "En attente", icon: Clock },
  refuse: { label: "Refusés", icon: XCircle },
};

export default async function RapportsPage({ searchParams }: PageProps<"/dashboard/rapports">) {
  const params = await searchParams;
  const periodeParam = typeof params.periode === "string" ? params.periode : "mois";
  const periode: Periode = periodeParam === "trimestre" || periodeParam === "annee" ? periodeParam : "mois";

  const { entreprise } = await getEntrepriseContext();
  const admin = createAdminClient();

  const [{ data: documents }, { data: depenses }] = admin
    ? await Promise.all([
        admin
          .from("documents")
          .select("type, statut, date_emission, client_id, client_nom, lignes")
          .eq("entreprise_id", entreprise.id),
        admin.from("depenses").select("date, statut, categorie, montant_cents").eq("entreprise_id", entreprise.id),
      ])
    : [{ data: null }, { data: null }];

  const rapport = calculerRapport(documents ?? [], depenses ?? [], periode);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">Rapports</h1>
          <p className="mt-1 text-muted">Vue d&apos;ensemble de votre activité, {entreprise.nom}.</p>
        </div>
        <div className="inline-flex rounded-lg border border-border-strong p-0.5 text-sm">
          {(Object.keys(LABELS_PERIODE) as Periode[]).map((p) => (
            <Link
              key={p}
              href={`/dashboard/rapports?periode=${p}`}
              className={`rounded-md px-3 py-1.5 ${p === periode ? "bg-brand text-white" : "text-muted hover:text-foreground"}`}
            >
              {LABELS_PERIODE[p]}
            </Link>
          ))}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <Card className="p-4">
          <p className="flex items-center gap-1.5 text-xs text-muted">
            <Euro className="size-3.5" /> Facturé
          </p>
          <p className="mt-1 text-xl font-semibold text-foreground">{formatPrix(rapport.totalFactureTTC)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted">Encaissé</p>
          <p className="mt-1 text-xl font-semibold text-success">{formatPrix(rapport.totalEncaisseTTC)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted">En attente</p>
          <p className="mt-1 text-xl font-semibold text-warning">{formatPrix(rapport.totalImpayeTTC)}</p>
        </Card>
        <Card className="p-4">
          <p className="flex items-center gap-1.5 text-xs text-muted">
            <Wallet className="size-3.5" /> Dépenses
          </p>
          <p className="mt-1 text-xl font-semibold text-foreground">{formatPrix(rapport.totalDepenses)}</p>
        </Card>
        <Card className="p-4 bg-brand-light">
          <p className="text-xs text-muted">Résultat net</p>
          <p className="mt-1 text-xl font-semibold text-brand-dark">{formatPrix(rapport.resultatNet)}</p>
        </Card>
      </div>

      <Card className="p-5">
        <div className="mb-4 flex items-center gap-2 text-sm font-medium text-foreground">
          <BarChart3 className="size-4 text-brand" /> Facturé par mois — 12 derniers mois
        </div>
        <BarresEmpilees points={rapport.parMois} formatValeur={formatPrix} />
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-5">
          <p className="mb-4 text-sm font-medium text-foreground">Chiffre d&apos;affaires par client</p>
          <DonutChart parts={rapport.parClient.map((c) => ({ label: c.nom, valeur: c.montantTTC }))} formatValeur={formatPrix} />
        </Card>
        <Card className="p-5">
          <p className="mb-4 text-sm font-medium text-foreground">Dépenses par catégorie</p>
          <DonutChart
            parts={rapport.parCategorieDepense.map((c) => ({ label: c.categorie, valeur: c.montantCents }))}
            formatValeur={formatPrix}
          />
        </Card>
      </div>

      <Card className="p-5">
        <p className="mb-4 text-sm font-medium text-foreground">Devis</p>
        <div className="grid grid-cols-3 gap-4">
          {(["accepte", "envoye", "refuse"] as const).map((statut) => {
            const { label, icon: Icon } = LABELS_DEVIS[statut];
            return (
              <div key={statut} className="flex items-center gap-2">
                <Icon className="size-4 text-brand" />
                <div>
                  <p className="text-xs text-muted">{label}</p>
                  <p className="text-lg font-semibold text-foreground">{rapport.devisParStatut[statut] ?? 0}</p>
                </div>
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}
