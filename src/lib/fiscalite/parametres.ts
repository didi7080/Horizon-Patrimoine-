/**
 * Paramètres fiscaux et sociaux utilisés par les simulateurs publics
 * (src/app/simulateurs) et par défaut dans le simulateur de rentabilité des
 * études & calculs. Ces chiffres changent chaque année (barème PLFSS, seuils de TVA,
 * plafonds micro-entreprise) : à vérifier et mettre à jour en janvier, ou
 * dès l'annonce d'une réforme.
 *
 * Dernière vérification : 4 décembre 2026, par recherche web croisée
 * (service-public.fr, economie.gouv.fr, impots.gouv.fr, BOFiP). Deux points
 * restent à faire confirmer par un humain avant une mise en ligne large :
 * - COTISATIONS_MICRO.service_bnc_ssi : deux sources divergent (25,60 % vs
 *   26,10 %) ; retenu 25,60 % par prudence (le plus proche d'une source
 *   recoupée par un calcul de cohérence interne).
 * - FOURCHETTE_CHARGES_EI_REEL : pas de taux unique fiable trouvé pour le
 *   régime TNS (barème dégressif autour d'1 PASS) ; présenté en fourchette
 *   plutôt qu'en chiffre unique pour ne pas donner une fausse précision.
 */

export const DATE_MISE_A_JOUR = "2026-12-04";

export type CategorieMicro = "vente" | "service_bic" | "service_bnc_cipav" | "service_bnc_ssi";

/** Seuils de franchise en base de TVA (distincts des plafonds micro-entreprise ci-dessous — à ne pas confondre). */
export const SEUILS_TVA: Record<"vente" | "service", { base: number; majore: number }> = {
  vente: { base: 85_000, majore: 93_500 },
  service: { base: 37_500, majore: 41_250 },
};

/** Plafonds de chiffre d'affaires du régime micro-entreprise (2026-2028). */
export const PLAFONDS_MICRO: Record<"vente" | "service", number> = {
  vente: 203_100,
  service: 83_600,
};

export const COTISATIONS_MICRO: Record<
  CategorieMicro,
  { label: string; tauxCotisations: number; tauxVersementLiberatoire: number }
> = {
  vente: { label: "Vente de marchandises", tauxCotisations: 0.123, tauxVersementLiberatoire: 0.01 },
  service_bic: { label: "Prestations de services (BIC — artisans, commerçants)", tauxCotisations: 0.212, tauxVersementLiberatoire: 0.017 },
  service_bnc_cipav: { label: "Prestations de services libérales (BNC, CIPAV)", tauxCotisations: 0.232, tauxVersementLiberatoire: 0.022 },
  service_bnc_ssi: { label: "Prestations de services libérales (BNC, SSI)", tauxCotisations: 0.256, tauxVersementLiberatoire: 0.022 },
};

/** Revenu fiscal de référence (par part) en-deçà duquel le versement libératoire reste ouvert. */
export const PLAFOND_RFR_VERSEMENT_LIBERATOIRE_PAR_PART = 29_315;

/** Entreprise individuelle au régime réel ou société (gérant TNS) : pas de taux unique, barème dégressif autour d'1 PASS. */
export const FOURCHETTE_CHARGES_EI_REEL = { min: 0.40, max: 0.45 };
