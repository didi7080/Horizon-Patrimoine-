"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Pause, Play, Repeat, Trash2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { calculerTotaux, type LigneDocument } from "@/lib/documents/types";
import { formatPrix, formatDateCourte } from "@/lib/utils";
import { basculerFactureRecurrente, supprimerFactureRecurrente } from "@/app/dashboard/factures-recurrentes/actions";

const LABELS_INTERVALLE: Record<string, string> = {
  mensuel: "Tous les mois",
  trimestriel: "Tous les trimestres",
  annuel: "Tous les ans",
};

export function FactureRecurrenteCarte({
  facture,
}: {
  facture: {
    id: string;
    titre: string;
    client_nom: string;
    intervalle: string;
    prochaine_generation: string;
    active: boolean;
    derniere_generation_le: string | null;
    lignes: unknown;
  };
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const totaux = calculerTotaux((facture.lignes as LigneDocument[] | null) ?? []);

  function basculer() {
    startTransition(async () => {
      const resultat = await basculerFactureRecurrente(facture.id, !facture.active);
      if (!resultat.ok) toast.error(resultat.erreur);
      else router.refresh();
    });
  }

  function supprimer() {
    if (!confirm(`Supprimer « ${facture.titre} » ? Les factures déjà générées restent dans Devis & factures.`)) return;
    startTransition(async () => {
      const resultat = await supprimerFactureRecurrente(facture.id);
      if (!resultat.ok) toast.error(resultat.erreur);
      else router.refresh();
    });
  }

  return (
    <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
      <div className="flex items-center gap-3">
        <Repeat className="size-5 text-brand" />
        <div>
          <p className="font-medium text-foreground">
            {facture.titre} · {facture.client_nom}
          </p>
          <p className="text-sm text-muted">
            {formatPrix(totaux.totalTTC)} TTC · {LABELS_INTERVALLE[facture.intervalle] ?? facture.intervalle} · Prochaine le{" "}
            {formatDateCourte(facture.prochaine_generation)}
          </p>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <Badge variant={facture.active ? "success" : "neutral"}>{facture.active ? "Active" : "En pause"}</Badge>
        <Button type="button" variant="outline" size="sm" disabled={pending} onClick={basculer}>
          {pending ? <Loader2 className="size-3.5 animate-spin" /> : facture.active ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
          {facture.active ? "Mettre en pause" : "Reprendre"}
        </Button>
        <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={supprimer}>
          <Trash2 className="size-3.5" />
        </Button>
      </div>
    </Card>
  );
}
