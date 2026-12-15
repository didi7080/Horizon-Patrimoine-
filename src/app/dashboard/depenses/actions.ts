"use server";

import { revalidatePath } from "next/cache";
import { getEntrepriseContext } from "@/lib/dashboard/context";
import { createAdminClient } from "@/lib/supabase/admin";
import { fichierSur, TYPES_JUSTIFICATIF } from "@/lib/upload-securise";
import { getAnthropic, MODELE_ASSISTANT } from "@/lib/assistant/client";
import { CATEGORIES_DEPENSE } from "@/lib/depenses/types";
import { envoyerDepenseAuComptable } from "@/lib/depenses/envoi-email";

const BUCKET_JUSTIFICATIFS = "depenses-justificatifs";

const MEDIA_TYPES_VISION: Record<string, "image/jpeg" | "image/png" | "image/webp"> = {
  "image/jpeg": "image/jpeg",
  "image/png": "image/png",
  "image/webp": "image/webp",
};

type ResultatLecture =
  | { ok: true; date: string | null; montant: number | null; categorie: string | null; description: string | null }
  | { ok: false; erreur: string };

/** Lit un ticket/une facture en photo via l'IA et propose un pré-remplissage (date, montant, catégorie, description) — jamais enregistré directement, toujours à valider par l'artisan avant de confirmer. */
export async function lireJustificatifDepense(formData: FormData): Promise<ResultatLecture> {
  await getEntrepriseContext();

  try {
    const fichier = formData.get("justificatif");
    if (!(fichier instanceof File) || fichier.size === 0) {
      throw new Error("Aucune photo à lire.");
    }
    if (fichier.size > 8 * 1024 * 1024) throw new Error("La photo est trop volumineuse (8 Mo maximum).");

    const justificatif = fichierSur(fichier.name, TYPES_JUSTIFICATIF);
    const mediaType = justificatif ? MEDIA_TYPES_VISION[justificatif.contentType] : undefined;
    if (!mediaType) {
      throw new Error("Lecture automatique disponible uniquement pour les photos (jpg, png, webp) — pas pour les PDF ni HEIC.");
    }

    const anthropic = getAnthropic();
    if (!anthropic) throw new Error("La lecture automatique n'est pas configurée.");

    const base64 = Buffer.from(await fichier.arrayBuffer()).toString("base64");

    const reponse = await anthropic.messages.create({
      model: MODELE_ASSISTANT,
      max_tokens: 300,
      messages: [
        {
          role: "user",
          content: [
            { type: "image", source: { type: "base64", media_type: mediaType, data: base64 } },
            {
              type: "text",
              text:
                "Lis ce ticket de caisse ou cette facture et renvoie UNIQUEMENT un objet JSON (sans texte autour, sans balises markdown), avec ces clés : " +
                '"date" (format AAAA-MM-JJ, ou null si illisible), "montant" (nombre, le montant TTC total en euros, ou null), ' +
                `"categorie" (une seule valeur EXACTEMENT parmi : ${CATEGORIES_DEPENSE.join(", ")} — choisis la plus probable, ou null si aucune ne convient), ` +
                '"description" (nom du commerçant/fournisseur et objet de l\'achat en quelques mots, ou null). ' +
                "Si le document n'est pas un ticket ou une facture lisible, renvoie toutes les valeurs à null.",
            },
          ],
        },
      ],
    });

    const bloc = reponse.content.find((b) => b.type === "text");
    if (!bloc || bloc.type !== "text") throw new Error("Réponse inattendue de l'IA.");

    let donnees: { date?: unknown; montant?: unknown; categorie?: unknown; description?: unknown };
    try {
      donnees = JSON.parse(bloc.text.trim());
    } catch {
      throw new Error("Impossible d'interpréter la réponse de l'IA.");
    }

    const categorie =
      typeof donnees.categorie === "string" && (CATEGORIES_DEPENSE as readonly string[]).includes(donnees.categorie)
        ? donnees.categorie
        : null;

    return {
      ok: true,
      date: typeof donnees.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(donnees.date) ? donnees.date : null,
      montant: typeof donnees.montant === "number" && Number.isFinite(donnees.montant) ? donnees.montant : null,
      categorie,
      description: typeof donnees.description === "string" ? donnees.description.trim().slice(0, 200) || null : null,
    };
  } catch (err) {
    return { ok: false, erreur: err instanceof Error ? err.message : "Une erreur est survenue." };
  }
}

function admin() {
  const client = createAdminClient();
  if (!client) throw new Error("La connexion à la base de données n'est pas configurée.");
  return client;
}

type Resultat = { ok: true } | { ok: false; erreur: string };

export async function creerDepense(formData: FormData): Promise<Resultat> {
  const { entreprise, userId, role } = await getEntrepriseContext();

  try {
    const categorie = String(formData.get("categorie") ?? "").trim();
    if (!categorie) throw new Error("La catégorie est requise.");
    const montantEuros = Number(formData.get("montant") ?? 0);
    if (!Number.isFinite(montantEuros) || montantEuros <= 0) throw new Error("Le montant doit être supérieur à 0.");
    const date = String(formData.get("date") ?? "").trim() || new Date().toISOString().slice(0, 10);

    const client = admin();

    let justificatifPath: string | null = null;
    const fichier = formData.get("justificatif");
    if (fichier instanceof File && fichier.size > 0) {
      if (fichier.size > 8 * 1024 * 1024) throw new Error("La photo est trop volumineuse (8 Mo maximum).");
      const justificatif = fichierSur(fichier.name, TYPES_JUSTIFICATIF);
      if (!justificatif) throw new Error("Format de fichier non autorisé (jpg, png, webp ou pdf uniquement).");
      const chemin = `${entreprise.id}/${crypto.randomUUID()}.${justificatif.extension}`;
      const { error: erreurUpload } = await client.storage
        .from(BUCKET_JUSTIFICATIFS)
        .upload(chemin, fichier, { contentType: justificatif.contentType });
      if (erreurUpload) throw new Error("Impossible d'envoyer la photo : " + erreurUpload.message);
      justificatifPath = chemin;
    }

    // Un salarié soumet une dépense à faire valider ; le propriétaire/l'administrateur
    // l'enregistre directement comme avant (il n'a pas à se valider lui-même).
    const statut = role === "salarie" ? "en_attente" : "validee";
    const description = String(formData.get("description") ?? "").trim() || null;
    const montantCents = Math.round(montantEuros * 100);

    const { error } = await client.from("depenses").insert({
      entreprise_id: entreprise.id,
      date,
      categorie,
      description,
      montant_cents: montantCents,
      created_by: userId,
      justificatif_path: justificatifPath,
      statut,
    });
    if (error) throw new Error(error.message);
    if (statut === "validee") {
      await envoyerDepenseAuComptable(
        client,
        { nom: entreprise.nom, emailComptable: entreprise.email_comptable },
        { date, categorie, description, montant_cents: montantCents, justificatif_path: justificatifPath },
      );
    }
    revalidatePath("/dashboard/depenses");
    return { ok: true };
  } catch (err) {
    return { ok: false, erreur: err instanceof Error ? err.message : "Une erreur est survenue." };
  }
}

export async function supprimerDepense(id: string): Promise<Resultat> {
  const { entreprise, userId, role } = await getEntrepriseContext();
  try {
    const base = admin().from("depenses").delete().eq("id", id).eq("entreprise_id", entreprise.id);
    // Un salarié ne peut retirer que ses propres notes de frais pas encore validées.
    const { error } =
      role === "salarie" ? await base.eq("created_by", userId).eq("statut", "en_attente") : await base;
    if (error) throw new Error(error.message);
    revalidatePath("/dashboard/depenses");
    return { ok: true };
  } catch (err) {
    return { ok: false, erreur: err instanceof Error ? err.message : "Une erreur est survenue." };
  }
}

export async function validerDepense(id: string): Promise<Resultat> {
  const { entreprise, role } = await getEntrepriseContext();
  try {
    if (role === "salarie") throw new Error("Seul le gérant peut valider une dépense.");
    const client = admin();
    const { data: depense, error } = await client
      .from("depenses")
      .update({ statut: "validee" })
      .eq("id", id)
      .eq("entreprise_id", entreprise.id)
      .select("date, categorie, description, montant_cents, justificatif_path")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (depense) {
      await envoyerDepenseAuComptable(client, { nom: entreprise.nom, emailComptable: entreprise.email_comptable }, depense);
    }
    revalidatePath("/dashboard/depenses");
    return { ok: true };
  } catch (err) {
    return { ok: false, erreur: err instanceof Error ? err.message : "Une erreur est survenue." };
  }
}

export async function refuserDepense(id: string): Promise<Resultat> {
  const { entreprise, role } = await getEntrepriseContext();
  try {
    if (role === "salarie") throw new Error("Seul le gérant peut refuser une dépense.");
    const { error } = await admin()
      .from("depenses")
      .update({ statut: "refusee" })
      .eq("id", id)
      .eq("entreprise_id", entreprise.id);
    if (error) throw new Error(error.message);
    revalidatePath("/dashboard/depenses");
    return { ok: true };
  } catch (err) {
    return { ok: false, erreur: err instanceof Error ? err.message : "Une erreur est survenue." };
  }
}

export async function urlJustificatif(path: string): Promise<string | null> {
  const { data, error } = await admin().storage.from(BUCKET_JUSTIFICATIFS).createSignedUrl(path, 300);
  if (error) return null;
  return data.signedUrl;
}
