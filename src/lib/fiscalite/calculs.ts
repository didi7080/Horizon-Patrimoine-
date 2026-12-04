import {
  COTISATIONS_MICRO,
  FOURCHETTE_CHARGES_EI_REEL,
  PLAFONDS_MICRO,
  SEUILS_TVA,
  type CategorieMicro,
} from "./parametres";

export type StatutSimulation = CategorieMicro | "ei_reel";

export type ResultatFacturation = {
  caMensuelMin: number;
  caMensuelMax: number;
  tauxJournalierMin: number;
  tauxJournalierMax: number;
  tauxHoraireMin: number;
  tauxHoraireMax: number;
  plafondDepasse: boolean;
};

/**
 * CA mensuel nécessaire pour un revenu net visé, selon le statut. En
 * micro-entreprise les charges professionnelles ne sont jamais déductibles
 * (cotisations calculées sur le CA brut) : les frais fixes s'ajoutent donc
 * au revenu net visé avant application du taux. En EI au réel / société
 * (TNS), les cotisations portent sur le bénéfice (après charges) : les
 * frais fixes s'ajoutent après le calcul des cotisations sur le revenu net.
 */
export function calculerFacturation(params: {
  statut: StatutSimulation;
  revenuNetViseMensuel: number;
  fraisFixesMensuels: number;
  joursTravaillesParMois: number;
  heuresParJour: number;
  versementLiberatoire: boolean;
}): ResultatFacturation {
  const { statut, revenuNetViseMensuel, fraisFixesMensuels, joursTravaillesParMois, heuresParJour, versementLiberatoire } = params;

  let caMensuelMin: number;
  let caMensuelMax: number;

  if (statut === "ei_reel") {
    const beneficeMin = revenuNetViseMensuel / (1 - FOURCHETTE_CHARGES_EI_REEL.min);
    const beneficeMax = revenuNetViseMensuel / (1 - FOURCHETTE_CHARGES_EI_REEL.max);
    caMensuelMin = beneficeMin + fraisFixesMensuels;
    caMensuelMax = beneficeMax + fraisFixesMensuels;
  } else {
    const config = COTISATIONS_MICRO[statut];
    const taux = config.tauxCotisations + (versementLiberatoire ? config.tauxVersementLiberatoire : 0);
    const ca = (revenuNetViseMensuel + fraisFixesMensuels) / (1 - taux);
    caMensuelMin = ca;
    caMensuelMax = ca;
  }

  const jours = Math.max(joursTravaillesParMois, 1);
  const heures = Math.max(heuresParJour, 0.1);

  const categoriePlafond = statut === "vente" ? "vente" : "service";
  const plafondAnnuel = statut === "ei_reel" ? null : PLAFONDS_MICRO[categoriePlafond];
  const plafondDepasse = plafondAnnuel !== null && caMensuelMax * 12 > plafondAnnuel;

  return {
    caMensuelMin,
    caMensuelMax,
    tauxJournalierMin: caMensuelMin / jours,
    tauxJournalierMax: caMensuelMax / jours,
    tauxHoraireMin: caMensuelMin / (jours * heures),
    tauxHoraireMax: caMensuelMax / (jours * heures),
    plafondDepasse,
  };
}

export type ResultatDepenses = {
  cotisations: number;
  impotVersementLiberatoire: number;
  netDisponible: number;
};

/** Ce qui reste d'un CA micro-entreprise après cotisations (et versement libératoire si actif). Les dépenses professionnelles ne sont jamais déductibles de ce calcul en micro-entreprise. */
export function calculerDepenses(params: {
  categorie: CategorieMicro;
  caMensuel: number;
  versementLiberatoire: boolean;
}): ResultatDepenses {
  const config = COTISATIONS_MICRO[params.categorie];
  const cotisations = params.caMensuel * config.tauxCotisations;
  const impotVersementLiberatoire = params.versementLiberatoire ? params.caMensuel * config.tauxVersementLiberatoire : 0;
  return {
    cotisations,
    impotVersementLiberatoire,
    netDisponible: params.caMensuel - cotisations - impotVersementLiberatoire,
  };
}

export type ResultatSeuilTva = {
  moisRestantsSeuilBase: number | null;
  moisRestantsSeuilMajore: number | null;
  seuilBaseDejaDepasse: boolean;
  seuilMajoreDejaDepasse: boolean;
};

/** Mois restants avant d'atteindre chaque seuil de TVA, au rythme mensuel moyen donné. */
export function calculerSeuilTva(params: {
  categorie: "vente" | "service";
  caCumuleDepuisJanvier: number;
  rythmeMensuelMoyen: number;
}): ResultatSeuilTva {
  const { categorie, caCumuleDepuisJanvier, rythmeMensuelMoyen } = params;
  const seuils = SEUILS_TVA[categorie];
  const rythme = rythmeMensuelMoyen > 0 ? rythmeMensuelMoyen : null;

  const seuilBaseDejaDepasse = caCumuleDepuisJanvier >= seuils.base;
  const seuilMajoreDejaDepasse = caCumuleDepuisJanvier >= seuils.majore;

  return {
    moisRestantsSeuilBase: seuilBaseDejaDepasse || !rythme ? null : (seuils.base - caCumuleDepuisJanvier) / rythme,
    moisRestantsSeuilMajore: seuilMajoreDejaDepasse || !rythme ? null : (seuils.majore - caCumuleDepuisJanvier) / rythme,
    seuilBaseDejaDepasse,
    seuilMajoreDejaDepasse,
  };
}
