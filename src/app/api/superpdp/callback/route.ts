import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { getEntrepriseContext } from "@/lib/dashboard/context";
import { createAdminClient } from "@/lib/supabase/admin";
import { echangerCodeContreJetons } from "@/lib/superpdp/client";

export const runtime = "nodejs";

async function origine(): Promise<string> {
  const site = process.env.NEXT_PUBLIC_SITE_URL;
  if (site) return site;
  const h = await headers();
  return `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
}

export async function GET(request: Request) {
  const base = await origine();
  const redirection = (statut: string) => {
    const response = NextResponse.redirect(`${base}/dashboard/reglages?superpdp=${statut}`);
    response.cookies.delete("superpdp_oauth_state");
    return response;
  };

  const { entreprise } = await getEntrepriseContext();
  const { searchParams } = new URL(request.url);
  if (searchParams.get("error")) return redirection("refuse");

  const code = searchParams.get("code");
  const etat = searchParams.get("state");
  const etatAttendu = request.headers
    .get("cookie")
    ?.split("; ")
    .find((c) => c.startsWith("superpdp_oauth_state="))
    ?.split("=")[1];

  if (!code || !etat || etat !== etatAttendu) return redirection("erreur");

  const jetons = await echangerCodeContreJetons(code, `${base}/api/superpdp/callback`);
  if (!jetons) return redirection("erreur");

  const admin = createAdminClient();
  if (!admin) return redirection("erreur");
  const { error } = await admin
    .from("entreprises")
    .update({ superpdp_refresh_token: jetons.refreshToken, superpdp_connecte_le: new Date().toISOString() })
    .eq("id", entreprise.id);
  if (error) return redirection("erreur");

  return redirection("connecte");
}
