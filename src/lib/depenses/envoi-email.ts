import type { createAdminClient } from "@/lib/supabase/admin";
import { formatPrix } from "@/lib/utils";
import { emailConfigure, envoyerEmail } from "@/lib/email/client";

type AdminClient = NonNullable<ReturnType<typeof createAdminClient>>;

const BUCKET_JUSTIFICATIFS = "depenses-justificatifs";

type DepensePourEnvoi = {
  date: string;
  categorie: string;
  description: string | null;
  montant_cents: number;
  justificatif_path: string | null;
};

/**
 * Envoie une dépense validée au comptable de l'artisan (justificatif en pièce jointe s'il y en a un).
 * Best-effort et silencieux : ne bloque jamais la validation de la dépense si l'e-mail du comptable
 * n'est pas renseigné ou si l'envoi échoue.
 */
export async function envoyerDepenseAuComptable(
  admin: AdminClient,
  entreprise: { nom: string; emailComptable: string | null },
  depense: DepensePourEnvoi,
): Promise<void> {
  if (!entreprise.emailComptable || !emailConfigure()) return;

  const attachments: { filename: string; contentBase64: string }[] = [];
  if (depense.justificatif_path) {
    const { data } = await admin.storage.from(BUCKET_JUSTIFICATIFS).download(depense.justificatif_path);
    if (data) {
      const extension = depense.justificatif_path.split(".").pop() ?? "jpg";
      const contentBase64 = Buffer.from(await data.arrayBuffer()).toString("base64");
      attachments.push({ filename: `justificatif.${extension}`, contentBase64 });
    }
  }

  const objet = `Note de frais validée — ${depense.categorie} (${formatPrix(depense.montant_cents)})`;
  const message = `Bonjour,\n\nUne dépense vient d'être validée pour ${entreprise.nom} :\n\nDate : ${depense.date}\nCatégorie : ${depense.categorie}\nMontant : ${formatPrix(depense.montant_cents)}${depense.description ? `\nDescription : ${depense.description}` : ""}${attachments.length ? "\n\nLe justificatif est joint à cet e-mail." : ""}\n\nCordialement.`;

  await envoyerEmail({ to: entreprise.emailComptable, subject: objet, text: message, attachments });
}
