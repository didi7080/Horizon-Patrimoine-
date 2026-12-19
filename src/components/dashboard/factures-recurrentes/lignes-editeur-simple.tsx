"use client";

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { calculerTotaux, TAUX_TVA, type LigneDocument } from "@/lib/documents/types";
import { formatPrix } from "@/lib/utils";

const classeSelect =
  "flex h-10 w-full rounded-lg border border-border-strong bg-background px-2 text-sm text-foreground outline-none focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-brand/20";

function ligneVide(): LigneDocument {
  return { id: `ligne_${Math.random().toString(36).slice(2, 8)}`, designation: "", unite: "unité", quantite: 1, prixUnitaireCents: 0, tauxTva: 20 };
}

/** Éditeur de lignes volontairement simple (pas de dictée, pas de bibliothèque) : une facture récurrente a
 * presque toujours 1 à 3 lignes fixes (ex. « Entretien mensuel »), définies une fois pour toutes. */
export function LignesEditeurSimple({ nomChamp = "lignesJson" }: { nomChamp?: string }) {
  const [lignes, setLignes] = useState<LigneDocument[]>([ligneVide()]);

  function modifierLigne(index: number, patch: Partial<LigneDocument>) {
    setLignes((l) => l.map((ligne, i) => (i === index ? { ...ligne, ...patch } : ligne)));
  }

  function supprimerLigne(index: number) {
    setLignes((l) => (l.length > 1 ? l.filter((_, i) => i !== index) : l));
  }

  const totaux = calculerTotaux(lignes);

  return (
    <div className="space-y-3">
      <Label>Lignes à facturer</Label>
      <div className="space-y-2">
        {lignes.map((ligne, index) => (
          <div key={ligne.id} className="grid grid-cols-12 items-center gap-1.5">
            <Input
              className="col-span-5"
              placeholder="Désignation"
              value={ligne.designation}
              onChange={(e) => modifierLigne(index, { designation: e.target.value })}
            />
            <Input
              className="col-span-2"
              type="number"
              min={0}
              step="0.5"
              value={ligne.quantite}
              onChange={(e) => modifierLigne(index, { quantite: Number(e.target.value) })}
            />
            <Input
              className="col-span-2"
              type="number"
              min={0}
              step="0.01"
              value={(ligne.prixUnitaireCents / 100).toFixed(2)}
              onChange={(e) => modifierLigne(index, { prixUnitaireCents: Math.round(Number(e.target.value) * 100) })}
            />
            <select
              className={`${classeSelect} col-span-2`}
              value={ligne.tauxTva}
              onChange={(e) => modifierLigne(index, { tauxTva: Number(e.target.value) })}
            >
              {TAUX_TVA.map((t) => (
                <option key={t} value={t}>
                  {t} %
                </option>
              ))}
            </select>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="col-span-1"
              onClick={() => supprimerLigne(index)}
              disabled={lignes.length === 1}
            >
              <Trash2 className="size-3.5" />
            </Button>
          </div>
        ))}
      </div>
      <Button type="button" variant="outline" size="sm" onClick={() => setLignes((l) => [...l, ligneVide()])}>
        <Plus className="size-3.5" /> Ajouter une ligne
      </Button>
      <p className="text-right text-sm text-muted">Total TTC : {formatPrix(totaux.totalTTC)}</p>
      <input type="hidden" name={nomChamp} value={JSON.stringify(lignes)} readOnly />
    </div>
  );
}
