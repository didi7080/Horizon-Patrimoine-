import { createAdminClient } from "@/lib/supabase/admin";
import { rafraichirJetonSuperPdp } from "@/lib/superpdp/client";
import { genererXmlFacture } from "@/lib/superpdp/facture";
import { envoyerFactureParEmail, type EmailResultat } from "@/lib/documents/envoi-facture-email";

const BASE_URL = "https://api.superpdp.tech";

export type Resultat = ({ ok: true } | { ok: false; erreur: string }) & { email?: EmailResultat };

/** Envoie une facture ArtisanRDV à SUPER PDP (facturation électronique) pour un client professionnel (SIRET renseigné), et par e-mail au client. */
export async function envoyerFactureSuperPdp(documentId: string, entrepriseId: string, userId: string): Promise<Resultat> {
  const admin = createAdminClient();
  if (!admin) return { ok: false, erreur: "La connexion à la base de données n'est pas configurée." };

  const { data: entreprise } = await admin
    .from("entreprises")
    .select("nom, adresse, ville, code_postal, siret, numero_tva, assujetti_tva, superpdp_refresh_token, email_comptable")
    .eq("id", entrepriseId)
    .maybeSingle();
  if (!entreprise?.superpdp_refresh_token) {
    return { ok: false, erreur: "Connectez d'abord la facturation électronique dans Réglages." };
  }

  const { data: document } = await admin
    .from("documents")
    .select("id, type, numero, date_emission, date_echeance, lignes, client_id, token")
    .eq("id", documentId)
    .eq("entreprise_id", entrepriseId)
    .maybeSingle();
  if (!document) return { ok: false, erreur: "Document introuvable." };
  if (document.type !== "facture") {
    return { ok: false, erreur: "Seules les factures peuvent être envoyées en facturation électronique." };
  }
  if (!document.client_id) return { ok: false, erreur: "Ce document n'est lié à aucune fiche client." };

  const { data: client } = await admin.from("clients").select("nom, adresse, siret, email").eq("id", document.client_id).maybeSingle();
  if (!client) return { ok: false, erreur: "Client introuvable." };
  if (!client.siret) {
    return {
      ok: false,
      erreur: "Ce client n'a pas de SIRET renseigné : la facturation électronique est réservée aux clients professionnels.",
    };
  }

  const email = await envoyerFactureParEmail(
    admin,
    userId,
    { nom: entreprise.nom, emailComptable: entreprise.email_comptable },
    document,
    client,
  );

  const jetons = await rafraichirJetonSuperPdp(entreprise.superpdp_refresh_token);
  if (!jetons) return { ok: false, erreur: "La connexion à SUPER PDP a expiré, reconnectez-la dans Réglages.", email };
  // Les refresh tokens de SUPER PDP tournent à chaque utilisation : on ré-enregistre immédiatement le nouveau.
  await admin.from("entreprises").update({ superpdp_refresh_token: jetons.refreshToken }).eq("id", entrepriseId);

  let xml: string;
  try {
    xml = await genererXmlFacture(document, entreprise, client);
  } catch (err) {
    const base = err instanceof Error ? err.message : "Erreur de génération du document.";
    // La librairie de génération (ajv) place le détail des erreurs de schéma dans .errors, pas dans .message.
    const details = err && typeof err === "object" && "errors" in err ? (err as { errors: unknown }).errors : null;
    const message = details ? `${base} : ${JSON.stringify(details)}` : base;
    await admin.from("documents").update({ superpdp_statut: "erreur", superpdp_erreur: message }).eq("id", documentId);
    return { ok: false, erreur: message, email };
  }

  try {
    const res = await fetch(`${BASE_URL}/v1.beta/invoices`, {
      method: "POST",
      headers: { Authorization: `Bearer ${jetons.accessToken}`, "Content-Type": "application/xml" },
      body: xml,
    });
    const corps = (await res.json().catch(() => null)) as Record<string, unknown> | null;

    if (!res.ok) {
      const base =
        (typeof corps?.message === "string" && corps.message) ||
        (typeof corps?.error === "string" && corps.error) ||
        `Erreur SUPER PDP (${res.status})`;
      const details = corps?.details ?? corps?.errors ?? corps?.issues;
      const message = details ? `${base} : ${JSON.stringify(details)}` : base;
      await admin.from("documents").update({ superpdp_statut: "erreur", superpdp_erreur: message }).eq("id", documentId);
      return { ok: false, erreur: message, email };
    }

    const invoiceId = typeof corps?.id === "string" ? corps.id : null;
    await admin
      .from("documents")
      .update({ superpdp_statut: "envoyee", superpdp_invoice_id: invoiceId, superpdp_erreur: null })
      .eq("id", documentId);
    return { ok: true, email };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erreur réseau lors de l'envoi.";
    await admin.from("documents").update({ superpdp_statut: "erreur", superpdp_erreur: message }).eq("id", documentId);
    return { ok: false, erreur: message, email };
  }
}
