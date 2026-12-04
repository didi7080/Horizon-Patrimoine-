"use client";

import { useId, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AvertissementSimulateur } from "./avertissement-simulateur";
import { calculerDepenses } from "@/lib/fiscalite/calculs";
import { COTISATIONS_MICRO, type CategorieMicro } from "@/lib/fiscalite/parametres";
import { formatPrix } from "@/lib/utils";

const OPTIONS_CATEGORIE = Object.entries(COTISATIONS_MICRO).map(([valeur, c]) => ({
  valeur: valeur as CategorieMicro,
  label: c.label,
}));

export function SimulateurDepenses() {
  const idCategorie = useId();
  const [categorie, setCategorie] = useState<CategorieMicro>("service_bic");
  const [caMensuel, setCaMensuel] = useState("3000");
  const [versementLiberatoire, setVersementLiberatoire] = useState(false);

  const resultat = useMemo(
    () => calculerDepenses({ categorie, caMensuel: Number(caMensuel) || 0, versementLiberatoire }),
    [categorie, caMensuel, versementLiberatoire],
  );

  return (
    <div className="space-y-6">
      <Card className="space-y-4 p-5">
        <div className="space-y-1.5">
          <Label htmlFor={idCategorie}>Votre activité (micro-entreprise)</Label>
          <Select value={categorie} onValueChange={(v) => setCategorie(v as CategorieMicro)}>
            <SelectTrigger id={idCategorie}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {OPTIONS_CATEGORIE.map((o) => (
                <SelectItem key={o.valeur} value={o.valeur}>
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="ca-mensuel">Chiffre d&apos;affaires mensuel (€)</Label>
          <Input id="ca-mensuel" type="number" min="0" value={caMensuel} onChange={(e) => setCaMensuel(e.target.value)} />
        </div>

        <label className="flex items-center gap-2 text-sm text-foreground">
          <input
            type="checkbox"
            checked={versementLiberatoire}
            onChange={(e) => setVersementLiberatoire(e.target.checked)}
            className="size-4 rounded border-border-strong"
          />
          Versement libératoire de l&apos;impôt sur le revenu
        </label>
      </Card>

      <Card className="space-y-4 bg-surface p-5">
        <div className="grid gap-4 sm:grid-cols-3">
          <StatTuile label="Cotisations sociales" valeur={`− ${formatPrix(resultat.cotisations * 100)}`} />
          <StatTuile
            label="Impôt (versement libératoire)"
            valeur={versementLiberatoire ? `− ${formatPrix(resultat.impotVersementLiberatoire * 100)}` : "non activé"}
          />
          <StatTuile label="Net disponible" valeur={formatPrix(resultat.netDisponible * 100)} accent />
        </div>
        <p className="text-xs text-muted">
          En micro-entreprise, vos dépenses professionnelles (matériel, véhicule, assurances...) ne sont jamais
          déductibles de ce calcul : un abattement forfaitaire est déjà intégré dans le taux de cotisations.
        </p>
      </Card>

      <AvertissementSimulateur />

      <Card className="flex flex-col items-center gap-3 p-5 text-center sm:flex-row sm:justify-between sm:text-left">
        <p className="text-sm text-foreground">
          Suivez vos devis, factures et paiements en un coup d&apos;œil avec ArtisanRDV.
        </p>
        <Button asChild>
          <Link href="/inscription">
            Créer mon compte gratuit <ArrowRight className="size-4" />
          </Link>
        </Button>
      </Card>
    </div>
  );
}

function StatTuile({ label, valeur, accent }: { label: string; valeur: string; accent?: boolean }) {
  return (
    <div className="rounded-lg border border-border bg-background p-3 text-center">
      <p className="text-xs text-muted">{label}</p>
      <p className={`mt-1 text-lg font-semibold ${accent ? "text-success" : "text-foreground"}`}>{valeur}</p>
    </div>
  );
}
