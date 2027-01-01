"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Camera, Loader2, Plus, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogClose,
} from "@/components/ui/dialog";
import { creerDepense, lireJustificatifDepense } from "@/app/dashboard/depenses/actions";
import { CATEGORIES_DEPENSE } from "@/lib/depenses/types";
import { useCapturePhoto } from "@/lib/hooks/capture-photo";

export function DepenseFormDialog({ estSalarie = false }: { estSalarie?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [lecture, startLecture] = useTransition();
  const [preRempli, setPreRempli] = useState(false);
  const aujourdHui = new Date().toISOString().slice(0, 10);

  const [date, setDate] = useState(aujourdHui);
  const [montant, setMontant] = useState("");
  const [categorie, setCategorie] = useState("");
  const [description, setDescription] = useState("");
  const [justificatifNatif, setJustificatifNatif] = useState<File | null>(null);

  function traiterJustificatif(fichier: File) {
    if (!fichier.type.startsWith("image/") || fichier.type === "image/heic") return;
    setJustificatifNatif(fichier);

    const donnees = new FormData();
    donnees.set("justificatif", fichier);
    setErreur(null);
    startLecture(async () => {
      const resultat = await lireJustificatifDepense(donnees);
      if (!resultat.ok) return; // lecture optionnelle : on laisse l'artisan remplir à la main sans bloquer
      if (resultat.date) setDate(resultat.date);
      if (resultat.montant !== null) setMontant(String(resultat.montant));
      if (resultat.categorie) setCategorie(resultat.categorie);
      if (resultat.description) setDescription(resultat.description);
      if (resultat.date || resultat.montant !== null || resultat.categorie || resultat.description) {
        setPreRempli(true);
      }
    });
  }

  const { declencher, enAttente, dansAppliNative } = useCapturePhoto(traiterJustificatif);

  function onFichierChange(e: React.ChangeEvent<HTMLInputElement>) {
    const fichier = e.target.files?.[0];
    if (fichier) traiterJustificatif(fichier);
  }

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    if (justificatifNatif) formData.set("justificatif", justificatifNatif);
    startTransition(async () => {
      const resultat = await creerDepense(formData);
      if (!resultat.ok) {
        setErreur(resultat.erreur);
        return;
      }
      setOpen(false);
      router.refresh();
    });
  }

  function reinitialiser() {
    setDate(aujourdHui);
    setMontant("");
    setCategorie("");
    setDescription("");
    setPreRempli(false);
    setErreur(null);
    setJustificatifNatif(null);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (!v) reinitialiser();
      }}
    >
      <Button type="button" onClick={() => setOpen(true)}>
        <Plus className="size-4" /> Nouvelle dépense
      </Button>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Nouvelle dépense</DialogTitle>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="depense-justificatif">Photo du justificatif (ticket, facture...)</Label>
            <Input
              id="depense-justificatif"
              name="justificatif"
              type="file"
              accept="image/*"
              capture="environment"
              onChange={onFichierChange}
              onClick={(e) => {
                if (dansAppliNative) {
                  e.preventDefault();
                  declencher();
                }
              }}
            />
            {(lecture || enAttente) && (
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Loader2 className="size-3.5 animate-spin" /> Lecture du justificatif par l&apos;IA...
              </p>
            )}
            {preRempli && !lecture && (
              <p className="flex items-center gap-1.5 text-xs text-brand">
                <Sparkles className="size-3.5" /> Champs pré-remplis par l&apos;IA — vérifiez avant d&apos;enregistrer.
              </p>
            )}
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="depense-date">Date</Label>
              <Input id="depense-date" name="date" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="depense-montant">Montant TTC (€)</Label>
              <Input
                id="depense-montant"
                name="montant"
                type="number"
                min="0"
                step="0.01"
                value={montant}
                onChange={(e) => setMontant(e.target.value)}
                required
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="depense-categorie">Catégorie</Label>
            <Input
              id="depense-categorie"
              name="categorie"
              list="categories-depense"
              value={categorie}
              onChange={(e) => setCategorie(e.target.value)}
              required
            />
            <datalist id="categories-depense">
              {CATEGORIES_DEPENSE.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="depense-description">Description</Label>
            <Input
              id="depense-description"
              name="description"
              placeholder="Ex. Achat de peinture chez..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
          {estSalarie && (
            <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
              <Camera className="mt-0.5 size-3.5 shrink-0" />
              Cette dépense sera soumise au gérant pour validation avant d&apos;être comptée.
            </p>
          )}
          {erreur && <p className="text-sm text-destructive">{erreur}</p>}
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="ghost">
                Annuler
              </Button>
            </DialogClose>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="size-4 animate-spin" />}
              Enregistrer
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
