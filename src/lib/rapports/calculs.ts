import { calculerTotaux, type LigneDocument } from "@/lib/documents/types";

type DocumentBrut = {
  type: string;
  statut: string;
  date_emission: string;
  client_id: string | null;
  client_nom: string;
  lignes: unknown;
};
type DepenseBrut = { date: string; statut: string; categorie: string | null; montant_cents: number };

export type PointMensuel = { mois: string; label: string; factureTTC: number; encaisseTTC: number };
export type PartClient = { nom: string; montantTTC: number };
export type PartCategorie = { categorie: string; montantCents: number };

export type Periode = "mois" | "trimestre" | "annee";

export type Rapport = {
  totalFactureTTC: number;
  totalEncaisseTTC: number;
  totalImpayeTTC: number;
  totalDepenses: number;
  resultatNet: number;
  parMois: PointMensuel[];
  parClient: PartClient[];
  parCategorieDepense: PartCategorie[];
  devisParStatut: Record<string, number>;
};

const NB_MOIS_TENDANCE = 12;
const NB_MOIS_PAR_PERIODE: Record<Periode, number> = { mois: 1, trimestre: 3, annee: 12 };

function cleMois(dateIso: string): string {
  return dateIso.slice(0, 7);
}

function moisDebut(decalage: number): Date {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() - decalage);
  return d;
}

export function calculerRapport(documents: DocumentBrut[], depenses: DepenseBrut[], periode: Periode): Rapport {
  const factures = documents.filter((d) => d.type === "facture");
  const devis = documents.filter((d) => d.type === "devis");

  // Tendance : 12 derniers mois, quel que soit la période choisie pour les totaux ci-dessous.
  const parMois: PointMensuel[] = [];
  for (let i = NB_MOIS_TENDANCE - 1; i >= 0; i--) {
    const reference = moisDebut(i);
    const cle = `${reference.getFullYear()}-${String(reference.getMonth() + 1).padStart(2, "0")}`;
    const label = new Intl.DateTimeFormat("fr-FR", { month: "short" }).format(reference);
    const facturesMois = factures.filter((f) => cleMois(f.date_emission) === cle);
    const factureTTC = facturesMois.reduce((s, f) => s + calculerTotaux((f.lignes as LigneDocument[] | null) ?? []).totalTTC, 0);
    const encaisseTTC = facturesMois
      .filter((f) => f.statut === "payee")
      .reduce((s, f) => s + calculerTotaux((f.lignes as LigneDocument[] | null) ?? []).totalTTC, 0);
    parMois.push({ mois: cle, label, factureTTC, encaisseTTC });
  }

  // Totaux de la période choisie (mois en cours / 3 derniers mois / 12 derniers mois).
  const debutPeriode = moisDebut(NB_MOIS_PAR_PERIODE[periode] - 1);
  const clePeriodeMin = `${debutPeriode.getFullYear()}-${String(debutPeriode.getMonth() + 1).padStart(2, "0")}`;
  const facturesPeriode = factures.filter((f) => cleMois(f.date_emission) >= clePeriodeMin);
  const totauxFacturesPeriode = facturesPeriode.map((f) => calculerTotaux((f.lignes as LigneDocument[] | null) ?? []));
  const totalFactureTTC = totauxFacturesPeriode.reduce((s, t) => s + t.totalTTC, 0);
  const totalEncaisseTTC = facturesPeriode.reduce(
    (s, f, i) => s + (f.statut === "payee" ? totauxFacturesPeriode[i].totalTTC : 0),
    0,
  );
  const depensesPeriode = depenses.filter((d) => d.statut === "validee" && cleMois(d.date) >= clePeriodeMin);
  const totalDepenses = depensesPeriode.reduce((s, d) => s + d.montant_cents, 0);

  // Chiffre d'affaires par client (toutes périodes confondues, pour une vue d'ensemble stable).
  const parClientMap = new Map<string, number>();
  for (const f of factures) {
    const totalTTC = calculerTotaux((f.lignes as LigneDocument[] | null) ?? []).totalTTC;
    const cle = f.client_id ?? f.client_nom;
    parClientMap.set(cle, (parClientMap.get(cle) ?? 0) + totalTTC);
  }
  const nomParCle = new Map<string, string>();
  for (const f of factures) nomParCle.set(f.client_id ?? f.client_nom, f.client_nom);
  const parClientTrie = [...parClientMap.entries()].sort(([, a], [, b]) => b - a);
  const parClient: PartClient[] = parClientTrie
    .slice(0, 5)
    .map(([cle, montantTTC]) => ({ nom: nomParCle.get(cle) ?? "—", montantTTC }));
  const resteClients = parClientTrie.slice(5).reduce((s, [, m]) => s + m, 0);
  if (resteClients > 0) parClient.push({ nom: "Autres", montantTTC: resteClients });

  // Dépenses par catégorie (toutes périodes confondues, validées uniquement).
  const parCategorieMap = new Map<string, number>();
  for (const d of depenses) {
    if (d.statut !== "validee") continue;
    const cat = d.categorie ?? "Autres";
    parCategorieMap.set(cat, (parCategorieMap.get(cat) ?? 0) + d.montant_cents);
  }
  const parCategorieDepense: PartCategorie[] = [...parCategorieMap.entries()]
    .sort(([, a], [, b]) => b - a)
    .map(([categorie, montantCents]) => ({ categorie, montantCents }));

  const devisParStatut: Record<string, number> = {};
  for (const d of devis) devisParStatut[d.statut] = (devisParStatut[d.statut] ?? 0) + 1;

  return {
    totalFactureTTC,
    totalEncaisseTTC,
    totalImpayeTTC: totalFactureTTC - totalEncaisseTTC,
    totalDepenses,
    resultatNet: totalEncaisseTTC - totalDepenses,
    parMois,
    parClient,
    parCategorieDepense,
    devisParStatut,
  };
}
