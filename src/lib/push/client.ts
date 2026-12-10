import * as webpush from "web-push";
import { createAdminClient } from "@/lib/supabase/admin";

let configure = false;

export function pushConfigure(): boolean {
  const clePublique = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const clePrivee = process.env.VAPID_PRIVATE_KEY;
  if (!clePublique || !clePrivee) return false;
  if (!configure) {
    webpush.setVapidDetails("mailto:contact@artisanrdv.com", clePublique, clePrivee);
    configure = true;
  }
  return true;
}

type PayloadPush = { title: string; body: string; url?: string };

function decouper<T>(tableau: T[], taille: number): T[][] {
  const groupes: T[][] = [];
  for (let i = 0; i < tableau.length; i += taille) groupes.push(tableau.slice(i, i + taille));
  return groupes;
}

/**
 * Envoie vers la coquille native (mobile/) via le service de push d'Expo (https://exp.host) : aucune clé à
 * configurer, ça fonctionne dès qu'un appareil s'est enregistré. Best-effort — en cas d'échec réseau ou
 * d'indisponibilité du service, on ne bloque jamais le push web en parallèle.
 */
async function envoyerVersAppliNative(
  admin: NonNullable<ReturnType<typeof createAdminClient>>,
  profileIds: string[],
  payload: PayloadPush,
): Promise<void> {
  const { data: tokens } = await admin.from("push_tokens_expo").select("token").in("profile_id", profileIds);
  if (!tokens || tokens.length === 0) return;

  for (const groupe of decouper(tokens, 100)) {
    try {
      await fetch("https://exp.host/--/api/v2/push/send", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(
          groupe.map((t) => ({
            to: t.token,
            title: payload.title,
            body: payload.body,
            data: payload.url ? { url: payload.url } : undefined,
          })),
        ),
      });
    } catch {
      // Best-effort, voir commentaire ci-dessus.
    }
  }
}

/** Envoie une notification push à un ensemble de membres (par profile_id), sur le web (VAPID) et dans la coquille native (service Expo). Échecs ignorés individuellement. */
export async function envoyerNotificationPush(profileIds: string[], payload: PayloadPush): Promise<void> {
  if (profileIds.length === 0) return;
  const admin = createAdminClient();
  if (!admin) return;

  await Promise.all([
    envoyerVersAppliNative(admin, profileIds, payload),
    (async () => {
      if (!pushConfigure()) return;
      const { data: abonnements } = await admin
        .from("push_subscriptions")
        .select("id, endpoint, p256dh, cle_auth")
        .in("profile_id", profileIds);
      if (!abonnements || abonnements.length === 0) return;

      const corps = JSON.stringify(payload);

      await Promise.all(
        abonnements.map(async (abonnement) => {
          try {
            await webpush.sendNotification(
              {
                endpoint: abonnement.endpoint,
                keys: { p256dh: abonnement.p256dh, auth: abonnement.cle_auth },
              },
              corps,
            );
          } catch (err: unknown) {
            const statusCode = (err as { statusCode?: number }).statusCode;
            if (statusCode === 404 || statusCode === 410) {
              await admin.from("push_subscriptions").delete().eq("id", abonnement.id);
            }
          }
        }),
      );
    })(),
  ]);
}
