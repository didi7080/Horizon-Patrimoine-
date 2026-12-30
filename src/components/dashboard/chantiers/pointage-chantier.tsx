"use client";

import { useTransition } from "react";
import { Clock } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { BoutonHorsConnexion } from "@/components/dashboard/bouton-hors-connexion";
import { demarrerPointageChantier, arreterPointageChantier } from "@/app/dashboard/chantiers/actions";
import { formatHeure, formatDateCourte, formatDuree } from "@/lib/utils";

type Pointage = {
  id: string;
  debut: string;
  fin: string | null;
  salarie_id: string;
  salaries: { nom: string } | null;
};

function dureeMinutes(debut: string, fin: string | null): number {
  const finMs = fin ? new Date(fin).getTime() : Date.now();
  return Math.round((finMs - new Date(debut).getTime()) / 60_000);
}

export function PointageChantier({
  chantierId,
  pointages,
  monSalarieId,
}: {
  chantierId: string;
  pointages: Pointage[];
  monSalarieId: string | null;
}) {
  const [pending, startTransition] = useTransition();

  const monPointageEnCours = monSalarieId ? pointages.find((p) => p.salarie_id === monSalarieId && !p.fin) : undefined;
  const totalMinutes = pointages.reduce((somme, p) => somme + dureeMinutes(p.debut, p.fin), 0);
  const sessionsTerminees = pointages.filter((p) => p.fin).sort((a, b) => b.debut.localeCompare(a.debut));

  function demarrer() {
    startTransition(async () => {
      const resultat = await demarrerPointageChantier(chantierId);
      if (!resultat.ok) toast.error(resultat.erreur);
    });
  }

  function arreter(pointageId: string) {
    startTransition(async () => {
      const resultat = await arreterPointageChantier(pointageId, chantierId);
      if (!resultat.ok) toast.error(resultat.erreur);
    });
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-sm font-medium text-foreground">
          <Clock className="size-4" /> Temps passé sur ce chantier
        </p>
        {totalMinutes > 0 && <Badge variant="info">Total : {formatDuree(totalMinutes)}</Badge>}
      </div>

      {monSalarieId && (
        <div className="flex items-center gap-2">
          {monPointageEnCours ? (
            <>
              <Badge variant="success">En cours depuis {formatHeure(monPointageEnCours.debut)}</Badge>
              <BoutonHorsConnexion size="sm" disabled={pending} onClick={() => arreter(monPointageEnCours.id)}>
                Arrêter
              </BoutonHorsConnexion>
            </>
          ) : (
            <BoutonHorsConnexion size="sm" variant="outline" disabled={pending} onClick={demarrer}>
              <Clock className="size-3.5" /> Démarrer le chronomètre
            </BoutonHorsConnexion>
          )}
        </div>
      )}

      {sessionsTerminees.length > 0 && (
        <ul className="space-y-1 text-sm">
          {sessionsTerminees.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-2 text-muted">
              <span>
                {p.salaries?.nom ?? "Salarié"} · {formatDateCourte(p.debut)} de {formatHeure(p.debut)} à {formatHeure(p.fin!)}
              </span>
              <span className="text-foreground">{formatDuree(dureeMinutes(p.debut, p.fin))}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
