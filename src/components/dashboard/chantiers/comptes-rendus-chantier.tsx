"use client";

import { useState, useTransition, useRef } from "react";
import { useRouter } from "next/navigation";
import { Mic, Sparkles, Loader2, Trash2, Camera, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  structurerCompteRendu,
  ajouterCompteRendu,
  supprimerCompteRendu,
} from "@/app/dashboard/chantiers/actions";
import { formatDateCourte, formatHeure } from "@/lib/utils";
import { obtenirPosition, tamponnerPhoto } from "@/lib/photos/tampon";
import type { Tables } from "@/lib/types/database";

const MAX_PHOTOS = 5;

type PhotoAjoutee = { fichier: File; latitude: number | null; longitude: number | null };

type CompteRenduAvecPhotos = Tables<"comptes_rendus_chantier"> & { photos: string[] };

export function ComptesRendusChantier({
  chantierId,
  comptesRendus,
}: {
  chantierId: string;
  comptesRendus: CompteRenduAvecPhotos[];
}) {
  const router = useRouter();
  const [brouillon, setBrouillon] = useState("");
  const [photos, setPhotos] = useState<PhotoAjoutee[]>([]);
  const [geolocalisation, setGeolocalisation] = useState(false);
  const [structure, setStructure] = useState<string | null>(null);
  const [structuration, startStructuration] = useTransition();
  const [enregistrement, startEnregistrement] = useTransition();
  const [suppression, startSuppression] = useTransition();
  const inputPhotoRef = useRef<HTMLInputElement>(null);

  async function ajouterPhotos(fichiers: FileList | null) {
    if (!fichiers || fichiers.length === 0) return;
    setGeolocalisation(true);
    const coords = await obtenirPosition();
    setGeolocalisation(false);
    const nouvelles = await Promise.all(
      Array.from(fichiers).map(async (f) => ({
        fichier: await tamponnerPhoto(f, coords),
        latitude: coords?.latitude ?? null,
        longitude: coords?.longitude ?? null,
      })),
    );
    setPhotos((p) => [...p, ...nouvelles].slice(0, MAX_PHOTOS));
  }

  function retirerPhoto(index: number) {
    setPhotos((p) => p.filter((_, i) => i !== index));
  }

  function structurer() {
    const donnees = new FormData();
    donnees.set("texte", brouillon);
    photos.forEach((p) => donnees.append("photos", p.fichier));
    startStructuration(async () => {
      const resultat = await structurerCompteRendu(donnees);
      if (!resultat.ok) {
        toast.error(resultat.erreur);
        return;
      }
      setStructure(resultat.texte);
    });
  }

  function enregistrer() {
    const texteFinal = structure ?? brouillon;
    const donnees = new FormData();
    donnees.set("texte", texteFinal);
    photos.forEach((p) => {
      donnees.append("photos", p.fichier);
      donnees.append("latitudes", p.latitude !== null ? String(p.latitude) : "");
      donnees.append("longitudes", p.longitude !== null ? String(p.longitude) : "");
    });
    startEnregistrement(async () => {
      const resultat = await ajouterCompteRendu(chantierId, donnees);
      if (!resultat.ok) {
        toast.error(resultat.erreur);
        return;
      }
      setBrouillon("");
      setPhotos([]);
      setStructure(null);
      toast.success("Compte-rendu enregistré");
      router.refresh();
    });
  }

  function supprimer(id: string) {
    startSuppression(async () => {
      const resultat = await supprimerCompteRendu(id, chantierId);
      if (!resultat.ok) {
        toast.error(resultat.erreur);
        return;
      }
      router.refresh();
    });
  }

  const enCours = structuration || enregistrement;
  const peutAgir = Boolean(brouillon.trim()) || photos.length > 0;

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
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={inputPhotoRef}
                type="file"
                accept="image/*"
                capture="environment"
                multiple
                className="hidden"
                onChange={(e) => {
                  ajouterPhotos(e.target.files);
                  e.target.value = "";
                }}
              />
              {photos.map((photo, i) => (
                <span key={i} className="relative">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={URL.createObjectURL(photo.fichier)}
                    alt=""
                    className="size-14 rounded-md border border-border object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => retirerPhoto(i)}
                    disabled={enCours}
                    aria-label="Retirer cette photo"
                    className="absolute -right-1 -top-1 rounded-full bg-background p-0.5 text-muted-foreground shadow hover:text-danger disabled:opacity-50"
                  >
                    <X className="size-3" />
                  </button>
                </span>
              ))}
              {photos.length < MAX_PHOTOS && (
                <button
                  type="button"
                  onClick={() => inputPhotoRef.current?.click()}
                  disabled={enCours || geolocalisation}
                  aria-label="Ajouter une photo"
                  className="flex size-14 items-center justify-center rounded-md border border-dashed border-border-strong text-muted-foreground hover:text-foreground disabled:opacity-50"
                >
                  {geolocalisation ? <Loader2 className="size-5 animate-spin" /> : <Camera className="size-5" />}
                </button>
              )}
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" size="sm" variant="outline" onClick={structurer} disabled={!peutAgir || enCours}>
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
              {c.photos.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {c.photos.map((url, i) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img key={i} src={url} alt="" className="size-16 rounded-md border border-border object-cover" />
                  ))}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
