"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { FileCheck2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { envoyerFactureElectronique } from "@/app/dashboard/documents/actions";

export function EnvoyerFactureSuperPdpButton({
  documentId,
  dejaEnvoyee,
}: {
  documentId: string;
  dejaEnvoyee: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function envoyer() {
    startTransition(async () => {
      const resultat = await envoyerFactureElectronique(documentId);
      if (!resultat.ok) {
        toast.error(resultat.erreur);
      } else {
        toast.success("Facture envoyée en facturation électronique");
      }
      if (resultat.email?.envoye) {
        toast.success("E-mail avec la facture envoyé au client");
      } else if (resultat.email && !resultat.email.envoye) {
        toast.warning(`E-mail non envoyé au client : ${resultat.email.raison}`);
      }
      router.refresh();
    });
  }

  if (dejaEnvoyee) {
    return (
      <Button size="sm" variant="ghost" disabled>
        <FileCheck2 className="size-3.5 text-success" /> Envoyée en facturation électronique
      </Button>
    );
  }

  return (
    <Button size="sm" variant="outline" type="button" onClick={envoyer} disabled={pending}>
      {pending ? <Loader2 className="size-3.5 animate-spin" /> : <FileCheck2 className="size-3.5" />}
      Envoyer en facturation électronique
    </Button>
  );
}
