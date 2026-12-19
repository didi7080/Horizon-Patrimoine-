import { CreditCard } from "lucide-react";
import { Card } from "@/components/ui/card";
import { AbonnementBouton } from "@/components/dashboard/abonnement-bouton";
import { planPourEffectif } from "@/lib/stripe";

/**
 * Remplace le contenu du tableau de bord tant que l'entreprise n'a pas
 * d'abonnement Stripe actif. Trois cas distincts : jamais commencé (on
 * propose l'essai gratuit avec carte), prélèvement en échec (on renvoie vers
 * le portail Stripe pour mettre à jour la carte), ou abonnement résilié (on
 * propose un réabonnement payant — jamais un second essai gratuit).
 */
export function EssaiBloque({
  nbSalaries,
  statut,
  dejaAbonne,
}: {
  nbSalaries: number;
  statut: "essai" | "actif" | "impaye" | "annule";
  dejaAbonne: boolean;
}) {
  const plan = planPourEffectif(nbSalaries);

  const contenu = !dejaAbonne
    ? {
        titre: "Terminez votre inscription",
        description:
          "Ajoutez un moyen de paiement pour activer votre essai gratuit de 14 jours. Vous ne serez débité qu'à la fin de l'essai, et vous pouvez résilier à tout moment avant, sans frais.",
        bouton: (
          <AbonnementBouton action="essai">
            <CreditCard className="size-4" /> Ajouter ma carte et démarrer l&apos;essai
          </AbonnementBouton>
        ),
      }
    : statut === "impaye"
      ? {
          titre: "Votre dernier prélèvement a échoué",
          description: "Mettez à jour votre moyen de paiement pour continuer à utiliser ArtisanRDV.",
          bouton: (
            <AbonnementBouton action="portail">
              <CreditCard className="size-4" /> Mettre à jour ma carte
            </AbonnementBouton>
          ),
        }
      : {
          titre: "Votre abonnement est terminé",
          description: "Réabonnez-vous pour retrouver l'accès à votre tableau de bord ArtisanRDV.",
          bouton: (
            <AbonnementBouton action="demarrer" plan={plan}>
              <CreditCard className="size-4" /> Me réabonner
            </AbonnementBouton>
          ),
        };

  return (
    <div className="flex min-h-[60vh] items-center justify-center p-4">
      <Card className="max-w-md space-y-4 p-6 text-center">
        <h1 className="text-xl font-semibold text-foreground">{contenu.titre}</h1>
        <p className="text-sm text-muted">{contenu.description}</p>
        <div className="flex justify-center">{contenu.bouton}</div>
      </Card>
    </div>
  );
}
