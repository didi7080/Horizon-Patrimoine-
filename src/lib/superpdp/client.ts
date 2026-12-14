const BASE_URL = "https://api.superpdp.tech";

export function superPdpConfigure(): boolean {
  return Boolean(process.env.SUPERPDP_CLIENT_ID && process.env.SUPERPDP_CLIENT_SECRET);
}

export function urlAutorisationSuperPdp(redirectUri: string, state: string): string {
  const url = new URL(`${BASE_URL}/oauth2/authorize`);
  url.searchParams.set("client_id", process.env.SUPERPDP_CLIENT_ID!);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("state", state);
  return url.toString();
}

type Jetons = { accessToken: string; refreshToken: string };

export async function echangerCodeContreJetons(code: string, redirectUri: string): Promise<Jetons | null> {
  try {
    const res = await fetch(`${BASE_URL}/oauth2/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        redirect_uri: redirectUri,
        client_id: process.env.SUPERPDP_CLIENT_ID!,
        client_secret: process.env.SUPERPDP_CLIENT_SECRET!,
      }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data.access_token || !data.refresh_token) return null;
    return { accessToken: data.access_token, refreshToken: data.refresh_token };
  } catch {
    return null;
  }
}

/** SUPER PDP fait tourner les refresh tokens (OAuth 2.1) : chaque rafraîchissement en renvoie un nouveau, à ré-enregistrer à la place de l'ancien. */
export async function rafraichirJetonSuperPdp(refreshToken: string): Promise<Jetons | null> {
  if (!superPdpConfigure()) return null;
  try {
    const res = await fetch(`${BASE_URL}/oauth2/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: refreshToken,
        client_id: process.env.SUPERPDP_CLIENT_ID!,
        client_secret: process.env.SUPERPDP_CLIENT_SECRET!,
      }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data.access_token || !data.refresh_token) return null;
    return { accessToken: data.access_token, refreshToken: data.refresh_token };
  } catch {
    return null;
  }
}
