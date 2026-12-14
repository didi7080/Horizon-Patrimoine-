"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { FileCheck2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { deconnecterSuperPdp } from "@/app/dashboard/actions";
import { formatDateCourte } from "@/lib/utils";

export function SuperPdpButton({ connecteLe }: { connecteLe: string | null }) {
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

  return (
    <Button size="sm" variant="ghost" type="button" onClick={deconnecter} disabled={pending}>
      {pending ? <Loader2 className="size-3.5 animate-spin" /> : <FileCheck2 className="size-3.5 text-success" />}
      Connecté depuis le {formatDateCourte(connecteLe)}
    </Button>
  );
}
