"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  CalendarDays,
  Calculator,
  Code2,
  FileSpreadsheet,
  FileText,
  Hammer,
  LayoutGrid,
  Landmark,
  ListChecks,
  Package,
  Settings,
  Smartphone,
  Sparkles,
  Star,
  Users,
  Wallet,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

type Lien = { href: string; label: string; icon: LucideIcon; exact?: boolean; premium?: boolean; aussi?: string };

/** Regroupement purement visuel (sidebar desktop) : ne change ni les routes ni la logique de surlignage ci-dessous. */
const GROUPES: { titre: string | null; liens: Lien[] }[] = [
  {
    titre: null,
    liens: [
      { href: "/dashboard", label: "Tableau de bord", icon: LayoutGrid, exact: true },
      { href: "/dashboard/ma-journee", label: "Ma journée", icon: Smartphone },
      { href: "/dashboard/rendez-vous", label: "Rendez-vous", icon: CalendarDays },
    ],
  },
  {
    titre: "Pilotage",
    liens: [
      { href: "/dashboard/statistiques", label: "Statistiques", icon: BarChart3 },
      { href: "/dashboard/bilan", label: "Bilan mensuel", icon: FileSpreadsheet },
      { href: "/dashboard/depenses", label: "Dépenses", icon: Wallet },
    ],
  },
  {
    titre: "Clients & chantiers",
    liens: [
      { href: "/dashboard/prestations", label: "Prestations", icon: Wrench },
      { href: "/dashboard/documents", label: "Devis & factures", icon: FileText },
      { href: "/dashboard/chantiers", label: "Chantiers", icon: Hammer },
      { href: "/dashboard/clients", label: "Clients", icon: ListChecks },
      { href: "/dashboard/avis", label: "Avis", icon: Star },
    ],
  },
  {
    titre: "Outils Premium",
    liens: [
      { href: "/dashboard/outils/materiel", label: "Matériel & stock", icon: Package, premium: true, aussi: "/dashboard/outils/mon-camion" },
      { href: "/dashboard/outils", label: "Études & calculs", icon: Calculator, premium: true },
      { href: "/dashboard/assistant", label: "Assistant IA", icon: Sparkles, premium: true },
    ],
  },
  {
    titre: "Compte",
    liens: [
      { href: "/dashboard/paiements", label: "Paiements", icon: Landmark },
      { href: "/dashboard/equipe", label: "Équipe", icon: Users },
      { href: "/dashboard/widget", label: "Widget & site web", icon: Code2 },
      { href: "/dashboard/reglages", label: "Réglages", icon: Settings },
    ],
  },
];

const LIENS = GROUPES.flatMap((g) => g.liens);

/** Vrai si `pathname` est `href` ou une sous-page de `href` (pas juste un préfixe de texte : /dashboard/outils ne doit pas correspondre à /dashboard/outils-premium). */
function correspondAuChemin(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** Longueur du chemin le plus précis de `lien` qui correspond à `pathname`, ou null si aucun ne correspond. */
function longueurCorrespondance(pathname: string, lien: (typeof LIENS)[number]): number | null {
  if (lien.exact) return pathname === lien.href ? lien.href.length : null;
  const chemins = "aussi" in lien && lien.aussi ? [lien.href, lien.aussi] : [lien.href];
  const longueurs = chemins.filter((chemin) => correspondAuChemin(pathname, chemin)).map((chemin) => chemin.length);
  return longueurs.length > 0 ? Math.max(...longueurs) : null;
}

export function DashboardNav({ afficherBadgePremium = false }: { afficherBadgePremium?: boolean }) {
  const pathname = usePathname();

  // Plusieurs liens peuvent correspondre au même chemin (ex. /dashboard/outils et
  // /dashboard/outils/materiel) : seul le plus précis doit être surligné.
  const lienActif = LIENS.reduce<(typeof LIENS)[number] | null>((meilleur, lien) => {
    const longueur = longueurCorrespondance(pathname, lien);
    if (longueur === null) return meilleur;
    const longueurMeilleur = meilleur ? longueurCorrespondance(pathname, meilleur) : null;
    if (longueurMeilleur === null || longueur > longueurMeilleur) return lien;
    return meilleur;
  }, null);

  return (
    <nav className="flex gap-1 overflow-x-auto px-2 py-2 lg:flex-col lg:gap-4 lg:overflow-visible lg:px-3 lg:py-4">
      {GROUPES.map((groupe, indexGroupe) => (
        <div key={indexGroupe} className="contents lg:block lg:space-y-1">
          {groupe.titre && (
            <p className="hidden px-3 text-xs font-semibold uppercase tracking-wide text-muted lg:block">{groupe.titre}</p>
          )}
          {groupe.liens.map((lien) => {
            const actif = lien === lienActif;
            return (
              <Link
                key={lien.href}
                href={lien.href}
                className={cn(
                  "flex shrink-0 items-center gap-2.5 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                  actif ? "bg-brand-light text-brand-dark" : "text-muted hover:bg-surface hover:text-foreground",
                )}
              >
                <lien.icon className="size-4" />
                {lien.label}
                {lien.premium && afficherBadgePremium && (
                  <Badge variant="info" className="ml-auto">
                    Premium
                  </Badge>
                )}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}
