import type { createAdminClient } from "@/lib/supabase/admin";
import { calculerTotaux, type LigneDocument } from "@/lib/documents/types";
import { emailArtisan } from "@/lib/documents/relance";
import { emailConfigure, envoyerEmail } from "@/lib/email/client";

type AdminClient = NonNullable<ReturnType<typeof createAdminClient>>;

export type EmailResultat = { envoye: true } | { envoye: false; raison: string };

type EntrepriseExpeditrice = { nom: string; emailComptable: string | null };
type DocumentPourEnvoi = { numero: string; token: string; date_echeance: string | null; lignes: unknown };
type ClientDestinataire = { nom: string; email: string | null };

/**
 * Envoie au client un e-mail avec le lien public de sa facture (et, s'il est renseigné, met le comptable de
 * l'artisan en copie pour sa comptabilité). Utilisé à la fois par l'envoi manuel et par l'envoi en facturation
 * électronique, pour que le client reçoive toujours sa facture même s'il n'est pas lui-même raccordé à Peppol.
 */
export async function envoyerFactureParEmail(
  admin: AdminClient,
  userId: string,
  entreprise: EntrepriseExpeditrice,
  document: DocumentPourEnvoi,
  client: ClientDestinataire,
): Promise<EmailResultat> {
  if (!client.email) return { envoye: false, raison: "Ce client n'a pas d'adresse e-mail enregistrée." };
  if (!emailConfigure()) return { envoye: false, raison: "L'envoi automatique par e-mail n'est pas configuré sur cette instance." };

  const totaux = calculerTotaux((document.lignes as LigneDocument[] | null) ?? []);
  const totalEuros = (totaux.totalTTC / 100).toFixed(2);
  const base = process.env.NEXT_PUBLIC_SITE_URL ?? "https://artisanrdv.com";
  const lien = `${base}/facture/${document.token}`;
  const objet = `Votre facture ${document.numero} — ${entreprise.nom}`;
  const message = `Bonjour ${client.nom},\n\nVeuillez trouver votre facture ${document.numero} (${totalEuros} € TTC)${document.date_echeance ? `, à régler avant le ${document.date_echeance}` : ""}.\n\nVous pouvez la consulter ici :\n${lien}\n\nCordialement.`;

  const replyTo = await emailArtisan(admin, userId);
  const resultat = await envoyerEmail({
    to: client.email,
    subject: objet,
    text: message,
    replyTo,
    cc: entreprise.emailComptable,
  });
  if (!resultat.ok) return { envoye: false, raison: resultat.erreur };
  return { envoye: true };
}
