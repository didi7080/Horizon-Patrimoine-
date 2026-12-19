import { Card } from "@/components/ui/card";
import { getEntrepriseContext } from "@/lib/dashboard/context";
import { createAdminClient } from "@/lib/supabase/admin";
import { FactureRecurrenteFormDialog } from "@/components/dashboard/factures-recurrentes/facture-recurrente-form-dialog";
import { FactureRecurrenteCarte } from "@/components/dashboard/factures-recurrentes/facture-recurrente-carte";

export const revalidate = 0;

export default async function FacturesRecurrentesPage() {
  const { entreprise } = await getEntrepriseContext();
  const admin = createAdminClient();

  const [{ data: factures }, { data: clients }] = admin
    ? await Promise.all([
        admin
          .from("factures_recurrentes")
          .select("id, titre, intervalle, prochaine_generation, active, derniere_generation_le, lignes, client:clients(nom)")
          .eq("entreprise_id", entreprise.id)
          .order("created_at", { ascending: false }),
        admin.from("clients").select("id, nom").eq("entreprise_id", entreprise.id).order("nom"),
      ])
    : [{ data: null }, { data: null }];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">Factures récurrentes</h1>
          <p className="mt-1 text-muted">
            Pour un contrat d&apos;entretien ou un abonnement : la facture est générée et envoyée automatiquement à chaque
            échéance, sans action de votre part.
          </p>
        </div>
        <FactureRecurrenteFormDialog clients={clients ?? []} />
      </div>

      {factures && factures.length > 0 ? (
        <div className="space-y-2">
          {factures.map((f) => (
            <FactureRecurrenteCarte
              key={f.id}
              facture={{
                id: f.id,
                titre: f.titre,
                client_nom: (f.client as unknown as { nom: string } | null)?.nom ?? "—",
                intervalle: f.intervalle,
                prochaine_generation: f.prochaine_generation,
                active: f.active,
                derniere_generation_le: f.derniere_generation_le,
                lignes: f.lignes,
              }}
            />
          ))}
        </div>
      ) : (
        <Card className="p-10 text-center text-sm text-muted">
          Aucune facture récurrente pour le moment.
        </Card>
      )}
    </div>
  );
}
