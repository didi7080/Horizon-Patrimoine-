import type { createAdminClient } from "@/lib/supabase/admin";
import type { TypeDocument } from "@/lib/documents/types";

type AdminClient = NonNullable<ReturnType<typeof createAdminClient>>;

/**
 * Numéro séquentiel, continu et sans trou par entreprise/type/année (ex. F-2026-0001).
 * Partagé entre la création manuelle d'un document et la génération automatique des
 * factures récurrentes, pour que les deux alimentent le même compteur.
 */
export async function prochainNumero(supabase: AdminClient, entrepriseId: string, type: TypeDocument): Promise<string> {
  const annee = new Date().getFullYear();
  const { data: compteur } = await supabase
    .from("compteurs_documents")
    .select("dernier_numero")
    .eq("entreprise_id", entrepriseId)
    .eq("type", type)
    .eq("annee", annee)
    .maybeSingle();
  const prochain = (compteur?.dernier_numero ?? 0) + 1;
  const { error } = await supabase
    .from("compteurs_documents")
    .upsert(
      { entreprise_id: entrepriseId, type, annee, dernier_numero: prochain },
      { onConflict: "entreprise_id,type,annee" },
    );
  if (error) throw new Error(error.message);
  const prefixe = type === "devis" ? "D" : "F";
  return `${prefixe}-${annee}-${String(prochain).padStart(4, "0")}`;
}
