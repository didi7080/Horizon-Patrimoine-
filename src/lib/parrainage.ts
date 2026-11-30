import * as Sentry from "@sentry/nextjs";
import { getStripe } from "@/lib/stripe";
import { createAdminClient } from "@/lib/supabase/admin";

const POURCENTAGE_COMMISSION_PARRAINAGE = 0.1;

async function crediterCompteStripe(
  stripe: NonNullable<ReturnType<typeof getStripe>>,
  stripeCustomerId: string,
  montantCents: number,
  description: string,
) {
  await stripe.customers.createBalanceTransaction(stripeCustomerId, {
    amount: -montantCents,
    currency: "eur",
    description,
  });
}

/**
 * Offre un mois gratuit au filleul à sa première facturation réelle (jamais à
 * l'inscription, pour éviter les faux parrainages). La récompense du parrain
 * est désormais une commission récurrente (voir verserCommissionParrainage),
 * versée à chaque facture payée par le filleul, pas seulement la première.
 */
export async function appliquerRecompenseParrainage(entrepriseId: string, montantPayeCents: number | null): Promise<void> {
  const admin = createAdminClient();
  const stripe = getStripe();
  if (!admin || !stripe) return;

  const { data: filleul } = await admin
    .from("entreprises")
    .select("id, parraine_par_id, parrainage_recompense_le")
    .eq("id", entrepriseId)
    .maybeSingle();
  if (!filleul?.parraine_par_id || filleul.parrainage_recompense_le) return;

  const { data: abonnementFilleul } = await admin
    .from("abonnements")
    .select("stripe_customer_id")
    .eq("entreprise_id", filleul.id)
    .maybeSingle();
  if (abonnementFilleul?.stripe_customer_id && montantPayeCents) {
    await crediterCompteStripe(stripe, abonnementFilleul.stripe_customer_id, montantPayeCents, "Mois offert — parrainage ArtisanRDV");
  }

  await admin.from("entreprises").update({ parrainage_recompense_le: new Date().toISOString() }).eq("id", filleul.id);
}

/**
 * Verse au parrain 10% de chaque facture payée par son filleul, tant que
 * celui-ci reste abonné — déclenché par chaque événement `invoice.paid`
 * Stripe (donc automatiquement à chaque échéance, pas seulement la première).
 * `stripe_invoice_id` est contraint unique en base : si Stripe redélivre le
 * même événement, la deuxième tentative échoue silencieusement et personne
 * n'est payé deux fois pour la même facture.
 */
export async function verserCommissionParrainage(
  entrepriseId: string,
  stripeInvoiceId: string,
  montantPayeCents: number,
): Promise<void> {
  const admin = createAdminClient();
  const stripe = getStripe();
  if (!admin || !stripe) return;

  const { data: filleul } = await admin
    .from("entreprises")
    .select("id, parraine_par_id")
    .eq("id", entrepriseId)
    .maybeSingle();
  if (!filleul?.parraine_par_id) return;

  const montantCommissionCents = Math.round(montantPayeCents * POURCENTAGE_COMMISSION_PARRAINAGE);
  if (montantCommissionCents <= 0) return;

  const { data: abonnementParrain } = await admin
    .from("abonnements")
    .select("stripe_customer_id")
    .eq("entreprise_id", filleul.parraine_par_id)
    .maybeSingle();
  if (!abonnementParrain?.stripe_customer_id) return;

  const { error } = await admin.from("parrainage_versements").insert({
    parrain_entreprise_id: filleul.parraine_par_id,
    filleul_entreprise_id: filleul.id,
    stripe_invoice_id: stripeInvoiceId,
    montant_verse_cents: montantCommissionCents,
  });
  if (error) {
    if (error.code !== "23505") {
      console.error("Échec de l'enregistrement de la commission de parrainage:", error.message);
      Sentry.captureMessage("Échec de l'enregistrement de la commission de parrainage", {
        extra: { entrepriseId, stripeInvoiceId, erreur: error.message },
      });
    }
    return;
  }

  await crediterCompteStripe(stripe, abonnementParrain.stripe_customer_id, montantCommissionCents, "Commission de parrainage ArtisanRDV (10%)");
}
