"use client";

import { useState, useTransition } from "react";
import { Mic, Sparkles, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  structurerCompteRendu,
  ajouterCompteRendu,
  supprimerCompteRendu,
} from "@/app/dashboard/chantiers/actions";
import { formatDateCourte, formatHeure } from "@/lib/utils";
import type { Tables } from "@/lib/types/database";

export function ComptesRendusChantier({
  chantierId,
  comptesRendus,
}: {
  chantierId: string;
  comptesRendus: Tables<"comptes_rendus_chantier">[];
}) {
  const [brouillon, setBrouillon] = useState("");
  const [structure, setStructure] = useState<string | null>(null);
  const [structuration, startStructuration] = useTransition();
  const [enregistrement, startEnregistrement] = useTransition();
  const [suppression, startSuppression] = useTransition();

  function structurer() {
    startStructuration(async () => {
      const resultat = await structurerCompteRendu(brouillon);
      if (!resultat.ok) {
        toast.error(resultat.erreur);
        return;
      }
      setStructure(resultat.texte);
    });
  }

  function enregistrer() {
    const texteFinal = structure ?? brouillon;
    startEnregistrement(async () => {
      const resultat = await ajouterCompteRendu(chantierId, texteFinal);
      if (!resultat.ok) {
        toast.error(resultat.erreur);
        return;
      }
      setBrouillon("");
      setStructure(null);
      toast.success("Compte-rendu enregistré");
    });
  }

  function supprimer(id: string) {
    startSuppression(async () => {
      const resultat = await supprimerCompteRendu(id, chantierId);
      if (!resultat.ok) toast.error(resultat.erreur);
    });
  }

  const enCours = structuration || enregistrement;

  return (
    <div className="space-y-4">
      <p className="flex items-center gap-1.5 text-sm font-medium text-foreground">
        <Mic className="size-4" /> Comptes-rendus
      </p>

      <div className="space-y-2">
        {structure === null ? (
          <>
            <Textarea
              value={brouillon}
              onChange={(e) => setBrouillon(e.target.value)}
              placeholder="Dictez (bouton micro du clavier) ou tapez ce qui s'est passé aujourd'hui sur le chantier..."
              rows={3}
              disabled={enCours}
            />
            <div className="flex justify-end gap-2">
              <Button type="button" size="sm" variant="outline" onClick={structurer} disabled={!brouillon.trim() || enCours}>
                {structuration ? <Loader2 className="size-3.5 animate-spin" /> : <Sparkles className="size-3.5" />}
                Structurer avec l&apos;IA
              </Button>
              <Button type="button" size="sm" onClick={enregistrer} disabled={!brouillon.trim() || enCours}>
                {enregistrement && <Loader2 className="size-3.5 animate-spin" />}
                Enregistrer tel quel
              </Button>
            </div>
          </>
        ) : (
          <>
            <p className="flex items-center gap-1.5 text-xs text-brand">
              <Sparkles className="size-3.5" /> Relisez et corrigez si besoin avant d&apos;enregistrer.
            </p>
            <Textarea value={structure} onChange={(e) => setStructure(e.target.value)} rows={6} disabled={enCours} />
            <div className="flex justify-end gap-2">
              <Button type="button" size="sm" variant="ghost" onClick={() => setStructure(null)} disabled={enCours}>
                Revenir au brouillon
              </Button>
              <Button type="button" size="sm" onClick={enregistrer} disabled={enCours}>
                {enregistrement && <Loader2 className="size-3.5 animate-spin" />}
                Enregistrer le compte-rendu
              </Button>
            </div>
          </>
        )}
      </div>

      {comptesRendus.length > 0 && (
        <ul className="space-y-2 border-t border-border pt-3">
          {comptesRendus.map((c) => (
            <li key={c.id} className="rounded-md bg-surface p-3 text-sm">
              <div className="mb-1 flex items-center justify-between gap-2">
                <span className="text-xs text-muted-foreground">
                  {formatDateCourte(c.created_at)} à {formatHeure(c.created_at)}
                </span>
                <button
                  type="button"
                  onClick={() => supprimer(c.id)}
                  disabled={suppression}
                  aria-label="Supprimer ce compte-rendu"
                  className="text-muted-foreground hover:text-danger disabled:opacity-50"
                >
                  <Trash2 className="size-3.5" />
                </button>
              </div>
              <p className="whitespace-pre-wrap text-foreground">{c.texte}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
