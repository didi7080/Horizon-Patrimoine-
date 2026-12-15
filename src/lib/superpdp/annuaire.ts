import { siren } from "@/lib/superpdp/facture";

const BASE_URL = "https://api.superpdp.tech";

export type ResultatAnnuaire = { ok: true } | { ok: false; erreur: string };

/**
 * Inscrit l'entreprise à l'annuaire PPF (Portail Public de Facturation — l'annuaire national de la réforme
 * 2026-2027, distinct du réseau Peppol) via l'API SUPER PDP, avec le token OAuth déjà obtenu lors de la
 * connexion. Reconstruit à partir du client PHP non officiel bluerocktel/SuperPDP-PHP-Api-Client
 * (POST /v1.beta/directory_entries) faute de documentation publique de SUPER PDP elle-même : un premier essai
 * avec "peppol" a été rejeté ("Utiliser le PPF..."), puis un essai avec le préfixe de schéma Peppol "0225:"
 * a été rejeté aussi ("contient des caractères invalides") — le préfixe est propre à l'adressage Peppol,
 * l'annuaire PPF attend directement le SIREN brut.
 */
export async function creerLigneAnnuaire(accessToken: string, siret: string): Promise<ResultatAnnuaire> {
  try {
    const res = await fetch(`${BASE_URL}/v1.beta/directory_entries`, {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ directory: "ppf", identifier: siren(siret) }),
    });
    if (res.ok) return { ok: true };

    const corps = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    const message =
      (typeof corps?.message === "string" && corps.message) ||
      (typeof corps?.error === "string" && corps.error) ||
      `Erreur SUPER PDP (${res.status})`;
    return { ok: false, erreur: message };
  } catch (err) {
    return { ok: false, erreur: err instanceof Error ? err.message : "Erreur réseau lors de l'inscription à l'annuaire." };
  }
}
