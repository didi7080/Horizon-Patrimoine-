import { AlertTriangle } from "lucide-react";
import { DATE_MISE_A_JOUR } from "@/lib/fiscalite/parametres";
import { formatDateCourte } from "@/lib/utils";

export function AvertissementSimulateur() {
  return (
    <div className="flex items-start gap-3 rounded-lg border border-warning/30 bg-warning-light p-4 text-sm text-warning">
      <AlertTriangle className="mt-0.5 size-4 shrink-0" />
      <p>
        Estimation indicative, basée sur les taux et seuils en vigueur au {formatDateCourte(DATE_MISE_A_JOUR)}. Ne
        remplace pas l&apos;avis d&apos;un expert-comptable, en particulier pour votre situation personnelle (impôt
        sur le revenu hors versement libératoire, autres revenus du foyer, etc.).
      </p>
    </div>
  );
}
