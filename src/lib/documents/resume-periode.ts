import { calculerTotaux, type LigneDocument } from "@/lib/documents/types";

type DocumentBrut = { type: string; statut: string; date_emission: string; lignes: unknown };

export type ResumePeriode = {
  totalMoisCourantTTC: number;
  tendancePourcent: number | null;
  totalEnAttenteTTC: number;
};

function cleMois(dateIso: string): string {
  return dateIso.slice(0, 7);
}

/**
 * Résumé chiffré d'un type de document (devis ou facture) : total du mois en
 * cours, tendance vs. le mois précédent (null si rien à comparer), et montant
 * en attente (toutes périodes confondues — devis "envoye", factures non "payee").
 */
export function calculerResumePeriode(documents: DocumentBrut[], type: "devis" | "facture"): ResumePeriode {
  const docs = documents.filter((d) => d.type === type);
  const maintenant = new Date();
  const moisCourant = cleMois(maintenant.toISOString());
  const moisPrecedent = cleMois(new Date(maintenant.getFullYear(), maintenant.getMonth() - 1, 1).toISOString());

  let totalMoisCourantTTC = 0;
  let totalMoisPrecedentTTC = 0;
  let totalEnAttenteTTC = 0;

  for (const d of docs) {
    const totalTTC = calculerTotaux((d.lignes as LigneDocument[] | null) ?? []).totalTTC;
    const mois = cleMois(d.date_emission);
    if (mois === moisCourant) totalMoisCourantTTC += totalTTC;
    if (mois === moisPrecedent) totalMoisPrecedentTTC += totalTTC;

    const enAttente = type === "facture" ? d.statut !== "payee" : d.statut === "envoye";
    if (enAttente) totalEnAttenteTTC += totalTTC;
  }

  const tendancePourcent =
    totalMoisPrecedentTTC > 0 ? Math.round(((totalMoisCourantTTC - totalMoisPrecedentTTC) / totalMoisPrecedentTTC) * 100) : null;

  return { totalMoisCourantTTC, tendancePourcent, totalEnAttenteTTC };
}
