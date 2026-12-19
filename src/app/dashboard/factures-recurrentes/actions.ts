"use server";

import { revalidatePath } from "next/cache";
import { getEntrepriseContext } from "@/lib/dashboard/context";
import { createAdminClient } from "@/lib/supabase/admin";
import type { LigneDocument } from "@/lib/documents/types";

type AdminClient = NonNullable<ReturnType<typeof createAdminClient>>;

function admin(): AdminClient {
  const client = createAdminClient();
  if (!client) throw new Error("La connexion à la base de données n'est pas configurée.");
  return client;
}

type Resultat<T extends object = object> = ({ ok: true } & T) | { ok: false; erreur: string };

const INTERVALLES = ["mensuel", "trimestriel", "annuel"] as const;
type Intervalle = (typeof INTERVALLES)[number];

function parserLignes(json: string): LigneDocument[] {
  const lignes = JSON.parse(json) as LigneDocument[];
  if (!Array.isArray(lignes) || lignes.length === 0) throw new Error("Ajoutez au moins une ligne à facturer.");
  for (const ligne of lignes) {
    if (!ligne.id || !ligne.designation) throw new Error("Chaque ligne doit avoir une désignation.");
  }
  return lignes;
}

export async function creerFactureRecurrente(formData: FormData): Promise<Resultat<{ id: string }>> {
  const { entreprise, userId } = await getEntrepriseContext();
  try {
    const supabase = admin();
    const clientId = String(formData.get("clientId") ?? "").trim();
    if (!clientId) throw new Error("Choisissez un client.");
    const titre = String(formData.get("titre") ?? "").trim();
    if (!titre) throw new Error("Donnez un titre à cette facture récurrente.");
    const intervalle = String(formData.get("intervalle") ?? "") as Intervalle;
    if (!INTERVALLES.includes(intervalle)) throw new Error("Intervalle invalide.");
    const prochaineGeneration = String(formData.get("prochaineGeneration") ?? "").trim();
    if (!prochaineGeneration) throw new Error("Choisissez la date de la première facture.");
    const notes = String(formData.get("notes") ?? "").trim() || null;
    const lignes = parserLignes(String(formData.get("lignesJson") ?? "[]"));

    const { data: client, error: erreurClient } = await supabase
      .from("clients")
      .select("id")
      .eq("id", clientId)
      .eq("entreprise_id", entreprise.id)
      .maybeSingle();
    if (erreurClient) throw new Error(erreurClient.message);
    if (!client) throw new Error("Client introuvable.");

    const { data, error } = await supabase
      .from("factures_recurrentes")
      .insert({
        entreprise_id: entreprise.id,
        client_id: clientId,
        titre,
        lignes,
        notes,
        intervalle,
        prochaine_generation: prochaineGeneration,
        created_by: userId,
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);

    revalidatePath("/dashboard/factures-recurrentes");
    return { ok: true, id: data.id as string };
  } catch (err) {
    return { ok: false, erreur: err instanceof Error ? err.message : "Une erreur est survenue." };
  }
}

export async function basculerFactureRecurrente(id: string, active: boolean): Promise<Resultat> {
  const { entreprise } = await getEntrepriseContext();
  try {
    const supabase = admin();
    const { error } = await supabase
      .from("factures_recurrentes")
      .update({ active })
      .eq("id", id)
      .eq("entreprise_id", entreprise.id);
    if (error) throw new Error(error.message);
    revalidatePath("/dashboard/factures-recurrentes");
    return { ok: true };
  } catch (err) {
    return { ok: false, erreur: err instanceof Error ? err.message : "Une erreur est survenue." };
  }
}

export async function supprimerFactureRecurrente(id: string): Promise<Resultat> {
  const { entreprise } = await getEntrepriseContext();
  try {
    const supabase = admin();
    const { error } = await supabase.from("factures_recurrentes").delete().eq("id", id).eq("entreprise_id", entreprise.id);
    if (error) throw new Error(error.message);
    revalidatePath("/dashboard/factures-recurrentes");
    return { ok: true };
  } catch (err) {
    return { ok: false, erreur: err instanceof Error ? err.message : "Une erreur est survenue." };
  }
}
