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
import { calculerFacturation, type StatutSimulation } from "@/lib/fiscalite/calculs";
import { COTISATIONS_MICRO } from "@/lib/fiscalite/parametres";
import { formatPrix } from "@/lib/utils";

const OPTIONS_STATUT: { valeur: StatutSimulation; label: string }[] = [
  ...Object.entries(COTISATIONS_MICRO).map(([valeur, c]) => ({ valeur: valeur as StatutSimulation, label: c.label })),
  { valeur: "ei_reel", label: "Entreprise individuelle au réel / société (gérant TNS)" },
];

export function SimulateurFacturation() {
  const idStatut = useId();
  const [statut, setStatut] = useState<StatutSimulation>("service_bic");
  const [revenuNetVise, setRevenuNetVise] = useState("2000");
  const [fraisFixes, setFraisFixes] = useState("0");
  const [jours, setJours] = useState("20");
  const [heures, setHeures] = useState("7");
  const [versementLiberatoire, setVersementLiberatoire] = useState(false);

  const resultat = useMemo(
    () =>
      calculerFacturation({
        statut,
        revenuNetViseMensuel: Number(revenuNetVise) || 0,
        fraisFixesMensuels: Number(fraisFixes) || 0,
        joursTravaillesParMois: Number(jours) || 1,
        heuresParJour: Number(heures) || 1,
        versementLiberatoire,
      }),
    [statut, revenuNetVise, fraisFixes, jours, heures, versementLiberatoire],
  );

  const estFourchette = statut === "ei_reel";

  return (
    <div className="space-y-6">
      <Card className="space-y-4 p-5">
        <div className="space-y-1.5">
          <Label htmlFor={idStatut}>Votre statut</Label>
          <Select value={statut} onValueChange={(v) => setStatut(v as StatutSimulation)}>
            <SelectTrigger id={idStatut}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {OPTIONS_STATUT.map((o) => (
                <SelectItem key={o.valeur} value={o.valeur}>
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="revenu-net">Revenu net mensuel visé (€)</Label>
            <Input id="revenu-net" type="number" min="0" value={revenuNetVise} onChange={(e) => setRevenuNetVise(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="frais-fixes">Frais fixes mensuels (€)</Label>
            <Input id="frais-fixes" type="number" min="0" value={fraisFixes} onChange={(e) => setFraisFixes(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="jours">Jours travaillés par mois</Label>
            <Input id="jours" type="number" min="1" max="31" value={jours} onChange={(e) => setJours(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="heures">Heures travaillées par jour</Label>
            <Input id="heures" type="number" min="1" max="24" value={heures} onChange={(e) => setHeures(e.target.value)} />
          </div>
        </div>

        {!estFourchette && (
          <label className="flex items-center gap-2 text-sm text-foreground">
            <input
              type="checkbox"
              checked={versementLiberatoire}
              onChange={(e) => setVersementLiberatoire(e.target.checked)}
              className="size-4 rounded border-border-strong"
            />
            Versement libératoire de l&apos;impôt sur le revenu (soumis à condition de revenu fiscal de référence)
          </label>
        )}
      </Card>

      <Card className="space-y-4 bg-surface p-5">
        <p className="text-sm font-medium text-foreground">Pour atteindre ce revenu, vous devez facturer :</p>
        <div className="grid gap-4 sm:grid-cols-3">
          <StatTuile
            label="Chiffre d'affaires / mois"
            valeur={estFourchette ? `${formatPrix(resultat.caMensuelMin * 100)} à ${formatPrix(resultat.caMensuelMax * 100)}` : formatPrix(resultat.caMensuelMin * 100)}
          />
          <StatTuile
            label="Taux journalier"
            valeur={estFourchette ? `${formatPrix(resultat.tauxJournalierMin * 100)} à ${formatPrix(resultat.tauxJournalierMax * 100)}` : formatPrix(resultat.tauxJournalierMin * 100)}
          />
          <StatTuile
            label="Taux horaire"
            valeur={estFourchette ? `${formatPrix(resultat.tauxHoraireMin * 100)} à ${formatPrix(resultat.tauxHoraireMax * 100)}` : formatPrix(resultat.tauxHoraireMin * 100)}
          />
        </div>
        {estFourchette && (
          <p className="text-xs text-muted">
            Fourchette large car le régime réel (TNS) applique un barème de cotisations dégressif, sans taux unique.
          </p>
        )}
        {resultat.plafondDepasse && (
          <p className="text-sm font-medium text-warning">
            À ce rythme, votre chiffre d&apos;affaires annuel dépasserait le plafond du régime micro-entreprise.
          </p>
        )}
      </Card>

      <AvertissementSimulateur />

      <Card className="flex flex-col items-center gap-3 p-5 text-center sm:flex-row sm:justify-between sm:text-left">
        <p className="text-sm text-foreground">
          Pilotez vos tarifs, devis et rendez-vous au même endroit avec ArtisanRDV.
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

function StatTuile({ label, valeur }: { label: string; valeur: string }) {
  return (
    <div className="rounded-lg border border-border bg-background p-3 text-center">
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-1 text-lg font-semibold text-foreground">{valeur}</p>
    </div>
  );
}
