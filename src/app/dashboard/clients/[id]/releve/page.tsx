import { notFound } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { BoutonImprimer } from "@/components/dashboard/outils/bouton-imprimer";
import { getEntrepriseContext } from "@/lib/dashboard/context";
import { createAdminClient } from "@/lib/supabase/admin";
import { calculerTotaux, type LigneDocument } from "@/lib/documents/types";
import { formatPrix, formatDateCourte } from "@/lib/utils";

export const revalidate = 0;

const LABELS_STATUT: Record<string, { label: string; variant: "success" | "neutral" }> = {
  brouillon: { label: "Brouillon", variant: "neutral" },
  envoyee: { label: "En attente", variant: "neutral" },
  payee: { label: "Payée", variant: "success" },
};

export default async function RelevéClientPage({ params }: PageProps<"/dashboard/clients/[id]/releve">) {
  const { id } = await params;
  const { entreprise } = await getEntrepriseContext();
  const admin = createAdminClient();
  if (!admin) notFound();

  const { data: client } = await admin.from("clients").select("id, nom, email, telephone").eq("id", id).eq("entreprise_id", entreprise.id).maybeSingle();
  if (!client) notFound();

  const { data: factures } = await admin
    .from("documents")
    .select("id, numero, statut, lignes, date_emission")
    .eq("client_id", id)
    .eq("entreprise_id", entreprise.id)
    .eq("type", "facture")
    .order("date_emission");

  const lignesFactures = (factures ?? []).map((f) => ({
    ...f,
    totaux: calculerTotaux((f.lignes as LigneDocument[] | null) ?? []),
  }));

  const totalFactureTTC = lignesFactures.reduce((s, f) => s + f.totaux.totalTTC, 0);
  const totalEncaisseTTC = lignesFactures.filter((f) => f.statut === "payee").reduce((s, f) => s + f.totaux.totalTTC, 0);
  const totalImpayeTTC = totalFactureTTC - totalEncaisseTTC;

  return (
    <div className="max-w-3xl space-y-6">
      <Link
        href={`/dashboard/clients/${id}`}
        className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-foreground print:hidden"
      >
        <ArrowLeft className="size-3.5" /> Retour à la fiche client
      </Link>

      <div className="space-y-6 rounded-xl border border-border bg-background p-8 text-sm print:border-none print:p-0">
        <div className="flex items-center justify-between border-b border-border pb-4">
          <div>
            <p className="text-lg font-semibold text-foreground">Relevé de compte</p>
            <p className="text-muted">
              {client.nom} — {entreprise.nom}
            </p>
          </div>
          <BoutonImprimer />
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div className="rounded-lg bg-surface p-3">
            <p className="text-xs text-muted">Total facturé</p>
            <p className="text-lg font-semibold text-foreground">{formatPrix(totalFactureTTC)}</p>
          </div>
          <div className="rounded-lg bg-surface p-3">
            <p className="text-xs text-muted">Encaissé</p>
            <p className="text-lg font-semibold text-foreground">{formatPrix(totalEncaisseTTC)}</p>
          </div>
          <div className="rounded-lg bg-brand-light p-3">
            <p className="text-xs text-muted">Reste dû</p>
            <p className="text-lg font-semibold text-brand-dark">{formatPrix(totalImpayeTTC)}</p>
          </div>
        </div>

        <div>
          <h2 className="mb-2 font-medium text-foreground">Factures</h2>
          {lignesFactures.length > 0 ? (
            <table className="w-full">
              <thead>
                <tr className="border-b border-border text-left text-muted">
                  <th className="py-1.5">N°</th>
                  <th className="py-1.5">Date</th>
                  <th className="py-1.5 text-right">Total TTC</th>
                  <th className="py-1.5 text-right">Statut</th>
                </tr>
              </thead>
              <tbody>
                {lignesFactures.map((f) => {
                  const statut = LABELS_STATUT[f.statut] ?? { label: f.statut, variant: "neutral" as const };
                  return (
                    <tr key={f.id} className="border-b border-border last:border-0">
                      <td className="py-1.5 text-foreground">{f.numero}</td>
                      <td className="py-1.5 text-foreground">{formatDateCourte(f.date_emission)}</td>
                      <td className="py-1.5 text-right text-foreground">{formatPrix(f.totaux.totalTTC)}</td>
                      <td className="py-1.5 text-right">
                        <Badge variant={statut.variant}>{statut.label}</Badge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <p className="text-muted">Aucune facture pour ce client.</p>
          )}
        </div>
      </div>
    </div>
  );
}
