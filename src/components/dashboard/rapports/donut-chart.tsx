"use client";

import { useId } from "react";

const COULEURS = ["#2563eb", "#f97316", "#eab308", "#16a34a", "#8b5cf6", "#64748b"];

export type PartDonut = { label: string; valeur: number };

/** Donut chart maison (cercle + stroke-dasharray) : pas de dépendance externe, cohérent avec ReservationsChart. */
export function DonutChart({ parts, formatValeur }: { parts: PartDonut[]; formatValeur: (v: number) => string }) {
  const idTitre = useId();
  const total = parts.reduce((s, p) => s + p.valeur, 0);
  const rayon = 70;
  const epaisseur = 24;
  const circonference = 2 * Math.PI * rayon;
  const taille = (rayon + epaisseur) * 2;
  const centre = taille / 2;

  if (total <= 0) {
    return <p className="py-10 text-center text-sm text-muted">Pas encore de données pour cette vue.</p>;
  }

  const cumuls: number[] = [];
  parts.reduce((acc, p) => {
    cumuls.push(acc);
    return acc + p.valeur / total;
  }, 0);

  return (
    <div className="flex flex-wrap items-center gap-6">
      <svg role="img" aria-labelledby={idTitre} width={taille} height={taille} viewBox={`0 0 ${taille} ${taille}`}>
        <title id={idTitre}>Répartition : {parts.map((p) => `${p.label} ${formatValeur(p.valeur)}`).join(", ")}</title>
        <g transform={`rotate(-90 ${centre} ${centre})`}>
          {parts.map((p, i) => {
            const fraction = p.valeur / total;
            const longueur = fraction * circonference;
            const decalage = -cumuls[i] * circonference;
            return (
              <circle
                key={p.label}
                cx={centre}
                cy={centre}
                r={rayon}
                fill="none"
                stroke={COULEURS[i % COULEURS.length]}
                strokeWidth={epaisseur}
                strokeDasharray={`${longueur} ${circonference - longueur}`}
                strokeDashoffset={decalage}
              />
            );
          })}
        </g>
        <text x={centre} y={centre} textAnchor="middle" dominantBaseline="middle" className="fill-foreground text-sm font-semibold">
          {formatValeur(total)}
        </text>
      </svg>
      <ul className="space-y-1.5 text-sm">
        {parts.map((p, i) => (
          <li key={p.label} className="flex items-center gap-2">
            <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: COULEURS[i % COULEURS.length] }} />
            <span className="text-foreground">{p.label}</span>
            <span className="text-muted">{formatValeur(p.valeur)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
