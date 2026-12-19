import Link from "next/link";
import { BookmarkPlus, FileText, Receipt, Repeat, TrendingDown, TrendingUp } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getEntrepriseContext } from "@/lib/dashboard/context";
import { createAdminClient } from "@/lib/supabase/admin";
import { DocumentFormDialog } from "@/components/dashboard/documents/document-form-dialog";
import { calculerTotaux, type LigneDocument } from "@/lib/documents/types";
import { calculerResumePeriode } from "@/lib/documents/resume-periode";
import { formatPrix, formatDateCourte } from "@/lib/utils";

export const revalidate = 0;

const LABELS_STATUT: Record<string, { label: string; variant: "success" | "warning" | "danger" | "info" | "neutral" }> = {
  brouillon: { label: "Brouillon", variant: "neutral" },
  envoye: { label: "Envoyé", variant: "info" },
  envoyee: { label: "Envoyée", variant: "info" },
  accepte: { label: "Accepté", variant: "success" },
  refuse: { label: "Refusé", variant: "danger" },
  payee: { label: "Payée", variant: "success" },
};

export default async function DocumentsPage() {
  const { entreprise } = await getEntrepriseContext();
  const admin = createAdminClient();

  const [{ data: documents }, { data: clients }] = admin
    ? await Promise.all([
        admin.from("documents").select("*").eq("entreprise_id", entreprise.id).order("created_at", { ascending: false }),
        admin.from("clients").select("id, nom").eq("entreprise_id", entreprise.id).order("nom"),
      ])
    : [{ data: null }, { data: null }];

  const devis = (documents ?? []).filter((d) => d.type === "devis");
  const factures = (documents ?? []).filter((d) => d.type === "facture");

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">Devis & factures</h1>
          <p className="mt-1 text-muted">
            Vos documents commerciaux, avec les mentions légales obligatoires et une numérotation continue.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href="/dashboard/factures-recurrentes">
              <Repeat className="size-3.5" /> Factures récurrentes
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href="/dashboard/documents/bibliotheque">
              <BookmarkPlus className="size-3.5" /> Bibliothèque de lignes
            </Link>
          </Button>
        </div>
      </div>

      {!entreprise.superpdp_connecte_le && (
        <div className="rounded-lg border border-brand/30 bg-brand/5 px-4 py-3 text-sm">
          <p className="text-foreground">
            <span className="font-medium">Facturation électronique :</span> obligatoire progressivement d’ici 2027. Activez-la
            gratuitement en quelques minutes pour envoyer vos factures automatiquement, conformes, depuis ArtisanRDV.
          </p>
          <Link href="/dashboard/reglages#facturation-electronique" className="mt-1 inline-block font-medium text-brand underline">
            Activer dans Réglages →
          </Link>
        </div>
      )}

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-medium text-foreground">Devis</h2>
          <DocumentFormDialog type="devis" clients={clients ?? []} />
        </div>
        <ResumePeriodeCarte resume={calculerResumePeriode(documents ?? [], "devis")} libelleEnAttente="En attente de réponse" />
        <ListeDocuments documents={devis} />
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-medium text-foreground">Factures</h2>
          <DocumentFormDialog type="facture" clients={clients ?? []} />
        </div>
        <ResumePeriodeCarte resume={calculerResumePeriode(documents ?? [], "facture")} libelleEnAttente="En attente de paiement" />
        <ListeDocuments documents={factures} />
      </section>
    </div>
  );
}

function ResumePeriodeCarte({
  resume,
  libelleEnAttente,
}: {
  resume: { totalMoisCourantTTC: number; tendancePourcent: number | null; totalEnAttenteTTC: number };
  libelleEnAttente: string;
}) {
  return (
    <Card className="flex flex-wrap gap-6 p-4">
      <div>
        <p className="text-xs text-muted">Ce mois-ci</p>
        <p className="flex items-center gap-1.5 text-lg font-semibold text-foreground">
          {formatPrix(resume.totalMoisCourantTTC)}
          {resume.tendancePourcent !== null && (
            <span
              className={`inline-flex items-center gap-0.5 text-xs font-medium ${
                resume.tendancePourcent >= 0 ? "text-success" : "text-danger"
              }`}
            >
              {resume.tendancePourcent >= 0 ? <TrendingUp className="size-3.5" /> : <TrendingDown className="size-3.5" />}
              {Math.abs(resume.tendancePourcent)} %
            </span>
          )}
        </p>
      </div>
      <div>
        <p className="text-xs text-muted">{libelleEnAttente}</p>
        <p className="text-lg font-semibold text-foreground">{formatPrix(resume.totalEnAttenteTTC)}</p>
      </div>
    </Card>
  );
}

function ListeDocuments({
  documents,
}: {
  documents: { id: string; type: string; numero: string; statut: string; client_nom: string; date_emission: string; lignes: unknown }[];
}) {
  if (documents.length === 0) {
    return <Card className="p-8 text-center text-sm text-muted">Aucun document pour le moment.</Card>;
  }
  return (
    <div className="space-y-2">
      {documents.map((d) => {
        const totaux = calculerTotaux((d.lignes as LigneDocument[] | null) ?? []);
        const statut = LABELS_STATUT[d.statut] ?? { label: d.statut, variant: "neutral" as const };
        return (
          <Link key={d.id} href={`/dashboard/documents/${d.id}`}>
            <Card className="flex items-center justify-between gap-3 p-4 transition-colors hover:border-brand">
              <div className="flex items-center gap-3">
                {d.type === "devis" ? (
                  <FileText className="size-5 text-brand" />
                ) : (
                  <Receipt className="size-5 text-brand" />
                )}
                <div>
                  <p className="font-medium text-foreground">
                    {d.numero} · {d.client_nom}
                  </p>
                  <p className="text-sm text-muted">
                    {formatDateCourte(d.date_emission)} · {formatPrix(totaux.totalTTC)} TTC
                  </p>
                </div>
              </div>
              <Badge variant={statut.variant}>{statut.label}</Badge>
            </Card>
          </Link>
        );
      })}
    </div>
  );
}
