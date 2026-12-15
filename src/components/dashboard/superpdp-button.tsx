"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { FileCheck2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { deconnecterSuperPdp, reessayerAnnuaireSuperPdp } from "@/app/dashboard/actions";
import { formatDateCourte } from "@/lib/utils";

export function SuperPdpButton({
  connecteLe,
  annuaireStatut,
  annuaireErreur,
}: {
  connecteLe: string | null;
  annuaireStatut: string | null;
  annuaireErreur: string | null;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  if (!connecteLe) {
    return (
      <Button asChild size="sm">
        <a href="/api/superpdp/connect">
          <FileCheck2 className="size-3.5" /> Connecter la facturation électronique
        </a>
      </Button>
    );
  }

  function deconnecter() {
    startTransition(async () => {
      const resultat = await deconnecterSuperPdp();
      if (!resultat.ok) {
        toast.error(resultat.erreur);
        return;
      }
      toast.success("Facturation électronique déconnectée");
      router.refresh();
    });
  }

  function reessayerAnnuaire() {
    startTransition(async () => {
      const resultat = await reessayerAnnuaireSuperPdp();
      if (!resultat.ok) {
        toast.error(resultat.erreur);
        return;
      }
      toast.success("Inscription à l'annuaire réussie");
      router.refresh();
    });
  }

  return (
    <div className="space-y-2">
      <Button size="sm" variant="ghost" type="button" onClick={deconnecter} disabled={pending}>
        {pending ? <Loader2 className="size-3.5 animate-spin" /> : <FileCheck2 className="size-3.5 text-success" />}
        Connecté depuis le {formatDateCourte(connecteLe)}
      </Button>
      {annuaireStatut !== "cree" && (
        <div className="rounded-lg bg-warning-light px-3 py-2 text-sm text-warning">
          <p>
            {annuaireErreur ??
              "Inscription à l'annuaire de facturation électronique pas encore confirmée pour ce SIRET."}
          </p>
          <Button size="sm" variant="outline" type="button" className="mt-2" onClick={reessayerAnnuaire} disabled={pending}>
            {pending && <Loader2 className="size-3.5 animate-spin" />} Réessayer l&apos;inscription à l&apos;annuaire
          </Button>
        </div>
      )}
    </div>
  );
}
