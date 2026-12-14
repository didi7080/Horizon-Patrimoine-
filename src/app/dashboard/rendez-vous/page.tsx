import type { ReactNode } from "react";
import Link from "next/link";
import { RdvRow, type RdvAvecRelations } from "@/components/dashboard/rdv-row";
import { PlanningJour, type RdvPlanning, type ChantierPlanning } from "@/components/dashboard/planning-jour";
import { Card } from "@/components/ui/card";
import { cn, formatDateLongue } from "@/lib/utils";
import { getEntrepriseContext } from "@/lib/dashboard/context";
import { createClient } from "@/lib/supabase/server";
import { dateDuJourParis, jourAdjacentParis, plageJourParis } from "@/lib/temps-paris";

export const revalidate = 0;

const ONGLETS = [
  { value: "a-venir", label: "À venir" },
  { value: "planning", label: "Planning" },
  { value: "demandes", label: "Demandes" },
  { value: "passes", label: "Passés" },
  { value: "annules", label: "Annulés" },
] as const;

export default async function RendezVousPage({
  searchParams,
}: PageProps<"/dashboard/rendez-vous">) {
  const params = await searchParams;
  const onglet = typeof params.vue === "string" ? params.vue : "a-venir";
  const { entreprise } = await getEntrepriseContext();
  const supabase = await createClient();

  const selectRdv =
    "*, prestations(nom, urgence_active), salaries!rendez_vous_salarie_id_fkey(nom, couleur), clients(nom, telephone), chantiers(id, titre), rendez_vous_participants(salarie_id, salaries(nom, couleur)), photos_intervention(id)";
  let query = supabase
    .from("rendez_vous")
    .select(selectRdv)
    .eq("entreprise_id", entreprise.id);

  const [{ data: salariesEquipe }, { data: chantiersEntreprise }] = await Promise.all([
    supabase.from("salaries").select("id, nom, couleur").eq("entreprise_id", entreprise.id).eq("actif", true).order("nom"),
    supabase
      .from("chantiers")
      .select("id, titre, clients(nom)")
      .eq("entreprise_id", entreprise.id)
      .eq("statut", "en_cours")
      .order("titre"),
  ]);
  const chantiersEquipe = (chantiersEntreprise ?? []).map((c) => ({ id: c.id, titre: `${c.titre} — ${c.clients?.nom ?? ""}` }));

  const maintenant = new Date().toISOString();
  const dateIso = typeof params.date === "string" ? params.date : dateDuJourParis();

  let liste: RdvAvecRelations[] = [];
  let rdvsPlanning: RdvPlanning[] = [];
  let chantiersPlanning: ChantierPlanning[] = [];
  const detailsParId: Record<string, ReactNode> = {};

  if (onglet === "planning") {
    const { debut, fin } = plageJourParis(dateIso);
    const { data: rdvsJour } = await supabase
      .from("rendez_vous")
      .select(selectRdv)
      .eq("entreprise_id", entreprise.id)
      .eq("statut", "confirme")
      .gte("debut", debut)
      .lt("debut", fin)
      .order("debut")
      .limit(100);
    liste = (rdvsJour ?? []) as RdvAvecRelations[];
    rdvsPlanning = liste.map((rdv) => ({
      id: rdv.id,
      debut: rdv.debut,
      fin: rdv.fin,
      salarieId: rdv.salarie_id,
      prestation: rdv.prestations?.nom ?? "Rendez-vous",
      client: rdv.clients?.nom ?? "Client",
      urgence: !!rdv.prestations?.urgence_active,
    }));
    for (const rdv of liste) {
      detailsParId[rdv.id] = (
        <RdvRow key={rdv.id} rdv={rdv} salariesEquipe={salariesEquipe ?? []} chantiersEquipe={chantiersEquipe} />
      );
    }

    if (entreprise.afficher_chantiers_planning) {
      const { data: chantiersActifs } = await supabase
        .from("chantiers")
        .select("id, titre, salarie_id, date_debut_prevue, date_fin_prevue")
        .eq("entreprise_id", entreprise.id)
        .eq("statut", "en_cours")
        .not("salarie_id", "is", null);
      chantiersPlanning = (chantiersActifs ?? [])
        .filter((c) => {
          if (c.date_debut_prevue && c.date_fin_prevue) return dateIso >= c.date_debut_prevue && dateIso <= c.date_fin_prevue;
          if (c.date_debut_prevue) return dateIso >= c.date_debut_prevue;
          return true;
        })
        .map((c) => ({ id: c.id, titre: c.titre, salarieId: c.salarie_id! }));
    }
  } else {
    if (onglet === "a-venir") {
      query = query.eq("statut", "confirme").gte("debut", maintenant).order("debut");
    } else if (onglet === "demandes") {
      query = query.eq("statut", "demande").order("debut");
    } else if (onglet === "passes") {
      query = query.in("statut", ["confirme", "honore", "absent"]).lt("debut", maintenant).order("debut", { ascending: false });
    } else {
      query = query.eq("statut", "annule").order("debut", { ascending: false });
    }

    const { data: rdvs } = await query.limit(100);
    liste = (rdvs ?? []) as RdvAvecRelations[];
  }

  const groupes = new Map<string, RdvAvecRelations[]>();
  for (const rdv of liste) {
    const cle = formatDateLongue(rdv.debut);
    if (!groupes.has(cle)) groupes.set(cle, []);
    groupes.get(cle)!.push(rdv);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-foreground">Rendez-vous</h1>
        <p className="mt-1 text-muted">Tous les rendez-vous de {entreprise.nom}.</p>
      </div>

      <div className="inline-flex gap-1 rounded-lg bg-background p-1 shadow-sm">
        {ONGLETS.map((o) => (
          <Link
            key={o.value}
            href={`/dashboard/rendez-vous?vue=${o.value}`}
            className={cn(
              "rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
              onglet === o.value ? "bg-brand-light text-brand-dark" : "text-muted hover:text-foreground",
            )}
          >
            {o.label}
          </Link>
        ))}
      </div>

      {onglet === "planning" ? (
        <PlanningJour
          key={dateIso}
          dateIso={dateIso}
          datePrecedente={jourAdjacentParis(dateIso, -1)}
          dateSuivante={jourAdjacentParis(dateIso, 1)}
          estAujourdhui={dateIso === dateDuJourParis()}
          salaries={salariesEquipe ?? []}
          rdvs={rdvsPlanning}
          chantiers={chantiersPlanning}
          details={detailsParId}
        />
      ) : groupes.size === 0 ? (
        <Card className="p-10 text-center text-sm text-muted">Aucun rendez-vous ici.</Card>
      ) : (
        <div className="space-y-6">
          {Array.from(groupes.entries()).map(([date, rdvsDuJour]) => (
            <section key={date}>
              <h2 className="mb-2 text-sm font-semibold capitalize text-muted-foreground">{date}</h2>
              <div className="space-y-2">
                {rdvsDuJour.map((rdv) => (
                  <RdvRow key={rdv.id} rdv={rdv} salariesEquipe={salariesEquipe ?? []} chantiersEquipe={chantiersEquipe} />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
