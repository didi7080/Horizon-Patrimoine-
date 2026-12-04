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
import { calculerSeuilTva } from "@/lib/fiscalite/calculs";
import { SEUILS_TVA } from "@/lib/fiscalite/parametres";
import { formatPrix } from "@/lib/utils";

export function SimulateurTva() {
  const idCategorie = useId();
  const [categorie, setCategorie] = useState<"vente" | "service">("service");
  const [caCumule, setCaCumule] = useState("20000");
  const [rythme, setRythme] = useState("5000");

  const resultat = useMemo(
    () =>
      calculerSeuilTva({
        categorie,
        caCumuleDepuisJanvier: Number(caCumule) || 0,
        rythmeMensuelMoyen: Number(rythme) || 0,
      }),
    [categorie, caCumule, rythme],
  );
  const seuils = SEUILS_TVA[categorie];

  return (
    <div className="space-y-6">
      <Card className="space-y-4 p-5">
        <div className="space-y-1.5">
          <Label htmlFor={idCategorie}>Votre activité</Label>
          <Select value={categorie} onValueChange={(v) => setCategorie(v as "vente" | "service")}>
            <SelectTrigger id={idCategorie}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="vente">Vente de marchandises</SelectItem>
              <SelectItem value="service">Prestations de services</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="ca-cumule">Chiffre d&apos;affaires cumulé depuis janvier (€)</Label>
            <Input id="ca-cumule" type="number" min="0" value={caCumule} onChange={(e) => setCaCumule(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rythme">Rythme mensuel moyen (€)</Label>
            <Input id="rythme" type="number" min="0" value={rythme} onChange={(e) => setRythme(e.target.value)} />
          </div>
        </div>
      </Card>

      <Card className="space-y-4 bg-surface p-5">
        <p className="text-sm text-muted">
          Seuils en vigueur pour votre activité : <strong>{formatPrix(seuils.base * 100)}</strong> (seuil de base) et{" "}
          <strong>{formatPrix(seuils.majore * 100)}</strong> (seuil majoré).
        </p>

        {resultat.seuilMajoreDejaDepasse ? (
          <p className="font-medium text-warning">
            Seuil majoré déjà dépassé : vous êtes redevable de la TVA depuis le jour du dépassement.
          </p>
        ) : resultat.seuilBaseDejaDepasse ? (
          <p className="font-medium text-warning">
            Seuil de base déjà dépassé sur l&apos;année : vous perdrez la franchise en base au 1ᵉʳ janvier prochain,
            sauf dispositif de maintien applicable à votre situation. Si vous dépassez aussi le seuil majoré en cours
            d&apos;année, la TVA sera due immédiatement.
          </p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            <StatTuile
              label="Avant le seuil de base"
              valeur={resultat.moisRestantsSeuilBase !== null ? `${resultat.moisRestantsSeuilBase.toFixed(1)} mois` : "—"}
            />
            <StatTuile
              label="Avant le seuil majoré"
              valeur={resultat.moisRestantsSeuilMajore !== null ? `${resultat.moisRestantsSeuilMajore.toFixed(1)} mois` : "—"}
            />
          </div>
        )}
        <p className="text-xs text-muted">
          Si vous dépassez le seuil majoré en cours d&apos;année, la TVA est due dès ce dépassement. Si vous ne
          dépassez que le seuil de base sur l&apos;année, la franchise s&apos;arrête au 1ᵉʳ janvier suivant.
        </p>
      </Card>

      <AvertissementSimulateur />

      <Card className="flex flex-col items-center gap-3 p-5 text-center sm:flex-row sm:justify-between sm:text-left">
        <p className="text-sm text-foreground">
          Suivez votre chiffre d&apos;affaires au fil de l&apos;eau avec ArtisanRDV.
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
