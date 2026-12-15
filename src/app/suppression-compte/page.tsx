import type { Metadata } from "next";
import { PageLegale } from "@/components/marketing/page-legale";

export const metadata: Metadata = { title: "Suppression de compte et de données — ArtisanRDV" };

export default function SuppressionComptePage() {
  return (
    <PageLegale titre="Suppression de compte et de données" maj="15 décembre 2026">
      <h2>Comment demander la suppression</h2>
      <p>
        Envoyez un e-mail à <strong>contact@artisanrdv.com</strong>, depuis l’adresse associée à
        votre compte, en indiquant « Suppression de compte » dans l’objet. Nous traitons la
        demande sous 30 jours maximum.
      </p>

      <h2>Qui peut demander quoi</h2>
      <ul>
        <li>
          <strong>Un gérant</strong> peut demander la suppression complète du compte entreprise :
          toutes les données de l’entreprise sont alors supprimées ou anonymisées, sous réserve
          des durées de conservation légales ci-dessous.
        </li>
        <li>
          <strong>Un salarié</strong> peut demander le retrait de son propre compte utilisateur ;
          les données de l’entreprise (clients, rendez-vous, documents) restent accessibles au
          gérant.
        </li>
        <li>
          <strong>Un client final</strong> ayant simplement pris rendez-vous peut demander la
          suppression de ses coordonnées auprès de l’artisan concerné ou directement auprès
          d’ArtisanRDV.
        </li>
      </ul>

      <h2>Ce qui est supprimé</h2>
      <p>
        Le compte, les informations de profil, les rendez-vous, les photos, les comptes-rendus de
        chantier et les notifications liées sont supprimés. Les jetons de notification et
        identifiants d’appareil sont révoqués.
      </p>

      <h2>Ce qui est conservé, et pourquoi</h2>
      <p>
        Les factures et pièces comptables sont conservées pendant la durée légale de conservation
        applicable en France (en principe 10 ans pour les documents comptables), conformément à
        nos obligations légales, avant suppression. Elles sont archivées et ne sont plus
        utilisées à d’autres fins durant cette période.
      </p>
    </PageLegale>
  );
}
