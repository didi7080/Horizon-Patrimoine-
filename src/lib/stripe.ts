import Stripe from "stripe";
import * as Sentry from "@sentry/nextjs";

let instance: Stripe | null = null;

/** Renvoie le client Stripe si la facturation est configurée, sinon null. */
export function getStripe(): Stripe | null {
  const cle = process.env.STRIPE_SECRET_KEY;
  if (!cle) return null;
  if (!instance) {
    instance = new Stripe(cle, { apiVersion: "2026-08-26.dahlia" });
  }
  return instance;
}

export type Plan = "solo" | "equipe";

/** À partir de ce nombre de salariés, l'entreprise bascule sur la formule Équipe. */
export const SEUIL_SALARIES_EQUIPE = 2;

const NOMS_PLAN: Record<Plan, string> = { solo: "Solo", equipe: "Équipe" };

export function nomPlan(plan: Plan): string {
  return NOMS_PLAN[plan];
}

/** Formule suggérée selon l'effectif. */
export function planPourEffectif(nbSalaries: number): Plan {
  return nbSalaries >= SEUIL_SALARIES_EQUIPE ? "equipe" : "solo";
}

/** Formule effective d'une entreprise : celle choisie explicitement (abonnement), sinon celle suggérée par l'effectif. */
export function planEffectif(planAbonnement: string | null | undefined, nbSalaries: number): Plan {
  if (planAbonnement === "solo" || planAbonnement === "equipe") {
    return planAbonnement;
  }
  return planPourEffectif(nbSalaries);
}

/** Inviter d'autres membres dans le tableau de bord est réservé à la formule Équipe. */
export function accesInvitationMembres(plan: Plan): boolean {
  return plan === "equipe";
}

export function facturationConfiguree(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_PRICE_ID_SOLO);
}

export type Intervalle = "mois" | "annee";

/** Réduction affichée pour un engagement annuel, payé en une fois. */
export const REDUCTION_ANNUELLE_POURCENT = 17;

function idPrixEnv(nomBase: string, intervalle: Intervalle): string | undefined {
  // .trim() car un copier-coller depuis un tableau ajoute parfois une tabulation
  // ou un espace en fin de valeur, que Stripe rejette silencieusement (caractère
  // de contrôle interdit dans l'URL) lors de la récupération du prix.
  return process.env[intervalle === "annee" ? `${nomBase}_ANNUEL` : nomBase]?.trim() || undefined;
}

/**
 * Renvoie l'ID de prix Stripe pour la formule et l'intervalle demandés (null si
 * non configuré). Pour l'annuel, chaque variable a un équivalent suffixé
 * _ANNUEL (ex. STRIPE_PRICE_ID_EQUIPE_ANNUEL).
 */
export function idPrixPour(plan: Plan, intervalle: Intervalle = "mois"): string | null {
  if (plan === "equipe") {
    const prixEquipe = idPrixEnv("STRIPE_PRICE_ID_EQUIPE", intervalle);
    if (prixEquipe) return prixEquipe;
  }
  return idPrixEnv("STRIPE_PRICE_ID_SOLO", intervalle) ?? null;
}

/**
 * Essai gratuit de 14 jours avec carte obligatoire (payment_method_collection
 * "always" : Stripe collecte la carte même si rien n'est dû aujourd'hui).
 * Partagé entre l'inscription et le bouton "Terminer mon inscription" du
 * tableau de bord, pour qu'un essai ne soit jamais démarré deux fois avec des
 * réglages différents. Renvoie null si la facturation n'est pas configurée.
 */
export async function creerSessionEssaiAvecCarte(params: {
  entrepriseId: string;
  email?: string | null;
  plan: Plan;
  successUrl: string;
  cancelUrl: string;
}): Promise<string | null> {
  const stripe = getStripe();
  const priceId = idPrixPour(params.plan);
  if (!stripe || !priceId) return null;

  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    line_items: [{ price: priceId, quantity: 1 }],
    customer_email: params.email ?? undefined,
    client_reference_id: params.entrepriseId,
    payment_method_collection: "always",
    allow_promotion_codes: true,
    subscription_data: {
      trial_period_days: 14,
      metadata: { entreprise_id: params.entrepriseId, plan: params.plan },
    },
    metadata: { entreprise_id: params.entrepriseId, plan: params.plan },
    success_url: params.successUrl,
    cancel_url: params.cancelUrl,
  });
  return session.url;
}

/** Récupère le prix (en centimes) de la formule et de l'intervalle demandés, ou null si non configuré/indisponible. */
export async function getPrixAbonnementCents(plan: Plan, intervalle: Intervalle = "mois"): Promise<number | null> {
  const stripe = getStripe();
  const priceId = idPrixPour(plan, intervalle);
  if (!stripe || !priceId) return null;
  try {
    const prix = await stripe.prices.retrieve(priceId);
    return prix.unit_amount ?? null;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("getPrixAbonnementCents a échoué:", { plan, intervalle, priceId, message });
    Sentry.captureMessage("getPrixAbonnementCents a échoué", { extra: { plan, intervalle, priceId, message } });
    return null;
  }
}
