"use client";

import { useState } from "react";
import { CheckCircle2, Loader2, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogClose } from "@/components/ui/dialog";
import { repondreDevisPublic } from "@/app/devis/[token]/actions";
import { SignatureCanvas } from "@/components/booking/signature-canvas";
import { formatDateCourte, formatHeure } from "@/lib/utils";

const EN_ATTENTE = new Set(["brouillon", "envoye"]);

export function RepondreDevis({
  token,
  statutInitial,
  clientNomInitial,
  signatureImageInitiale,
  signatureNomInitiale,
  signatureDateInitiale,
}: {
  token: string;
  statutInitial: string;
  clientNomInitial: string;
  signatureImageInitiale: string | null;
  signatureNomInitiale: string | null;
  signatureDateInitiale: string | null;
}) {
  const [statut, setStatut] = useState(statutInitial);
  const [enCours, setEnCours] = useState(false);
  const [dialogRefus, setDialogRefus] = useState(false);
  const [dialogSignature, setDialogSignature] = useState(false);
  const [signatureImage, setSignatureImage] = useState<string | null>(null);
  const [signatureNom, setSignatureNom] = useState(clientNomInitial);
  const [signatureAcceptee, setSignatureAcceptee] = useState({
    image: signatureImageInitiale,
    nom: signatureNomInitiale,
    date: signatureDateInitiale,
  });

  async function refuser() {
    setEnCours(true);
    const resultat = await repondreDevisPublic(token, false);
    setEnCours(false);
    if (!resultat.ok) {
      toast.error("Impossible d'enregistrer votre réponse", { description: resultat.erreur });
      return;
    }
    setDialogRefus(false);
    setStatut("refuse");
    toast.success("Devis refusé");
  }

  async function signerEtAccepter() {
    if (!signatureImage || !signatureNom.trim()) return;
    setEnCours(true);
    const resultat = await repondreDevisPublic(token, true, signatureImage, signatureNom.trim());
    setEnCours(false);
    if (!resultat.ok) {
      toast.error("Impossible d'enregistrer votre signature", { description: resultat.erreur });
      return;
    }
    setDialogSignature(false);
    setStatut("accepte");
    setSignatureAcceptee({ image: signatureImage, nom: signatureNom.trim(), date: new Date().toISOString() });
    toast.success("Devis signé et accepté");
  }

  if (statut === "accepte") {
    return (
      <div className="space-y-3 rounded-lg border border-success bg-success-light p-4 text-success">
        <div className="flex items-center gap-2">
          <CheckCircle2 className="size-5 shrink-0" />
          <p className="font-medium">Vous avez accepté ce devis. L’artisan a été prévenu.</p>
        </div>
        {signatureAcceptee.image && (
          <div className="space-y-1 rounded-lg border border-success/30 bg-background p-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={signatureAcceptee.image} alt="Signature du client" className="h-20 w-auto" />
            <p className="text-xs text-muted">
              Signé par {signatureAcceptee.nom}
              {signatureAcceptee.date && ` le ${formatDateCourte(signatureAcceptee.date)} à ${formatHeure(signatureAcceptee.date)}`}
            </p>
          </div>
        )}
      </div>
    );
  }

  if (statut === "refuse") {
    return (
      <div className="flex items-center gap-2 rounded-lg border border-border bg-surface p-4 text-muted">
        <XCircle className="size-5 shrink-0" />
        <p className="font-medium">Vous avez refusé ce devis. L’artisan a été prévenu.</p>
      </div>
    );
  }

  if (!EN_ATTENTE.has(statut)) {
    return null;
  }

  return (
    <div className="flex flex-col items-center gap-3 border-t border-border pt-6 sm:flex-row sm:justify-end">
      <Button type="button" variant="outline" onClick={() => setDialogRefus(true)} disabled={enCours}>
        <XCircle className="size-4" />
        Je refuse ce devis
      </Button>
      <Button type="button" onClick={() => setDialogSignature(true)} disabled={enCours}>
        <CheckCircle2 className="size-4" />
        J’accepte et je signe ce devis
      </Button>

      <Dialog open={dialogRefus} onOpenChange={setDialogRefus}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirmer le refus de ce devis ?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted">L’artisan en sera informé.</p>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">Retour</Button>
            </DialogClose>
            <Button variant="danger" onClick={refuser} disabled={enCours}>
              {enCours && <Loader2 className="size-4 animate-spin" />} Confirmer le refus
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={dialogSignature} onOpenChange={setDialogSignature}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Signer ce devis</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted">
            En signant, vous acceptez ce devis dans son intégralité (prestations, prix et conditions indiqués ci-dessus).
          </p>
          <div className="space-y-1.5">
            <Label htmlFor="signature-nom">Nom complet</Label>
            <Input id="signature-nom" value={signatureNom} onChange={(e) => setSignatureNom(e.target.value)} required />
          </div>
          <div className="space-y-1.5">
            <Label>Signature</Label>
            <SignatureCanvas onChange={setSignatureImage} />
          </div>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="ghost">
                Annuler
              </Button>
            </DialogClose>
            <Button type="button" onClick={signerEtAccepter} disabled={enCours || !signatureImage || !signatureNom.trim()}>
              {enCours ? <Loader2 className="size-4 animate-spin" /> : <CheckCircle2 className="size-4" />}
              Signer et accepter
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
