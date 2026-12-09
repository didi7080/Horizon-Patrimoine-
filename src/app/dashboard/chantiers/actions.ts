"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getEntrepriseContext } from "@/lib/dashboard/context";
import { getAnthropic, MODELE_ASSISTANT } from "@/lib/assistant/client";

type Resultat = { ok: true } | { ok: false; erreur: string };
type ResultatId = { ok: true; id: string } | { ok: false; erreur: string };
type ResultatTexte = { ok: true; texte: string } | { ok: false; erreur: string };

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
        created_by: userId,
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);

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
    if (!titre) throw new Error("Le titre du chantier est requis.");

    const { data: chantier, error } = await supabase
      .from("chantiers")
      .update({
        titre,
        adresse: adresse || null,
        date_debut_prevue: dateDebut || null,
        date_fin_prevue: dateFin || null,
        notes: notes || null,
      })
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
export async function structurerCompteRendu(texteBrut: string): Promise<ResultatTexte> {
  const texte = texteBrut.trim();
  if (!texte) return { ok: false, erreur: "Rien à structurer : dictez ou tapez d'abord quelques mots." };

  try {
    const anthropic = getAnthropic();
    if (!anthropic) throw new Error("La structuration par l'IA n'est pas configurée.");

    const reponse = await anthropic.messages.create({
      model: MODELE_ASSISTANT,
      max_tokens: 600,
      messages: [
        {
          role: "user",
          content:
            "Voici des notes dictées ou tapées à la hâte par un artisan sur un chantier, probablement décousues ou mal ponctuées. " +
            "Réécris-les en compte-rendu de chantier clair et bien formé, en français, à la troisième personne ou neutre, " +
            "organisé si pertinent en sections courtes parmi : Travaux réalisés, Matériel utilisé ou manquant, Points de vigilance, Prochaines étapes " +
            "(n'inclus que les sections pour lesquelles les notes donnent effectivement de quoi écrire). " +
            "N'invente aucune information absente des notes. " +
            "Texte brut uniquement : pas de markdown (pas d'astérisques, pas de dièses, pas de tirets de puce) — les titres de section sur leur propre ligne suivis de deux-points, les phrases en dessous sur des lignes normales. " +
            "Réponds uniquement avec le compte-rendu, sans préambule ni commentaire.\n\n" +
            `Notes : """${texte}"""`,
        },
      ],
    });

    const bloc = reponse.content.find((b) => b.type === "text");
    if (!bloc || bloc.type !== "text" || !bloc.text.trim()) throw new Error("L'IA n'a renvoyé aucun texte.");

    return { ok: true, texte: bloc.text.trim() };
  } catch (err) {
    return { ok: false, erreur: err instanceof Error ? err.message : "Une erreur est survenue." };
  }
}

export async function ajouterCompteRendu(chantierId: string, texte: string): Promise<Resultat> {
  try {
    if (!texte.trim()) throw new Error("Le compte-rendu est vide.");
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    const { error } = await supabase
      .from("comptes_rendus_chantier")
      .insert({ chantier_id: chantierId, texte: texte.trim(), created_by: user?.id ?? null });
    if (error) throw new Error(error.message);

    revalidatePath(`/dashboard/chantiers/${chantierId}`);
    return { ok: true };
  } catch (err) {
    return { ok: false, erreur: err instanceof Error ? err.message : "Une erreur est survenue." };
  }
}

export async function supprimerCompteRendu(id: string, chantierId: string): Promise<Resultat> {
  try {
    const supabase = await createClient();
    const { error } = await supabase.from("comptes_rendus_chantier").delete().eq("id", id);
    if (error) throw new Error(error.message);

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
