import { describe, expect, it } from "vitest";
import { calculerDepenses, calculerFacturation, calculerSeuilTva } from "./calculs";

describe("calculerFacturation", () => {
  it("calcule le CA nécessaire en micro-entreprise vente (taux 12,3%)", () => {
    const resultat = calculerFacturation({
      statut: "vente",
      revenuNetViseMensuel: 1000,
      fraisFixesMensuels: 0,
      joursTravaillesParMois: 20,
      heuresParJour: 8,
      versementLiberatoire: false,
      tauxCotisations: 0.123,
      tauxVersementLiberatoire: 0.01,
      tauxChargesMin: 0.4,
      tauxChargesMax: 0.45,
    });
    expect(resultat.caMensuelMin).toBeCloseTo(1000 / (1 - 0.123), 2);
    expect(resultat.caMensuelMin).toBe(resultat.caMensuelMax);
    expect(resultat.tauxJournalierMin).toBeCloseTo(resultat.caMensuelMin / 20, 2);
    expect(resultat.tauxHoraireMin).toBeCloseTo(resultat.caMensuelMin / 160, 2);
  });

  it("ajoute le taux de versement libératoire quand actif", () => {
    const base = {
      statut: "service_bic" as const,
      revenuNetViseMensuel: 2000,
      fraisFixesMensuels: 200,
      joursTravaillesParMois: 20,
      heuresParJour: 7,
      tauxCotisations: 0.212,
      tauxVersementLiberatoire: 0.017,
      tauxChargesMin: 0.4,
      tauxChargesMax: 0.45,
    };
    const sansVl = calculerFacturation({ ...base, versementLiberatoire: false });
    const avecVl = calculerFacturation({ ...base, versementLiberatoire: true });
    expect(avecVl.caMensuelMin).toBeGreaterThan(sansVl.caMensuelMin);
  });

  it("renvoie une fourchette (min/max distincts) pour l'EI au réel", () => {
    const resultat = calculerFacturation({
      statut: "ei_reel",
      revenuNetViseMensuel: 2500,
      fraisFixesMensuels: 300,
      joursTravaillesParMois: 20,
      heuresParJour: 8,
      versementLiberatoire: false,
      tauxCotisations: 0,
      tauxVersementLiberatoire: 0,
      tauxChargesMin: 0.4,
      tauxChargesMax: 0.45,
    });
    expect(resultat.caMensuelMax).toBeGreaterThan(resultat.caMensuelMin);
  });

  it("trie min/max même si l'appelant inverse les deux taux de charges EI au réel", () => {
    const resultat = calculerFacturation({
      statut: "ei_reel",
      revenuNetViseMensuel: 2500,
      fraisFixesMensuels: 300,
      joursTravaillesParMois: 20,
      heuresParJour: 8,
      versementLiberatoire: false,
      tauxCotisations: 0,
      tauxVersementLiberatoire: 0,
      tauxChargesMin: 0.45,
      tauxChargesMax: 0.4,
    });
    expect(resultat.caMensuelMax).toBeGreaterThan(resultat.caMensuelMin);
  });

  it("signale le dépassement du plafond micro quand le CA annuel projeté le dépasse", () => {
    const resultat = calculerFacturation({
      statut: "service_bic",
      revenuNetViseMensuel: 10_000,
      fraisFixesMensuels: 0,
      joursTravaillesParMois: 20,
      heuresParJour: 8,
      versementLiberatoire: false,
      tauxCotisations: 0.212,
      tauxVersementLiberatoire: 0.017,
      tauxChargesMin: 0.4,
      tauxChargesMax: 0.45,
    });
    expect(resultat.plafondDepasse).toBe(true);
  });
});

describe("calculerDepenses", () => {
  it("calcule les cotisations et le net disponible sans versement libératoire", () => {
    const resultat = calculerDepenses({
      caMensuel: 1000,
      versementLiberatoire: false,
      tauxCotisations: 0.123,
      tauxVersementLiberatoire: 0.01,
    });
    expect(resultat.cotisations).toBeCloseTo(123, 2);
    expect(resultat.impotVersementLiberatoire).toBe(0);
    expect(resultat.netDisponible).toBeCloseTo(877, 2);
  });

  it("déduit aussi le versement libératoire quand actif", () => {
    const resultat = calculerDepenses({
      caMensuel: 2000,
      versementLiberatoire: true,
      tauxCotisations: 0.212,
      tauxVersementLiberatoire: 0.017,
    });
    expect(resultat.cotisations).toBeCloseTo(2000 * 0.212, 2);
    expect(resultat.impotVersementLiberatoire).toBeCloseTo(2000 * 0.017, 2);
    expect(resultat.netDisponible).toBeCloseTo(2000 - 2000 * 0.212 - 2000 * 0.017, 2);
  });

  it("applique un taux de cotisations personnalisé (ex. ACRE dégressif)", () => {
    const resultat = calculerDepenses({
      caMensuel: 2000,
      versementLiberatoire: false,
      tauxCotisations: 0.106,
      tauxVersementLiberatoire: 0.017,
    });
    expect(resultat.cotisations).toBeCloseTo(2000 * 0.106, 2);
  });
});

describe("calculerSeuilTva", () => {
  it("calcule les mois restants avant chaque seuil", () => {
    const resultat = calculerSeuilTva({ categorie: "service", caCumuleDepuisJanvier: 20_000, rythmeMensuelMoyen: 5_000 });
    expect(resultat.moisRestantsSeuilBase).toBeCloseTo((37_500 - 20_000) / 5_000, 5);
    expect(resultat.moisRestantsSeuilMajore).toBeCloseTo((41_250 - 20_000) / 5_000, 5);
    expect(resultat.seuilBaseDejaDepasse).toBe(false);
    expect(resultat.seuilMajoreDejaDepasse).toBe(false);
  });

  it("signale un seuil déjà dépassé sans division par le rythme", () => {
    const resultat = calculerSeuilTva({ categorie: "vente", caCumuleDepuisJanvier: 90_000, rythmeMensuelMoyen: 3_000 });
    expect(resultat.seuilBaseDejaDepasse).toBe(true);
    expect(resultat.seuilMajoreDejaDepasse).toBe(false);
    expect(resultat.moisRestantsSeuilBase).toBeNull();
    expect(resultat.moisRestantsSeuilMajore).toBeCloseTo((93_500 - 90_000) / 3_000, 5);
  });

  it("ne divise pas par un rythme nul ou négatif", () => {
    const resultat = calculerSeuilTva({ categorie: "service", caCumuleDepuisJanvier: 1_000, rythmeMensuelMoyen: 0 });
    expect(resultat.moisRestantsSeuilBase).toBeNull();
    expect(resultat.moisRestantsSeuilMajore).toBeNull();
  });
});
