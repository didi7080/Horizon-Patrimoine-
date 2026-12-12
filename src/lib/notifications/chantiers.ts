import { createAdminClient } from "@/lib/supabase/admin";
import { emailConfigure, envoyerEmail } from "@/lib/email/client";
import { envoyerNotificationPush } from "@/lib/push/client";
import { formatDateCourte } from "@/lib/utils";

type AdminClient = NonNullable<ReturnType<typeof createAdminClient>>;

async function emailParProfileId(admin: AdminClient, profileId: string): Promise<string | null> {
  const { data } = await admin.auth.admin.getUserById(profileId);
  return data.user?.email ?? null;
}

/** Prévient le salarié assigné (et le gérant) qu'un chantier vient de lui être attribué ou réattribué. */
export async function notifierAssignationChantier(chantierId: string): Promise<void> {
  const admin = createAdminClient();
  if (!admin) return;

  const { data: chantier } = await admin
    .from("chantiers")
    .select("titre, adresse, date_debut_prevue, entreprise:entreprises(id, nom), salarie:salaries(nom, profile_id)")
    .eq("id", chantierId)
    .maybeSingle();
  if (!chantier) return;

  const entreprise = chantier.entreprise as unknown as { id: string; nom: string } | null;
  const salarie = chantier.salarie as unknown as { nom: string; profile_id: string | null } | null;
  if (!entreprise || !salarie?.profile_id) return;

  const { data: owner } = await admin
    .from("memberships")
    .select("profile_id")
    .eq("entreprise_id", entreprise.id)
    .eq("role", "owner")
    .limit(1)
    .maybeSingle();

  const profileIds = [...new Set([...(owner?.profile_id ? [owner.profile_id] : []), salarie.profile_id])];
  if (profileIds.length === 0) return;

  const sujet = `Chantier assigné — ${chantier.titre}`;
  const message = [
    `${salarie.nom} a été assigné·e au chantier "${chantier.titre}".`,
    ...(chantier.date_debut_prevue ? [`Début prévu : ${formatDateCourte(chantier.date_debut_prevue)}`] : []),
    ...(chantier.adresse ? [`Adresse : ${chantier.adresse}`] : []),
  ].join("\n");

  if (emailConfigure()) {
    for (const profileId of profileIds) {
      const email = await emailParProfileId(admin, profileId);
      if (email) await envoyerEmail({ to: email, subject: sujet, text: message });
    }
  }

  await envoyerNotificationPush(profileIds, {
    title: sujet,
    body: [chantier.titre, chantier.adresse].filter(Boolean).join(" — "),
    url: "/dashboard/chantiers",
  });
}
