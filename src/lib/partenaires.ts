import { getStripe } from "@/lib/stripe";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Attribue une entreprise à un partenaire commercial (ex. CAPEB) d'après le
 * code promo Stripe utilisé à l'abonnement, pour que chaque facture payée
 * déclenche sa commission tant qu'elle reste abonnée. Attribution unique :
 * un partenaire déjà enregistré n'est jamais remplacé par un autre code promo
 * appliqué plus tard (ex. changement de formule dans le portail de facturation).
 */
export async function attribuerPartenaire(entrepriseId: string, subscriptionId: string): Promise<void> {
  const admin = createAdminClient();
  const stripe = getStripe();
  if (!admin || !stripe) return;

  const subscription = await stripe.subscriptions.retrieve(subscriptionId, {
    expand: ["discounts.promotion_code"],
  });
  const codePromo = subscription.discounts
    .map((discount) => (typeof discount === "string" ? null : discount.promotion_code))
    .map((promo) => (promo && typeof promo !== "string" ? promo.code : null))
    .find((code): code is string => Boolean(code));
  if (!codePromo) return;

  const { data: partenaire } = await admin
    .from("partenaires")
    .select("id")
    .eq("code_promo", codePromo)
    .eq("actif", true)
    .maybeSingle();
  if (!partenaire) return;

  await admin.from("entreprises").update({ partenaire_id: partenaire.id }).eq("id", entrepriseId).is("partenaire_id", null);
}

/**
 * Enregistre la commission due au partenaire d'une entreprise sur une facture
 * payée (ex. 10% du montant réellement encaissé, donc déjà net de la réduction
 * artisan). Idempotent via la contrainte unique sur stripe_invoice_id : une
 * redélivraison du webhook Stripe pour la même facture ne compte jamais deux
 * fois. Ne fait rien si l'entreprise n'a pas de partenaire attribué.
 */
export async function enregistrerCommissionPartenaire(
  entrepriseId: string,
  stripeInvoiceId: string,
  montantPayeCents: number | null,
): Promise<void> {
  const admin = createAdminClient();
  if (!admin || !montantPayeCents) return;

  const { data: entreprise } = await admin
    .from("entreprises")
    .select("partenaire_id")
    .eq("id", entrepriseId)
    .maybeSingle();
  if (!entreprise?.partenaire_id) return;

  const { data: partenaire } = await admin
    .from("partenaires")
    .select("commission_pourcent")
    .eq("id", entreprise.partenaire_id)
    .maybeSingle();
  if (!partenaire) return;

  const montantDuCents = Math.round((montantPayeCents * partenaire.commission_pourcent) / 100);
  if (montantDuCents <= 0) return;

  const { error } = await admin.from("partenaire_versements").insert({
    partenaire_id: entreprise.partenaire_id,
    entreprise_id: entrepriseId,
    stripe_invoice_id: stripeInvoiceId,
    montant_du_cents: montantDuCents,
  });
  // Code 23505 = conflit sur stripe_invoice_id (facture déjà comptabilisée) : pas une erreur.
  if (error && error.code !== "23505") {
    console.error("enregistrerCommissionPartenaire a échoué:", error.message);
  }
}
