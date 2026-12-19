"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  BarChart3,
  CalendarDays,
  Calculator,
  ChevronDown,
  Code2,
  FileSpreadsheet,
  FileText,
  Hammer,
  LayoutGrid,
  Landmark,
  ListChecks,
  Package,
  PieChart,
  Repeat,
  Settings,
  Smartphone,
  Sparkles,
  Star,
  Users,
  Wallet,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

type Lien = { href: string; label: string; icon: LucideIcon; exact?: boolean; aussi?: string };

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
      { href: "/dashboard/rapports", label: "Rapports", icon: PieChart },
      { href: "/dashboard/bilan", label: "Bilan mensuel", icon: FileSpreadsheet },
      { href: "/dashboard/depenses", label: "Dépenses", icon: Wallet },
    ],
  },
  {
    titre: "Clients & chantiers",
    liens: [
      { href: "/dashboard/prestations", label: "Prestations", icon: Wrench },
      { href: "/dashboard/documents", label: "Devis & factures", icon: FileText },
      { href: "/dashboard/factures-recurrentes", label: "Factures récurrentes", icon: Repeat },
      { href: "/dashboard/chantiers", label: "Chantiers", icon: Hammer },
      { href: "/dashboard/clients", label: "Clients", icon: ListChecks },
      { href: "/dashboard/avis", label: "Avis", icon: Star },
    ],
  },
  {
    titre: "Outils",
    liens: [
      { href: "/dashboard/outils/materiel", label: "Matériel & stock", icon: Package, aussi: "/dashboard/outils/mon-camion" },
      { href: "/dashboard/outils", label: "Études & calculs", icon: Calculator },
      { href: "/dashboard/assistant", label: "Assistant IA", icon: Sparkles },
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

/** Vrai si `pathname` est `href` ou une sous-page de `href` (pas juste un préfixe de texte : /dashboard/outils ne doit pas correspondre à /dashboard/outils-autre-chose). */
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

function LienNav({ lien, actif, onClick }: { lien: Lien; actif: boolean; onClick?: () => void }) {
  return (
    <Link
      href={lien.href}
      onClick={onClick}
      className={cn(
        "flex shrink-0 items-center gap-2.5 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition-colors",
        actif ? "bg-brand-light text-brand-dark" : "text-muted hover:bg-surface hover:text-foreground",
      )}
    >
      <lien.icon className="size-4" />
      {lien.label}
    </Link>
  );
}

export function DashboardNav() {
  const pathname = usePathname();
  const [groupeOuvert, setGroupeOuvert] = useState<number | null>(null);
  const conteneurRef = useRef<HTMLElement>(null);

  // Ferme le menu déroulant mobile au clic extérieur.
  useEffect(() => {
    function surClicExterieur(evenement: MouseEvent) {
      if (conteneurRef.current && !conteneurRef.current.contains(evenement.target as Node)) {
        setGroupeOuvert(null);
      }
    }
    document.addEventListener("mousedown", surClicExterieur);
    return () => document.removeEventListener("mousedown", surClicExterieur);
  }, []);

  // Plusieurs liens peuvent correspondre au même chemin (ex. /dashboard/outils et
  // /dashboard/outils/materiel) : seul le plus précis doit être surligné.
  const lienActif = LIENS.reduce<(typeof LIENS)[number] | null>((meilleur, lien) => {
    const longueur = longueurCorrespondance(pathname, lien);
    if (longueur === null) return meilleur;
    const longueurMeilleur = meilleur ? longueurCorrespondance(pathname, meilleur) : null;
    if (longueurMeilleur === null || longueur > longueurMeilleur) return lien;
    return meilleur;
  }, null);

  const groupeAffiche = groupeOuvert !== null ? GROUPES[groupeOuvert] : null;

  return (
    // Le défilement horizontal (overflow-x) vit sur la div interne, jamais sur <nav> : un élément avec
    // overflow-x défini se voit imposer overflow-y:auto par le navigateur, ce qui couperait le menu
    // déroulant mobile s'il était un descendant de cette div.
    <nav ref={conteneurRef} className="relative lg:flex lg:flex-col lg:gap-4 lg:px-3 lg:py-4">
      <div className="flex gap-1 overflow-x-auto px-2 py-2 lg:contents">
        {GROUPES.map((groupe, indexGroupe) => {
          if (groupe.titre === null) {
            // Pas de catégorie : liens "épinglés", toujours visibles sur mobile comme sur desktop.
            return (
              <div key={indexGroupe} className="contents lg:block lg:space-y-1">
                {groupe.liens.map((lien) => (
                  <LienNav key={lien.href} lien={lien} actif={lien === lienActif} />
                ))}
              </div>
            );
          }

          const actif = groupe.liens.some((lien) => lien === lienActif);
          const ouvert = groupeOuvert === indexGroupe;

          return (
            <div key={indexGroupe} className="contents lg:block lg:space-y-1">
              {/* Desktop : titre de section + liens, toujours visibles (inchangé) */}
              <p className="hidden px-3 text-xs font-semibold uppercase tracking-wide text-muted lg:block">{groupe.titre}</p>
              <div className="hidden lg:contents">
                {groupe.liens.map((lien) => (
                  <LienNav key={lien.href} lien={lien} actif={lien === lienActif} />
                ))}
              </div>

              {/* Mobile : la catégorie est un menu déroulant, pour ne pas tout faire défiler */}
              <button
                type="button"
                onClick={() => setGroupeOuvert(ouvert ? null : indexGroupe)}
                className={cn(
                  "flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition-colors lg:hidden",
                  actif ? "bg-brand-light text-brand-dark" : "text-muted hover:bg-surface hover:text-foreground",
                )}
              >
                {groupe.titre}
                <ChevronDown className={cn("size-3.5 transition-transform", ouvert && "rotate-180")} />
              </button>
            </div>
          );
        })}
      </div>

      {/* Panneau du menu déroulant mobile : en dehors de la div qui défile, pour ne pas être coupé. */}
      {groupeAffiche && (
        <div className="absolute inset-x-2 top-full z-20 mt-1 space-y-0.5 rounded-xl border border-border bg-background p-1.5 shadow-lg lg:hidden">
          {groupeAffiche.liens.map((lien) => (
            <LienNav key={lien.href} lien={lien} actif={lien === lienActif} onClick={() => setGroupeOuvert(null)} />
          ))}
        </div>
      )}
    </nav>
  );
}
