"use client";

import { useState } from "react";
import { AbonnementBouton } from "@/components/dashboard/abonnement-bouton";
import { formatPrix } from "@/lib/utils";
import { REDUCTION_ANNUELLE_POURCENT, nomPlan, type Intervalle, type Plan } from "@/lib/stripe";

export function ChoixAbonnement({
  planSuggere,
  prixSoloMensuelCents,
  prixSoloAnnuelCents,
  prixEquipeMensuelCents,
  prixEquipeAnnuelCents,
}: {
  planSuggere: Plan;
  prixSoloMensuelCents: number | null;
  prixSoloAnnuelCents: number | null;
  prixEquipeMensuelCents: number | null;
  prixEquipeAnnuelCents: number | null;
}) {
  const [plan, setPlan] = useState<Plan>(planSuggere);
  const [intervalle, setIntervalle] = useState<Intervalle>("mois");

  const prixMensuelCents = plan === "equipe" ? prixEquipeMensuelCents : prixSoloMensuelCents;
  const prixAnnuelCents = plan === "equipe" ? prixEquipeAnnuelCents : prixSoloAnnuelCents;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="inline-flex rounded-lg border border-border-strong p-0.5 text-xs">
        {(["solo", "equipe"] as const).map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => setPlan(p)}
            className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
              plan === p ? "bg-brand text-brand-foreground" : "text-muted hover:text-foreground"
            }`}
          >
            {nomPlan(p)}
          </button>
        ))}
      </div>
      {prixAnnuelCents ? (
        <div className="inline-flex rounded-lg border border-border-strong p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setIntervalle("mois")}
            className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
              intervalle === "mois" ? "bg-brand text-brand-foreground" : "text-muted hover:text-foreground"
            }`}
          >
            Mensuel
          </button>
          <button
            type="button"
            onClick={() => setIntervalle("annee")}
            className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
              intervalle === "annee" ? "bg-brand text-brand-foreground" : "text-muted hover:text-foreground"
            }`}
          >
            Annuel (-{REDUCTION_ANNUELLE_POURCENT}%)
          </button>
        </div>
      ) : null}
      <AbonnementBouton action="demarrer" plan={plan} intervalle={intervalle} size="sm">
        Passer à la formule {nomPlan(plan)}
        {intervalle === "annee" && prixAnnuelCents ? ` — ${formatPrix(prixAnnuelCents)}/an` : ""}
        {intervalle === "mois" && prixMensuelCents ? ` — ${formatPrix(prixMensuelCents)}/mois` : ""}
      </AbonnementBouton>
    </div>
  );
}
