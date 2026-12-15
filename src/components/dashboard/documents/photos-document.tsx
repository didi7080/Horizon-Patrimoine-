"use client";

import { useRef, useState, useTransition } from "react";
import { Camera, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { obtenirPosition, tamponnerPhoto } from "@/lib/photos/tampon";
import { ajouterPhotosDocument, supprimerPhotoDocument } from "@/app/dashboard/documents/actions";

const MAX_PHOTOS = 8;

export type PhotoDocumentAffichee = { id: string; url: string };

export function PhotosDocument({
  documentId,
  photosInitiales,
}: {
  documentId: string;
  photosInitiales: PhotoDocumentAffichee[];
}) {
  const [photos, setPhotos] = useState(photosInitiales);
  const [pending, startTransition] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);

  function ajouter(fichiers: FileList | null) {
    if (!fichiers || fichiers.length === 0) return;
    startTransition(async () => {
      const coords = await obtenirPosition();
      const donnees = new FormData();
      for (const fichier of Array.from(fichiers).slice(0, MAX_PHOTOS - photos.length)) {
        const tamponnee = await tamponnerPhoto(fichier, coords);
        donnees.append("photos", tamponnee);
        donnees.append("latitudes", coords ? String(coords.latitude) : "");
        donnees.append("longitudes", coords ? String(coords.longitude) : "");
      }
      const resultat = await ajouterPhotosDocument(documentId, donnees);
      if (!resultat.ok) {
        toast.error(resultat.erreur);
        return;
      }
      location.reload();
    });
  }

  function retirer(photoId: string) {
    startTransition(async () => {
      const resultat = await supprimerPhotoDocument(photoId, documentId);
      if (!resultat.ok) {
        toast.error(resultat.erreur);
        return;
      }
      setPhotos((p) => p.filter((photo) => photo.id !== photoId));
    });
  }

  return (
    <div className="space-y-2">
      <p className="flex items-center gap-1.5 text-sm font-medium text-foreground">
        <Camera className="size-4" /> Photos
      </p>
      <p className="text-xs text-muted">Datées et géolocalisées automatiquement — utile pour justifier le travail facturé.</p>
      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          capture="environment"
          multiple
          className="hidden"
          onChange={(e) => {
            ajouter(e.target.files);
            e.target.value = "";
          }}
        />
        {photos.map((photo) => (
          <span key={photo.id} className="relative">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photo.url} alt="" className="size-16 rounded-md border border-border object-cover" />
            <button
              type="button"
              onClick={() => retirer(photo.id)}
              disabled={pending}
              aria-label="Supprimer cette photo"
              className="absolute -right-1 -top-1 rounded-full bg-background p-0.5 text-muted-foreground shadow hover:text-danger disabled:opacity-50"
            >
              <X className="size-3" />
            </button>
          </span>
        ))}
        {photos.length < MAX_PHOTOS && (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={pending}
            aria-label="Ajouter une photo"
            className="flex size-16 items-center justify-center rounded-md border border-dashed border-border-strong text-muted-foreground hover:text-foreground disabled:opacity-50"
          >
            {pending ? <Loader2 className="size-5 animate-spin" /> : <Camera className="size-5" />}
          </button>
        )}
      </div>
    </div>
  );
}
