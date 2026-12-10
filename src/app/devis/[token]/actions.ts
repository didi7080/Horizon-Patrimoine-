"use server";

import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";

type Resultat = { ok: true } | { ok: false; erreur: string };

/** Réponse du client à un devis public : refus simple, ou acceptation avec signature (pad dessiné + nom tapé) obligatoire. IP/user-agent capturés côté serveur pour la preuve de consentement. */
export async function repondreDevisPublic(
  token: string,
  accepter: boolean,
  signatureImage?: string | null,
  signatureNom?: string | null,
): Promise<Resultat> {
  try {
    const h = await headers();
    const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || h.get("x-real-ip") || null;
    const userAgent = h.get("user-agent");

    const supabase = await createClient();
    const { error } = await supabase.rpc("repondre_devis_public", {
      p_token: token,
      p_accepter: accepter,
      p_signature_image: accepter ? (signatureImage ?? undefined) : undefined,
      p_signature_nom: accepter ? (signatureNom ?? undefined) : undefined,
      p_ip: ip ?? undefined,
      p_user_agent: userAgent ?? undefined,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  } catch (err) {
    return { ok: false, erreur: err instanceof Error ? err.message : "Une erreur est survenue." };
  }
}
