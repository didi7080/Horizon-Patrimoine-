"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getEntrepriseContext } from "@/lib/dashboard/context";
import { getAnthropic, MODELE_ASSISTANT } from "@/lib/assistant/client";
import { fichierSur, TYPES_IMAGE } from "@/lib/upload-securise";
import { notifierAssignationChantier } from "@/lib/notifications/chantiers";
import type Anthropic from "@anthropic-ai/sdk";

type Resultat = { ok: true } | { ok: false; erreur: string };
type ResultatId = { ok: true; id: string } | { ok: false; erreur: string };
type ResultatTexte = { ok: true; texte: string } | { ok: false; erreur: string };

const BUCKET_PHOTOS_CR = "photos-comptes-rendus";

const MEDIA_TYPES_VISION: Record<string, "image/jpeg" | "image/png" | "image/webp"> = {
  "image/jpeg": "image/jpeg",
  "image/png": "image/png",
  "image/webp": "image/webp",
};

const MAX_PHOTOS_COMPTE_RENDU = 5;

/** Convertit les photos d'un FormData en blocs image Claude, en ignorant silencieusement les formats non pris en charge (HEIC, PDF...). */
async function blocsImageDepuisFormData(formData: FormData): Promise<Anthropic.ImageBlockParam[]> {
  const fichiers = formData.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0).slice(0, MAX_PHOTOS_COMPTE_RENDU);
  const blocs: Anthropic.ImageBlockParam[] = [];
  for (const fichier of fichiers) {
    const info = fichierSur(fichier.name, TYPES_IMAGE);
    const mediaType = info ? MEDIA_TYPES_VISION[info.contentType] : undefined;
    if (!mediaType) continue;
    const base64 = Buffer.from(await fichier.arrayBuffer()).toString("base64");
    blocs.push({ type: "image", source: { type: "base64", media_type: mediaType, data: base64 } });
  }
  return blocs;
}

export async function creerChantier(formData: FormData): Promise<ResultatId> {
  const { entreprise, userId } = await getEntrepriseContext();
  try {
    const supabase = await createClient();

    const clientId = String(formData.get("clientId") ?? "").trim();
    const titre = String(formData.get("titre") ?? "").trim();
    const adresse = String(formData.get("adresse") ?? "").trim();
    const dateDebut = String(formData.get("dateDebutPrevue") ?? "").trim();
    const dateFin = String(formData.get("dateFinPrevue") ?? "").trim();
    const notes = String(formData.get("notes") ?? "").trim();
    const salarieId = String(formData.get("salarieId") ?? "").trim();

    if (!clientId) throw new Error("Le client est requis.");
    if (!titre) throw new Error("Le titre du chantier est requis.");

    const { data, error } = await supabase
      .from("chantiers")
      .insert({
        entreprise_id: entreprise.id,
        client_id: clientId,
        titre,
        adresse: adresse || null,
        date_debut_prevue: dateDebut || null,
        date_fin_prevue: dateFin || null,
        notes: notes || null,
        salarie_id: salarieId || null,
        created_by: userId,
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);

    if (salarieId) await notifierAssignationChantier(data.id);

    revalidatePath("/dashboard/chantiers");
    revalidatePath(`/dashboard/clients/${clientId}`);
    return { ok: true, id: data.id };
  } catch (err) {
    return { ok: false, erreur: err instanceof Error ? err.message : "Une erreur est survenue." };
  }
}

export async function mettreAJourChantier(id: string, formData: FormData): Promise<Resultat> {
  try {
    const supabase = await createClient();

    const titre = String(formData.get("titre") ?? "").trim();
    const adresse = String(formData.get("adresse") ?? "").trim();
    const dateDebut = String(formData.get("dateDebutPrevue") ?? "").trim();
    const dateFin = String(formData.get("dateFinPrevue") ?? "").trim();
    const notes = String(formData.get("notes") ?? "").trim();
    const salarieId = String(formData.get("salarieId") ?? "").trim();
    if (!titre) throw new Error("Le titre du chantier est requis.");

    const { data: avant } = await supabase.from("chantiers").select("salarie_id").eq("id", id).single();

    const { data: chantier, error } = await supabase
      .from("chantiers")
      .update({
        titre,
        adresse: adresse || null,
        date_debut_prevue: dateDebut || null,
        date_fin_prevue: dateFin || null,
        notes: notes || null,
        salarie_id: salarieId || null,
      })
      .eq("id", id)
      .select("client_id")
      .single();
    if (error) throw new Error(error.message);

    if (salarieId && salarieId !== avant?.salarie_id) await notifierAssignationChantier(id);

    revalidatePath("/dashboard/chantiers");
    revalidatePath(`/dashboard/chantiers/${id}`);
    revalidatePath(`/dashboard/clients/${chantier.client_id}`);
    return { ok: true };
  } catch (err) {
    return { ok: false, erreur: err instanceof Error ? err.message : "Une erreur est survenue." };
  }
}

export async function changerStatutChantier(id: string, statut: "en_cours" | "termine" | "annule"): Promise<Resultat> {
  try {
    const supabase = await createClient();
    const { data: chantier, error } = await supabase
      .from("chantiers")
      .update({ statut })
      .eq("id", id)
      .select("client_id")
      .single();
    if (error) throw new Error(error.message);

    revalidatePath("/dashboard/chantiers");
    revalidatePath(`/dashboard/chantiers/${id}`);
    revalidatePath(`/dashboard/clients/${chantier.client_id}`);
    return { ok: true };
  } catch (err) {
    return { ok: false, erreur: err instanceof Error ? err.message : "Une erreur est survenue." };
  }
}

export async function ajouterEtape(chantierId: string, titre: string): Promise<Resultat> {
  try {
    const supabase = await createClient();
    if (!titre.trim()) throw new Error("Le titre de l'étape est requis.");

    const { count } = await supabase
      .from("etapes_chantier")
      .select("id", { count: "exact", head: true })
      .eq("chantier_id", chantierId);

    const { error } = await supabase
      .from("etapes_chantier")
      .insert({ chantier_id: chantierId, titre: titre.trim(), ordre: count ?? 0 });
    if (error) throw new Error(error.message);

    revalidatePath(`/dashboard/chantiers/${chantierId}`);
    return { ok: true };
  } catch (err) {
    return { ok: false, erreur: err instanceof Error ? err.message : "Une erreur est survenue." };
  }
}

export async function basculerEtape(etapeId: string, chantierId: string, fait: boolean): Promise<Resultat> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    const { error } = await supabase
      .from("etapes_chantier")
      .update({
        fait,
        fait_par: fait ? (user?.id ?? null) : null,
        fait_le: fait ? new Date().toISOString() : null,
      })
      .eq("id", etapeId);
    if (error) throw new Error(error.message);

    revalidatePath(`/dashboard/chantiers/${chantierId}`);
    revalidatePath("/dashboard/chantiers");
    return { ok: true };
  } catch (err) {
    return { ok: false, erreur: err instanceof Error ? err.message : "Une erreur est survenue." };
  }
}

export async function supprimerEtape(etapeId: string, chantierId: string): Promise<Resultat> {
  try {
    const supabase = await createClient();
    const { error } = await supabase.from("etapes_chantier").delete().eq("id", etapeId);
    if (error) throw new Error(error.message);

    revalidatePath(`/dashboard/chantiers/${chantierId}`);
    revalidatePath("/dashboard/chantiers");
    return { ok: true };
  } catch (err) {
    return { ok: false, erreur: err instanceof Error ? err.message : "Une erreur est survenue." };
  }
}

/** Structure un texte dicté (à la voix via le clavier du téléphone, ou tapé) en compte-rendu de chantier clair — ne l'enregistre pas, l'artisan relit et valide avant. */
/** `formData` : "texte" (notes dictées/tapées, peut être vide si des photos sont jointes) + "photos" (0 à 5 fichiers image). */
export async function structurerCompteRendu(formData: FormData): Promise<ResultatTexte> {
  const texte = String(formData.get("texte") ?? "").trim();
  const blocsImage = await blocsImageDepuisFormData(formData);
  if (!texte && blocsImage.length === 0) {
    return { ok: false, erreur: "Rien à structurer : dictez quelques mots ou joignez une photo." };
  }

  try {
    const anthropic = getAnthropic();
    if (!anthropic) throw new Error("La structuration par l'IA n'est pas configurée.");

    const consigne =
      "Voici des notes de chantier dictées ou tapées à la hâte par un artisan, probablement décousues ou mal ponctuées" +
      (blocsImage.length > 0 ? ", accompagnées de photos prises sur le chantier" : "") +
      ". Réécris le tout en compte-rendu de chantier clair et bien formé, en français, à la troisième personne ou neutre, " +
      "organisé si pertinent en sections courtes parmi : Travaux réalisés, Matériel utilisé ou manquant, Points de vigilance, Prochaines étapes " +
      "(n'inclus que les sections pour lesquelles les notes ou les photos donnent effectivement de quoi écrire). " +
      (blocsImage.length > 0
        ? "Décris ce que montrent les photos (état des travaux, finitions, éventuels défauts visibles) et intègre ça naturellement dans les sections concernées. "
        : "") +
      "N'invente aucune information absente des notes et des photos. " +
      "Texte brut uniquement : pas de markdown (pas d'astérisques, pas de dièses, pas de tirets de puce) — les titres de section sur leur propre ligne suivis de deux-points, les phrases en dessous sur des lignes normales. " +
      "Réponds uniquement avec le compte-rendu, sans préambule ni commentaire." +
      (texte ? `\n\nNotes : """${texte}"""` : "\n\nAucune note écrite : base-toi uniquement sur les photos.");

    const reponse = await anthropic.messages.create({
      model: MODELE_ASSISTANT,
      max_tokens: 600,
      messages: [{ role: "user", content: [...blocsImage, { type: "text", text: consigne }] }],
    });

    const bloc = reponse.content.find((b) => b.type === "text");
    if (!bloc || bloc.type !== "text" || !bloc.text.trim()) throw new Error("L'IA n'a renvoyé aucun texte.");

    return { ok: true, texte: bloc.text.trim() };
  } catch (err) {
    return { ok: false, erreur: err instanceof Error ? err.message : "Une erreur est survenue." };
  }
}

/** `formData` : "texte" (compte-rendu final) + "photos" (0 à 5 fichiers image, conservées avec le compte-rendu). */
export async function ajouterCompteRendu(chantierId: string, formData: FormData): Promise<Resultat> {
  const { entreprise, userId } = await getEntrepriseContext();
  try {
    const texte = String(formData.get("texte") ?? "").trim();
    if (!texte) throw new Error("Le compte-rendu est vide.");

    const supabase = await createClient();
    const { data: compteRendu, error } = await supabase
      .from("comptes_rendus_chantier")
      .insert({ chantier_id: chantierId, texte, created_by: userId })
      .select("id")
      .single();
    if (error) throw new Error(error.message);

    const fichiers = formData.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);
    const latitudes = formData.getAll("latitudes").map((v) => (v ? Number(v) : null));
    const longitudes = formData.getAll("longitudes").map((v) => (v ? Number(v) : null));
    if (fichiers.length > 0) {
      const admin = createAdminClient();
      if (admin) {
        for (const [index, fichier] of fichiers.slice(0, MAX_PHOTOS_COMPTE_RENDU).entries()) {
          if (fichier.size > 8 * 1024 * 1024) continue;
          const info = fichierSur(fichier.name, TYPES_IMAGE);
          if (!info) continue;
          const chemin = `${entreprise.id}/${compteRendu.id}/${crypto.randomUUID()}.${info.extension}`;
          const { error: erreurUpload } = await admin.storage
            .from(BUCKET_PHOTOS_CR)
            .upload(chemin, fichier, { contentType: info.contentType });
          if (erreurUpload) continue;
          await admin.from("photos_compte_rendu").insert({
            entreprise_id: entreprise.id,
            compte_rendu_id: compteRendu.id,
            chemin_stockage: chemin,
            created_by: userId,
            latitude: latitudes[index] ?? null,
            longitude: longitudes[index] ?? null,
          });
        }
      }
    }

    revalidatePath(`/dashboard/chantiers/${chantierId}`);
    return { ok: true };
  } catch (err) {
    return { ok: false, erreur: err instanceof Error ? err.message : "Une erreur est survenue." };
  }
}

export async function supprimerCompteRendu(id: string, chantierId: string): Promise<Resultat> {
  try {
    const supabase = await createClient();
    const { data: photos } = await supabase.from("photos_compte_rendu").select("chemin_stockage").eq("compte_rendu_id", id);

    const { error } = await supabase.from("comptes_rendus_chantier").delete().eq("id", id);
    if (error) throw new Error(error.message);

    if (photos && photos.length > 0) {
      const admin = createAdminClient();
      if (admin) await admin.storage.from(BUCKET_PHOTOS_CR).remove(photos.map((p) => p.chemin_stockage));
    }

    revalidatePath(`/dashboard/chantiers/${chantierId}`);
    return { ok: true };
  } catch (err) {
    return { ok: false, erreur: err instanceof Error ? err.message : "Une erreur est survenue." };
  }
}

export async function lierChantierRdv(chantierId: string, rdvId: string): Promise<Resultat> {
  return lierRdvChantier(rdvId, chantierId);
}

export async function lierChantierDocument(chantierId: string, documentId: string): Promise<Resultat> {
  return lierDocumentChantier(documentId, chantierId);
}

export async function lierRdvChantier(rdvId: string, chantierId: string | null): Promise<Resultat> {
  try {
    const supabase = await createClient();
    const { error } = await supabase.from("rendez_vous").update({ chantier_id: chantierId }).eq("id", rdvId);
    if (error) throw new Error(error.message);

    revalidatePath("/dashboard");
    revalidatePath("/dashboard/rendez-vous");
    revalidatePath("/dashboard/ma-journee");
    if (chantierId) revalidatePath(`/dashboard/chantiers/${chantierId}`);
    return { ok: true };
  } catch (err) {
    return { ok: false, erreur: err instanceof Error ? err.message : "Une erreur est survenue." };
  }
}

export async function lierDocumentChantier(documentId: string, chantierId: string | null): Promise<Resultat> {
  const { entreprise } = await getEntrepriseContext();
  try {
    // La table `documents` n'a aucune policy RLS pour les utilisateurs authentifiés :
    // on passe par le client admin, en filtrant nous-mêmes sur l'entreprise appelante.
    const admin = createAdminClient();
    if (!admin) throw new Error("Service indisponible.");
    const { error } = await admin
      .from("documents")
      .update({ chantier_id: chantierId })
      .eq("id", documentId)
      .eq("entreprise_id", entreprise.id);
    if (error) throw new Error(error.message);

    revalidatePath("/dashboard/documents");
    revalidatePath(`/dashboard/documents/${documentId}`);
    if (chantierId) revalidatePath(`/dashboard/chantiers/${chantierId}`);
    return { ok: true };
  } catch (err) {
    return { ok: false, erreur: err instanceof Error ? err.message : "Une erreur est survenue." };
  }
}

export async function demarrerPointageChantier(chantierId: string): Promise<Resultat> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) throw new Error("Non authentifié.");

    const { data: monSalarie } = await supabase.from("salaries").select("id").eq("profile_id", user.id).maybeSingle();
    if (!monSalarie) throw new Error("Aucune fiche salarié n'est associée à votre compte.");

    const { data: enCours } = await supabase
      .from("pointages_chantier")
      .select("id")
      .eq("salarie_id", monSalarie.id)
      .is("fin", null)
      .maybeSingle();
    if (enCours) throw new Error("Un chronomètre est déjà en cours sur un autre chantier.");

    const { error } = await supabase.from("pointages_chantier").insert({ chantier_id: chantierId, salarie_id: monSalarie.id });
    if (error) throw new Error(error.message);

    revalidatePath(`/dashboard/chantiers/${chantierId}`);
    return { ok: true };
  } catch (err) {
    return { ok: false, erreur: err instanceof Error ? err.message : "Une erreur est survenue." };
  }
}

export async function arreterPointageChantier(pointageId: string, chantierId: string): Promise<Resultat> {
  try {
    const supabase = await createClient();
    const { error } = await supabase.from("pointages_chantier").update({ fin: new Date().toISOString() }).eq("id", pointageId);
    if (error) throw new Error(error.message);

    revalidatePath(`/dashboard/chantiers/${chantierId}`);
    return { ok: true };
  } catch (err) {
    return { ok: false, erreur: err instanceof Error ? err.message : "Une erreur est survenue." };
  }
}
