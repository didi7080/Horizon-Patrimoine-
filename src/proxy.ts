import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";
import { createAdminClient } from "@/lib/supabase/admin";

/** Sert la page de réservation d'une entreprise sous son propre domaine (voir Dashboard > Widget). */
async function reecrireDomainePersonnalise(request: NextRequest, requestHeaders: Headers): Promise<NextResponse | null> {
  const host = request.headers.get("host")?.toLowerCase();
  if (!host) return null;
  if (host === "artisanrdv.com" || host.endsWith(".vercel.app") || host.startsWith("localhost")) return null;
  if (request.nextUrl.pathname.startsWith("/api") || request.nextUrl.pathname.startsWith("/_next")) return null;

  const admin = createAdminClient();
  if (!admin) return null;

  const { data: entreprise } = await admin
    .from("entreprises")
    .select("slug")
    .eq("domaine_personnalise", host)
    .maybeSingle();
  if (!entreprise) return null;

  const url = request.nextUrl.clone();
  url.pathname = `/e/${entreprise.slug}${request.nextUrl.pathname === "/" ? "" : request.nextUrl.pathname}`;
  return NextResponse.rewrite(url, { request: { headers: requestHeaders } });
}

/**
 * CSP avec nonce par requête (script-src 'strict-dynamic') : les scripts du framework et les scripts
 * chargés dynamiquement par du JS déjà approuvé (ex. le widget Turnstile, injecté via
 * document.createElement("script")) héritent automatiquement de la confiance ; tout script injecté
 * par un attaquant (XSS) n'a pas le nonce et est bloqué. /embed garde une politique permissive
 * dédiée, car ces pages sont conçues pour être intégrées sur le site de n'importe quel client.
 */
function construireCsp(pathname: string, nonce: string): string {
  if (pathname.startsWith("/embed")) return "frame-ancestors *";
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' https://challenges.cloudflare.com`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: https://*.supabase.co",
    "font-src 'self' data:",
    // data: nécessaire pour convertir en Blob (fetch) la photo reçue de l'appli native via le pont caméra.
    "connect-src 'self' data: https://*.supabase.co https://*.sentry.io https://*.ingest.sentry.io https://challenges.cloudflare.com",
    "frame-src https://challenges.cloudflare.com",
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'self'",
  ].join("; ");
}

export async function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const csp = construireCsp(request.nextUrl.pathname, nonce);

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  const reecriture = await reecrireDomainePersonnalise(request, requestHeaders);
  const response = reecriture ?? (await updateSession(request, requestHeaders));
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
