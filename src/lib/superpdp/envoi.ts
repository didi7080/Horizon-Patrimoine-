import { createAdminClient } from "@/lib/supabase/admin";
import { rafraichirJetonSuperPdp } from "@/lib/superpdp/client";
import { genererXmlFacture } from "@/lib/superpdp/facture";

const BASE_URL = "https://api.superpdp.tech";

type Resultat = { ok: true } | { ok: false; erreur: string };

/** Envoie une facture ArtisanRDV à SUPER PDP (facturation électronique), pour un client professionnel (SIRET renseigné). */
export async function envoyerFactureSuperPdp(documentId: string, entrepriseId: string): Promise<Resultat> {
  const admin = createAdminClient();
  if (!admin) return { ok: false, erreur: "La connexion à la base de données n'est pas configurée." };

  const { data: entreprise } = await admin
    .from("entreprises")
    .select("nom, adresse, ville, code_postal, siret, numero_tva, assujetti_tva, superpdp_refresh_token")
    .eq("id", entrepriseId)
    .maybeSingle();
  if (!entreprise?.superpdp_refresh_token) {
    return { ok: false, erreur: "Connectez d'abord la facturation électronique dans Réglages." };
  }

  const { data: document } = await admin
    .from("documents")
    .select("id, type, numero, date_emission, date_echeance, lignes, client_id")
    .eq("id", documentId)
    .eq("entreprise_id", entrepriseId)
    .maybeSingle();
  if (!document) return { ok: false, erreur: "Document introuvable." };
  if (document.type !== "facture") {
    return { ok: false, erreur: "Seules les factures peuvent être envoyées en facturation électronique." };
  }
  if (!document.client_id) return { ok: false, erreur: "Ce document n'est lié à aucune fiche client." };

  const { data: client } = await admin.from("clients").select("nom, adresse, siret").eq("id", document.client_id).maybeSingle();
  if (!client) return { ok: false, erreur: "Client introuvable." };
  if (!client.siret) {
    return {
      ok: false,
      erreur: "Ce client n'a pas de SIRET renseigné : la facturation électronique est réservée aux clients professionnels.",
    };
  }

  const jetons = await rafraichirJetonSuperPdp(entreprise.superpdp_refresh_token);
  if (!jetons) return { ok: false, erreur: "La connexion à SUPER PDP a expiré, reconnectez-la dans Réglages." };
  // Les refresh tokens de SUPER PDP tournent à chaque utilisation : on ré-enregistre immédiatement le nouveau.
  await admin.from("entreprises").update({ superpdp_refresh_token: jetons.refreshToken }).eq("id", entrepriseId);

  let xml: string;
  try {
    xml = await genererXmlFacture(document, entreprise, client);
  } catch (err) {
    // DIAGNOSTIC TEMPORAIRE : capture toutes les propriétés de l'erreur (ajv expose souvent le détail ailleurs que .message).
    const brut =
      err instanceof Error
        ? `${err.message} | ${JSON.stringify(Object.getOwnPropertyNames(err).reduce((o, k) => ({ ...o, [k]: (err as never as Record<string, unknown>)[k] }), {}))}`
        : JSON.stringify(err);
    await admin.from("documents").update({ superpdp_statut: "erreur", superpdp_erreur: brut.slice(0, 2000) }).eq("id", documentId);
    return { ok: false, erreur: "Erreur de génération (diagnostic enregistré)" };
  }

  try {
    const res = await fetch(`${BASE_URL}/v1.beta/invoices`, {
      method: "POST",
      headers: { Authorization: `Bearer ${jetons.accessToken}`, "Content-Type": "application/xml" },
      body: xml,
    });
    const texteBrut = await res.text();
    const corps = ((): Record<string, unknown> | null => {
      try {
        return JSON.parse(texteBrut);
      } catch {
        return null;
      }
    })();

    if (!res.ok) {
      // DIAGNOSTIC TEMPORAIRE : capture le détail complet pour comprendre un rejet de validation.
      const message = `DIAG statut=${res.status} corps=${texteBrut.slice(0, 1500)} xml=${xml.slice(0, 1500)}`;
      await admin.from("documents").update({ superpdp_statut: "erreur", superpdp_erreur: message }).eq("id", documentId);
      return { ok: false, erreur: "validation failed (diagnostic enregistré)" };
    }

    const invoiceId = typeof corps?.id === "string" ? corps.id : null;
    await admin
      .from("documents")
      .update({ superpdp_statut: "envoyee", superpdp_invoice_id: invoiceId, superpdp_erreur: null })
      .eq("id", documentId);
    return { ok: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erreur réseau lors de l'envoi.";
    await admin.from("documents").update({ superpdp_statut: "erreur", superpdp_erreur: message }).eq("id", documentId);
    return { ok: false, erreur: message };
  }
}
