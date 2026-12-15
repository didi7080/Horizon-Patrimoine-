import { InvoiceService } from "@e-invoice-eu/core";
import { calculerTotaux, type LigneDocument } from "@/lib/documents/types";
import type { Tables } from "@/lib/types/database";

const CODES_UNITE: Record<string, string> = {
  forfait: "C62",
  unite: "C62",
  "unité": "C62",
  piece: "C62",
  "pièce": "C62",
  ensemble: "C62",
  lot: "C62",
  heure: "HUR",
  h: "HUR",
  jour: "DAY",
  j: "DAY",
  m: "MTR",
  ml: "MTR",
  "m²": "MTK",
  m2: "MTK",
  "m³": "MTQ",
  m3: "MTQ",
  kg: "KGM",
  l: "LTR",
};

function codeUnite(unite: string): string {
  return CODES_UNITE[unite.trim().toLowerCase()] ?? "C62";
}

/** Dérive le SIREN (9 chiffres) d'un SIRET (14 chiffres = SIREN + NIC à 5 chiffres), pour l'adressage Peppol France (schéma 0225). */
export function siren(siret: string): string {
  return siret.replace(/\s/g, "").slice(0, 9);
}

/** Formate un montant en centimes vers une chaîne décimale à 2 décimales (format attendu par le schéma UBL). */
function montant(cents: number): string {
  return (cents / 100).toFixed(2);
}

/** Formate un nombre (quantité, taux de TVA) sans l'arrondir à 2 décimales — le schéma UBL l'autorise. */
function nombreDecimal(valeur: number): string {
  return String(Math.round(valeur * 1_000_000) / 1_000_000);
}

/** Catégorie de taxe UBL (UNCL5305, avec son TaxScheme requis) : "Z" pour un taux à 0 %, "S" (taux normal) sinon. */
function categorieTva(taux: number) {
  return {
    "cbc:ID": taux === 0 ? "Z" : "S",
    "cbc:Percent": nombreDecimal(taux),
    "cac:TaxScheme": { "cbc:ID": "VAT" },
  };
}

type EntrepriseVendeur = Pick<
  Tables<"entreprises">,
  "nom" | "adresse" | "ville" | "code_postal" | "siret" | "numero_tva" | "assujetti_tva"
>;
type ClientAcheteur = Pick<Tables<"clients">, "nom" | "adresse" | "siret">;
type DocumentFacture = Pick<Tables<"documents">, "numero" | "date_emission" | "date_echeance" | "lignes">;

/** Construit l'objet "Invoice" (format interne UBL attendu par @e-invoice-eu/core) à partir d'une facture ArtisanRDV. */
export function construireInvoiceUbl(document: DocumentFacture, entreprise: EntrepriseVendeur, client: ClientAcheteur) {
  const lignes = (document.lignes as unknown as LigneDocument[]) ?? [];
  const totaux = calculerTotaux(lignes);

  const partieVendeur: Record<string, unknown> = {
    "cbc:EndpointID": entreprise.siret ? siren(entreprise.siret) : "",
    "cbc:EndpointID@schemeID": "0225",
    "cac:PartyLegalEntity": {
      "cbc:RegistrationName": entreprise.nom,
      ...(entreprise.siret ? { "cbc:CompanyID": siren(entreprise.siret) } : {}),
    },
    "cac:PostalAddress": {
      "cbc:StreetName": entreprise.adresse ?? "",
      "cbc:CityName": entreprise.ville ?? "",
      "cbc:PostalZone": entreprise.code_postal ?? "",
      "cac:Country": { "cbc:IdentificationCode": "FR" },
    },
  };
  if (entreprise.assujetti_tva && entreprise.numero_tva) {
    partieVendeur["cac:PartyTaxScheme"] = [{ "cbc:CompanyID": entreprise.numero_tva, "cac:TaxScheme": { "cbc:ID": "VAT" } }];
  }

  const partieAcheteur: Record<string, unknown> = {
    "cbc:EndpointID": client.siret ? siren(client.siret) : "",
    "cbc:EndpointID@schemeID": "0225",
    "cac:PartyLegalEntity": {
      "cbc:RegistrationName": client.nom,
      ...(client.siret ? { "cbc:CompanyID": siren(client.siret) } : {}),
    },
    "cac:PostalAddress": {
      "cbc:StreetName": client.adresse ?? "",
      "cac:Country": { "cbc:IdentificationCode": "FR" },
    },
  };

  const lignesUbl = lignes.map((ligne, index) => ({
    "cbc:ID": String(index + 1),
    "cbc:InvoicedQuantity": nombreDecimal(ligne.quantite),
    "cbc:InvoicedQuantity@unitCode": codeUnite(ligne.unite),
    "cbc:LineExtensionAmount": montant(Math.round(ligne.quantite * ligne.prixUnitaireCents)),
    "cbc:LineExtensionAmount@currencyID": "EUR",
    "cac:Item": { "cbc:Name": ligne.designation, "cac:ClassifiedTaxCategory": categorieTva(ligne.tauxTva) },
    "cac:Price": { "cbc:PriceAmount": montant(ligne.prixUnitaireCents), "cbc:PriceAmount@currencyID": "EUR" },
  }));

  const sousTotauxTva = totaux.parTaux.map((t) => ({
    "cbc:TaxableAmount": montant(t.baseHT),
    "cbc:TaxableAmount@currencyID": "EUR",
    "cbc:TaxAmount": montant(t.montantTva),
    "cbc:TaxAmount@currencyID": "EUR",
    "cac:TaxCategory": categorieTva(t.taux),
  }));

  return {
    "ubl:Invoice": {
      "cbc:ID": document.numero,
      "cbc:IssueDate": document.date_emission.slice(0, 10),
      ...(document.date_echeance ? { "cbc:DueDate": document.date_echeance.slice(0, 10) } : {}),
      "cbc:DocumentCurrencyCode": "EUR",
      "cbc:InvoiceTypeCode": "380",
      "cac:AccountingSupplierParty": { "cac:Party": partieVendeur },
      "cac:AccountingCustomerParty": { "cac:Party": partieAcheteur },
      "cac:InvoiceLine": lignesUbl,
      "cac:TaxTotal": [
        {
          "cbc:TaxAmount": montant(totaux.totalTVA),
          "cbc:TaxAmount@currencyID": "EUR",
          "cac:TaxSubtotal": sousTotauxTva,
        },
      ],
      "cac:LegalMonetaryTotal": {
        "cbc:LineExtensionAmount": montant(totaux.totalHT),
        "cbc:LineExtensionAmount@currencyID": "EUR",
        "cbc:TaxExclusiveAmount": montant(totaux.totalHT),
        "cbc:TaxExclusiveAmount@currencyID": "EUR",
        "cbc:TaxInclusiveAmount": montant(totaux.totalTTC),
        "cbc:TaxInclusiveAmount@currencyID": "EUR",
        "cbc:PayableAmount": montant(totaux.totalTTC),
        "cbc:PayableAmount@currencyID": "EUR",
      },
    },
  };
}

/** Génère le XML (CII) conforme EN 16931 d'une facture ArtisanRDV, prêt à être envoyé à une plateforme agréée. */
export async function genererXmlFacture(
  document: DocumentFacture,
  entreprise: EntrepriseVendeur,
  client: ClientAcheteur,
): Promise<string> {
  const invoiceService = new InvoiceService(console);
  const invoiceData = construireInvoiceUbl(document, entreprise, client);
  const resultat = await invoiceService.generate(invoiceData as never, { format: "CII" } as never);

  if (typeof resultat === "string") return resultat;
  if (Buffer.isBuffer(resultat)) return resultat.toString("utf-8");
  const objet = resultat as unknown as Record<string, unknown>;
  const candidat = objet?.xml ?? objet?.content ?? objet?.data ?? objet?.buffer;
  if (typeof candidat === "string") return candidat;
  if (Buffer.isBuffer(candidat)) return candidat.toString("utf-8");
  throw new Error("Format de retour inattendu de la génération Factur-X/CII.");
}
