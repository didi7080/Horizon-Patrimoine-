import { NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import type Stripe from "stripe";
import { getStripe } from "@/lib/stripe";
import { createAnonClient } from "@/lib/supabase/anon";
import { createAdminClient } from "@/lib/supabase/admin";
import { envoyerBienvenue } from "@/lib/notifications/bienvenue";
import { appliquerRecompenseParrainage } from "@/lib/parrainage";
import { attribuerPartenaire, enregistrerCommissionPartenaire } from "@/lib/partenaires";

export const runtime = "nodejs";

function statutDepuis(status: Stripe.Subscription.Status): "actif" | "impaye" | "annule" {
  if (status === "active" || status === "trialing") return "actif";
  if (status === "past_due" || status === "unpaid") return "impaye";
  return "annule";
}

async function synchroniser(
  entrepriseId: string,
  statut: string,
  customerId?: string | null,
  subscriptionId?: string | null,
  periodeFinUnix?: number | null,
  plan?: string | null,
) {
  const secret = process.env.SUPABASE_SYNC_SECRET;
  if (!secret) {
    console.error("SUPABASE_SYNC_SECRET absent : abonnement non synchronisé.");
    return;
  }
  const supabase = createAnonClient();
  const { error } = await supabase.rpc("sync_abonnement", {
    p_secret: secret,
    p_entreprise: entrepriseId,
    p_statut: statut,
    p_customer: customerId ?? undefined,
    p_subscription: subscriptionId ?? undefined,
    p_periode_fin: periodeFinUnix ? new Date(periodeFinUnix * 1000).toISOString() : undefined,
  });
  if (error) {
    console.error("sync_abonnement a échoué:", error.message);
    Sentry.captureMessage("sync_abonnement a échoué", { extra: { entrepriseId, statut, erreur: error.message } });
  }

  // La formule (solo/équipe) n'est pas gérée par sync_abonnement :
  // on la met à jour séparément via le client service_role.
  if (plan) {
    const admin = createAdminClient();
    if (admin) {
      const { error: erreurPlan } = await admin
        .from("abonnements")
        .update({ plan })
        .eq("entreprise_id", entrepriseId);
      if (erreurPlan) {
        console.error("Mise à jour du plan échouée:", erreurPlan.message);
        Sentry.captureMessage("Mise à jour du plan échouée", { extra: { entrepriseId, plan, erreur: erreurPlan.message } });
      }
    }
  }
}

export async function POST(request: Request) {
  const stripe = getStripe();
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!stripe || !webhookSecret) {
    return NextResponse.json({ error: "Facturation Stripe non configurée." }, { status: 501 });
  }

  const signature = request.headers.get("stripe-signature");
  const corps = await request.text();
  if (!signature) {
    return NextResponse.json({ error: "Signature manquante." }, { status: 400 });
  }

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(corps, signature, webhookSecret);
  } catch {
    return NextResponse.json({ error: "Signature invalide." }, { status: 400 });
  }

  switch (event.type) {
    case "checkout.session.completed": {
      // Les paiements d'acompte sont des charges directes sur le compte Stripe
      // connecté de l'artisan (voir /api/stripe/webhook-connect) : ce webhook
      // ne reçoit donc ici que les événements d'abonnement de la plateforme.
      const session = event.data.object as Stripe.Checkout.Session;
      const entrepriseId = session.metadata?.entreprise_id ?? session.client_reference_id;
      if (entrepriseId) {
        await synchroniser(
          entrepriseId,
          "actif",
          typeof session.customer === "string" ? session.customer : session.customer?.id,
          typeof session.subscription === "string" ? session.subscription : session.subscription?.id,
          null,
          session.metadata?.plan,
        );
        await envoyerBienvenue(entrepriseId);
        // Rien n'est dû aujourd'hui pour un essai qui démarre (carte enregistrée,
        // montant à 0) : on attend le vrai premier prélèvement (invoice.paid,
        // ci-dessous) pour récompenser le parrainage, sinon n'importe quelle
        // inscription suffirait à déclencher la récompense sans jamais payer.
        if (session.amount_total) {
          await appliquerRecompenseParrainage(entrepriseId, session.amount_total);
        }
      }
      break;
    }
    case "invoice.paid": {
      // Premier prélèvement réel après l'essai (ou abonnement sans essai) :
      // c'est le bon moment pour récompenser un parrainage, que l'inscription
      // soit passée par un essai avec carte ou par un réabonnement direct.
      const invoice = event.data.object as Stripe.Invoice;
      const entrepriseId = invoice.parent?.subscription_details?.metadata?.entreprise_id;
      if (entrepriseId && invoice.amount_paid) {
        await appliquerRecompenseParrainage(entrepriseId, invoice.amount_paid);
        await enregistrerCommissionPartenaire(entrepriseId, invoice.id, invoice.amount_paid);
      }
      break;
    }
    case "customer.subscription.created":
    case "customer.subscription.updated": {
      const subscription = event.data.object as Stripe.Subscription;
      const entrepriseId = subscription.metadata?.entreprise_id;
      if (entrepriseId) {
        const periodeFin = subscription.items.data[0]?.current_period_end ?? null;
        await synchroniser(
          entrepriseId,
          statutDepuis(subscription.status),
          typeof subscription.customer === "string" ? subscription.customer : subscription.customer.id,
          subscription.id,
          periodeFin,
          subscription.metadata?.plan,
        );
        await attribuerPartenaire(entrepriseId, subscription.id);
      }
      break;
    }
    case "customer.subscription.deleted": {
      const subscription = event.data.object as Stripe.Subscription;
      const entrepriseId = subscription.metadata?.entreprise_id;
      if (entrepriseId) {
        await synchroniser(
          entrepriseId,
          "annule",
          typeof subscription.customer === "string" ? subscription.customer : subscription.customer.id,
          subscription.id,
        );
      }
      break;
    }
    default:
      break;
  }

  return NextResponse.json({ received: true });
}
