import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { getEntrepriseContext } from "@/lib/dashboard/context";
import { superPdpConfigure, urlAutorisationSuperPdp } from "@/lib/superpdp/client";

export const runtime = "nodejs";

async function origine(): Promise<string> {
  const site = process.env.NEXT_PUBLIC_SITE_URL;
  if (site) return site;
  const h = await headers();
  return `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
}

export async function GET() {
  if (!superPdpConfigure()) {
    return NextResponse.json(
      { error: "La facturation électronique n'est pas configurée sur cette instance ArtisanRDV." },
      { status: 501 },
    );
  }

  await getEntrepriseContext();

  const base = await origine();
  const etat = crypto.randomUUID();
  const url = urlAutorisationSuperPdp(`${base}/api/superpdp/callback`, etat);

  const response = NextResponse.redirect(url);
  response.cookies.set("superpdp_oauth_state", etat, { httpOnly: true, secure: true, sameSite: "lax", maxAge: 600, path: "/" });
  return response;
}
