"use client";

import { useId, useState } from "react";
import type { PointMensuel } from "@/lib/rapports/calculs";

const HAUTEUR = 160;
const LARGEUR_BARRE = 22;
const ESPACE = 10;

/** Barres empilées (encaissé en bas, en attente au-dessus) par mois, sur le modèle de ReservationsChart. */
export function BarresEmpilees({ points, formatValeur }: { points: PointMensuel[]; formatValeur: (v: number) => string }) {
  const [survole, setSurvole] = useState<number | null>(null);
  const idTitre = useId();

  const max = Math.max(1, ...points.map((p) => p.factureTTC));
  const largeur = points.length * (LARGEUR_BARRE + ESPACE);

  return (
    <div className="relative">
      <svg
        role="img"
        aria-labelledby={idTitre}
        viewBox={`0 0 ${largeur} ${HAUTEUR + 24}`}
        className="h-48 w-full"
        preserveAspectRatio="none"
      >
        <title id={idTitre}>Facturé (encaissé et en attente) par mois sur les 12 derniers mois</title>
        <line x1={0} y1={HAUTEUR} x2={largeur} y2={HAUTEUR} stroke="var(--border)" strokeWidth={1} />
        {points.map((p, i) => {
          const enAttente = p.factureTTC - p.encaisseTTC;
          const hEncaisse = p.encaisseTTC === 0 ? 0 : Math.max(2, (p.encaisseTTC / max) * (HAUTEUR - 8));
          const hAttente = enAttente === 0 ? 0 : Math.max(2, (enAttente / max) * (HAUTEUR - 8));
          const x = i * (LARGEUR_BARRE + ESPACE);
          const actif = survole === i;
          return (
            <g key={p.mois}>
              {hAttente > 0 && (
                <rect
                  x={x}
                  y={HAUTEUR - hEncaisse - hAttente}
                  width={LARGEUR_BARRE}
                  height={hAttente}
                  rx={2}
                  className={actif ? "fill-warning" : "fill-warning/60"}
                />
              )}
              {hEncaisse > 0 && (
                <rect
                  x={x}
                  y={HAUTEUR - hEncaisse}
                  width={LARGEUR_BARRE}
                  height={hEncaisse}
                  rx={2}
                  className={actif ? "fill-success" : "fill-success/70"}
                />
              )}
              <rect
                x={x}
                y={0}
                width={LARGEUR_BARRE}
                height={HAUTEUR}
                fill="transparent"
                onMouseEnter={() => setSurvole(i)}
                onMouseLeave={() => setSurvole(null)}
              />
              <text x={x + LARGEUR_BARRE / 2} y={HAUTEUR + 14} textAnchor="middle" className="fill-muted-foreground text-[8px]">
                {p.label}
              </text>
            </g>
          );
        })}
      </svg>
      {survole !== null && (
        <div className="pointer-events-none absolute left-2 top-0 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs shadow-sm">
          <p className="font-medium text-foreground">{points[survole].label}</p>
          <p className="text-success">Encaissé : {formatValeur(points[survole].encaisseTTC)}</p>
          <p className="text-warning">En attente : {formatValeur(points[survole].factureTTC - points[survole].encaisseTTC)}</p>
        </div>
      )}
    </div>
  );
}
