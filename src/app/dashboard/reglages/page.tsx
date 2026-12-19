import { CreditCard } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ReglagesForm } from "@/components/dashboard/reglages-form";
import { ChangerMotDePasseForm } from "@/components/dashboard/changer-mot-de-passe-form";
import { NotificationsPush } from "@/components/dashboard/notifications-push";
import { AbonnementBouton } from "@/components/dashboard/abonnement-bouton";
import { ChoixAbonnement } from "@/components/dashboard/choix-abonnement";
import { CarteParrainage } from "@/components/dashboard/carte-parrainage";
import { SuperPdpButton } from "@/components/dashboard/superpdp-button";
import { formatDateCourte } from "@/lib/utils";
import { getEntrepriseContext } from "@/lib/dashboard/context";
import { createClient } from "@/lib/supabase/server";
import { facturationConfiguree, planPourEffectif, planEffectif, nomPlan, getPrixAbonnementCents } from "@/lib/stripe";
export const revalidate = 0;

const LABEL_ABONNEMENT: Record<string, { label: string; variant: "success" | "warning" | "danger" | "neutral" }> = {
  essai: { label: "Période d'essai", variant: "warning" },
  actif: { label: "Actif", variant: "success" },
  impaye: { label: "Impayé", variant: "danger" },
  annule: { label: "Annulé", variant: "neutral" },
};

export default async function ReglagesPage({ searchParams }: PageProps<"/dashboard/reglages">) {
  const params = await searchParams;
  const superpdp = typeof params.superpdp === "string" ? params.superpdp : null;
  const { entreprise } = await getEntrepriseContext();
  const supabase = await createClient();

  const { data: abonnement } = await supabase
    .from("abonnements")
    .select("*")
    .eq("entreprise_id", entreprise.id)
    .maybeSingle();

  const facturationPrete = facturationConfiguree();
  const planSuggere = planPourEffectif(entreprise.nb_salaries);
  const planActuel = planEffectif(abonnement?.plan, entreprise.nb_salaries);
  const peutDemarrerAbonnement = Boolean(abonnement) && facturationPrete && !(abonnement!.statut === "actif" || abonnement!.statut === "impaye");
  const [prixSoloMensuelCents, prixSoloAnnuelCents, prixEquipeMensuelCents, prixEquipeAnnuelCents] = peutDemarrerAbonnement
    ? await Promise.all([
        getPrixAbonnementCents("solo", "mois"),
        getPrixAbonnementCents("solo", "annee"),
        getPrixAbonnementCents("equipe", "mois"),
        getPrixAbonnementCents("equipe", "annee"),
      ])
    : [null, null, null, null];

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-foreground">Réglages</h1>
        <p className="mt-1 text-muted">Personnalisez votre page et vos règles de réservation.</p>
      </div>

      {abonnement && (
        <Card className="space-y-4 p-5">
          <div className="flex items-center justify-between">
            <div>
              <p className="flex items-center gap-2 text-sm font-medium text-foreground">
                <CreditCard className="size-4 text-brand" /> Abonnement ArtisanRDV
              </p>
              <p className="mt-1 text-sm text-muted">
                Formule {nomPlan(planActuel)}
                {abonnement.statut === "essai"
                  ? ` · Essai jusqu'au ${formatDateCourte(abonnement.essai_fin)}`
                  : abonnement.periode_fin
                    ? ` · Prochaine échéance le ${formatDateCourte(abonnement.periode_fin)}`
                    : ""}
              </p>
            </div>
            <Badge variant={LABEL_ABONNEMENT[abonnement.statut]?.variant ?? "neutral"}>
              {LABEL_ABONNEMENT[abonnement.statut]?.label ?? abonnement.statut}
            </Badge>
          </div>

          {facturationPrete ? (
            <div className="flex flex-wrap items-center gap-2">
              {abonnement.statut === "actif" || abonnement.statut === "impaye" ? (
                <AbonnementBouton action="portail" size="sm">
                  Gérer mon abonnement
                </AbonnementBouton>
              ) : (
                <ChoixAbonnement
                  planSuggere={planSuggere}
                  prixSoloMensuelCents={prixSoloMensuelCents}
                  prixSoloAnnuelCents={prixSoloAnnuelCents}
                  prixEquipeMensuelCents={prixEquipeMensuelCents}
                  prixEquipeAnnuelCents={prixEquipeAnnuelCents}
                />
              )}
            </div>
          ) : (
            <p className="rounded-lg bg-surface px-3 py-2 text-xs text-muted-foreground">
              La facturation en ligne n’est pas encore activée sur cette instance ArtisanRDV.
            </p>
          )}
        </Card>
      )}

      <Card className="space-y-2 p-5">
        <p className="text-sm font-medium text-foreground">Notifications sur cet appareil</p>
        <p className="text-sm text-muted">
          Recevez une alerte immédiate (ex. intervention d’urgence) même quand le tableau de bord n’est pas ouvert.
          Propre à ce navigateur/téléphone : à activer sur chaque appareil que vous utilisez.
        </p>
        <NotificationsPush />
      </Card>

      <Card id="facturation-electronique" className="space-y-2 p-5 scroll-mt-20">
        <p className="text-sm font-medium text-foreground">Facturation électronique</p>
        <p className="text-sm text-muted">
          Une fois connecté, vos factures adressées à des clients professionnels (avec un SIRET renseigné sur leur
          fiche) peuvent être émises au format électronique conforme, sans coût supplémentaire pour vous.
        </p>
        {superpdp === "connecte" && (
          <p className="rounded-lg bg-success-light px-3 py-2 text-sm text-success">Connexion réussie.</p>
        )}
        {(superpdp === "erreur" || superpdp === "refuse") && (
          <p className="rounded-lg bg-danger-light px-3 py-2 text-sm text-danger">
            {superpdp === "refuse" ? "Connexion annulée." : "La connexion a échoué, réessayez."}
          </p>
        )}
        <SuperPdpButton
          connecteLe={entreprise.superpdp_connecte_le}
          annuaireStatut={entreprise.superpdp_annuaire_statut}
          annuaireErreur={entreprise.superpdp_annuaire_erreur}
        />
      </Card>

      <Card className="space-y-3 p-5">
        <p className="text-sm font-medium text-foreground">Mot de passe</p>
        <ChangerMotDePasseForm />
      </Card>

      <CarteParrainage entrepriseId={entreprise.id} />

      <Card className="p-6">
        <ReglagesForm entreprise={entreprise} />
      </Card>
    </div>
  );
}
