import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        // Le reste du site ne doit pas pouvoir être intégré dans un iframe tiers
        // (protection contre le clickjacking). Le Content-Security-Policy (avec nonce)
        // est défini dynamiquement par requête dans proxy.ts, pas ici.
        source: "/((?!embed).*)",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=(self), interest-cohort=()" },
        ],
      },
      {
        // Les pages /embed sont conçues pour être intégrées sur le site de
        // n'importe quel client ArtisanRDV : l'exception est volontaire.
        // (Son Content-Security-Policy frame-ancestors *, propre à /embed, est aussi posé dans proxy.ts.)
        source: "/embed/:path*",
        headers: [{ key: "X-Content-Type-Options", value: "nosniff" }],
      },
      {
        // Le navigateur doit revérifier le service worker à chaque chargement
        // pour que les mises à jour (nouvelles versions de cache) soient prises
        // en compte rapidement.
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
        ],
      },
    ];
  },
};

export default nextConfig;
