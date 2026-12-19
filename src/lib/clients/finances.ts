import { calculerTotaux, type LigneDocument } from "@/lib/documents/types";

export type FinancesClient = { totalTTC: number; impayeTTC: number; nbFactures: number };

type DocumentBrut = { client_id: string | null; type: string; statut: string; lignes: unknown };

/** Total facturé, impayé et nombre de factures par client, à partir des factures (devis exclus). */
export function calculerFinancesParClient(documents: DocumentBrut[]): Record<string, FinancesClient> {
  const parClient: Record<string, FinancesClient> = {};
  for (const d of documents) {
    if (d.type !== "facture" || !d.client_id) continue;
    const totalTTC = calculerTotaux((d.lignes as LigneDocument[] | null) ?? []).totalTTC;
    const courant = parClient[d.client_id] ?? { totalTTC: 0, impayeTTC: 0, nbFactures: 0 };
    courant.totalTTC += totalTTC;
    courant.nbFactures += 1;
    if (d.statut !== "payee") courant.impayeTTC += totalTTC;
    parClient[d.client_id] = courant;
  }
  return parClient;
}
