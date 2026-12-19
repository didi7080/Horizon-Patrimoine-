"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogClose,
} from "@/components/ui/dialog";
import { LignesEditeurSimple } from "@/components/dashboard/factures-recurrentes/lignes-editeur-simple";
import { creerFactureRecurrente } from "@/app/dashboard/factures-recurrentes/actions";

const classeSelect =
  "flex h-10 w-full rounded-lg border border-border-strong bg-background px-3 py-2 text-sm text-foreground outline-none focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-brand/20";

type ClientExistant = { id: string; nom: string };

function demain(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return d.toISOString().slice(0, 10);
}

export function FactureRecurrenteFormDialog({ clients }: { clients: ClientExistant[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    startTransition(async () => {
      const resultat = await creerFactureRecurrente(formData);
      if (!resultat.ok) {
        setErreur(resultat.erreur);
        return;
      }
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button type="button" onClick={() => setOpen(true)}>
        <Plus className="size-4" /> Nouvelle facture récurrente
      </Button>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Nouvelle facture récurrente</DialogTitle>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="fr-titre">Titre</Label>
            <Input id="fr-titre" name="titre" placeholder="Ex. Contrat d'entretien" required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="fr-client">Client</Label>
            <select id="fr-client" name="clientId" className={classeSelect} required defaultValue="">
              <option value="" disabled>
                Choisir un client
              </option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nom}
                </option>
              ))}
            </select>
            {clients.length === 0 && (
              <p className="text-xs text-muted">Ajoutez d&apos;abord ce client depuis la page Clients.</p>
            )}
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="fr-intervalle">Fréquence</Label>
              <select id="fr-intervalle" name="intervalle" className={classeSelect} defaultValue="mensuel">
                <option value="mensuel">Tous les mois</option>
                <option value="trimestriel">Tous les trimestres</option>
                <option value="annuel">Tous les ans</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="fr-date">Première facture le</Label>
              <Input id="fr-date" name="prochaineGeneration" type="date" defaultValue={demain()} required />
            </div>
          </div>

          <LignesEditeurSimple />

          <div className="space-y-1.5">
            <Label htmlFor="fr-notes">Notes (optionnel)</Label>
            <Textarea id="fr-notes" name="notes" rows={2} />
          </div>

          {erreur && <p className="text-sm text-destructive">{erreur}</p>}
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="ghost">
                Annuler
              </Button>
            </DialogClose>
            <Button type="submit" disabled={pending || clients.length === 0}>
              {pending && <Loader2 className="size-4 animate-spin" />}
              Créer
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
