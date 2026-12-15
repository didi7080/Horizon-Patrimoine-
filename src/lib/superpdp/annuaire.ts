import { siren } from "@/lib/superpdp/facture";

const BASE_URL = "https://api.superpdp.tech";

export type ResultatAnnuaire = { ok: true } | { ok: false; erreur: string };

/**
 * Inscrit l'entreprise à l'annuaire Peppol (schéma 0225, le même déjà utilisé pour l'adressage des factures)
 * via l'API SUPER PDP, avec le token OAuth déjà obtenu lors de la connexion. Reconstruit à partir du client
 * PHP non officiel bluerocktel/SuperPDP-PHP-Api-Client (POST /v1.beta/directory_entries) faute de documentation
 * publique de SUPER PDP elle-même : à surveiller si le comportement observé diverge.
 */
export async function creerLigneAnnuaire(accessToken: string, siret: string): Promise<ResultatAnnuaire> {
  try {
    const res = await fetch(`${BASE_URL}/v1.beta/directory_entries`, {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ directory: "peppol", identifier: `0225:${siren(siret)}` }),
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
