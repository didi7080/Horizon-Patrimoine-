export function googleCalendarConfigure(): boolean {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

export function urlAutorisationGoogle(redirectUri: string, state: string): string {
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", process.env.GOOGLE_CLIENT_ID!);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set(
    "scope",
    "https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.freebusy",
  );
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent");
  url.searchParams.set("state", state);
  return url.toString();
}

export async function echangerCodeContreJetons(
  code: string,
  redirectUri: string,
): Promise<{ refreshToken: string; accessToken: string } | null> {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID!,
      client_secret: process.env.GOOGLE_CLIENT_SECRET!,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
  });
  if (!res.ok) return null;
  const data = await res.json();
  if (!data.refresh_token || !data.access_token) return null;
  return { refreshToken: data.refresh_token, accessToken: data.access_token };
}

export async function emailDuCompteGoogle(accessToken: string): Promise<string | null> {
  try {
    const res = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data.email ?? null;
  } catch {
    return null;
  }
}

export async function rafraichirJetonAcces(refreshToken: string): Promise<string | null> {
  if (!googleCalendarConfigure()) return null;
  try {
    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: process.env.GOOGLE_CLIENT_ID!,
        client_secret: process.env.GOOGLE_CLIENT_SECRET!,
        refresh_token: refreshToken,
        grant_type: "refresh_token",
      }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data.access_token ?? null;
  } catch {
    return null;
  }
}

export type PeriodeOccupee = { start: string; end: string };

/**
 * Créneaux occupés sur l'agenda Google principal du salarié, entre timeMin et
 * timeMax (API freebusy, dédiée à ce calcul — gère les événements récurrents
 * sans avoir à les lister un par un). Renvoie null en cas d'échec (jeton
 * expiré, scope insuffisant pour une connexion antérieure à cette
 * fonctionnalité, Google indisponible...) : à l'appelant de ne jamais bloquer
 * une réservation à cause de ça, seulement de renoncer au filtrage.
 */
export async function creneauxOccupesGoogle(
  refreshToken: string,
  timeMin: string,
  timeMax: string,
): Promise<PeriodeOccupee[] | null> {
  const accessToken = await rafraichirJetonAcces(refreshToken);
  if (!accessToken) return null;
  try {
    const res = await fetch("https://www.googleapis.com/calendar/v3/freeBusy", {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ timeMin, timeMax, items: [{ id: "primary" }] }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data.calendars?.primary?.busy ?? null;
  } catch {
    return null;
  }
}
