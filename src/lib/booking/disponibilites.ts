"use server";

import { createAnonClient } from "@/lib/supabase/anon";
import { createAdminClient } from "@/lib/supabase/admin";
import { creneauxOccupesGoogle, type PeriodeOccupee } from "@/lib/google-calendar/client";
import { chevauche } from "@/lib/booking/chevauchement";
import type { Creneau } from "@/components/booking/calendrier-creneaux";

type Resultat = { ok: true; creneaux: Creneau[] } | { ok: false; erreur: string };

/**
 * Créneaux disponibles pour une prestation/salarié sur une période, en
 * retirant ceux qui chevauchent une occupation sur l'agenda Google personnel
 * du salarié (rendez-vous perso non saisi dans ArtisanRDV). Si le salarié n'a
 * pas connecté Google, ou si l'appel à Google échoue pour une raison
 * quelconque, les créneaux bruts de creneaux_disponibles sont renvoyés tels
 * quels : ce filtrage ne doit jamais empêcher une réservation de fonctionner.
 */
export async function creneauxDisponibles(params: {
  prestationId: string;
  salarieId: string;
  from: string;
  to: string;
}): Promise<Resultat> {
  const anon = createAnonClient();
  const { data, error } = await anon.rpc("creneaux_disponibles", {
    p_prestation: params.prestationId,
    p_salarie: params.salarieId,
    p_from: params.from,
    p_to: params.to,
  });

  if (error) return { ok: false, erreur: "Impossible de charger les disponibilités pour le moment." };
  const creneaux = (data ?? []) as Creneau[];
  if (creneaux.length === 0) return { ok: true, creneaux };

  const admin = createAdminClient();
  if (!admin) return { ok: true, creneaux };

  const { data: salarie } = await admin
    .from("salaries")
    .select("google_refresh_token")
    .eq("id", params.salarieId)
    .maybeSingle();
  if (!salarie?.google_refresh_token) return { ok: true, creneaux };

  const timeMin = creneaux.reduce((min, c) => (c.debut < min ? c.debut : min), creneaux[0].debut);
  const timeMax = creneaux.reduce((max, c) => (c.fin > max ? c.fin : max), creneaux[0].fin);
  const occupes: PeriodeOccupee[] | null = await creneauxOccupesGoogle(salarie.google_refresh_token, timeMin, timeMax);
  if (!occupes) return { ok: true, creneaux };

  const libres = creneaux.filter((c) => !occupes.some((o) => chevauche(c.debut, c.fin, o.start, o.end)));
  return { ok: true, creneaux: libres };
}
