import Link from "next/link";
import { Mail, Phone } from "lucide-react";
import { Card } from "@/components/ui/card";
import type { Tables } from "@/lib/types/database";
import type { FinancesClient } from "@/lib/clients/finances";
import { formatPrix } from "@/lib/utils";

export function ClientRow({
  client,
  nbRdv,
  finances,
}: {
  client: Tables<"clients">;
  nbRdv: number;
  finances?: FinancesClient;
}) {
  const pctPaye =
    finances && finances.totalTTC > 0 ? Math.round(((finances.totalTTC - finances.impayeTTC) / finances.totalTTC) * 100) : 100;

  return (
    <Link href={`/dashboard/clients/${client.id}`}>
      <Card className="flex flex-col gap-3 p-4 transition-colors hover:border-brand sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="font-medium text-foreground">{client.nom}</p>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm text-muted">
            {client.email && (
              <span className="inline-flex items-center gap-1">
                <Mail className="size-3.5" /> {client.email}
              </span>
            )}
            {client.telephone && (
              <span className="inline-flex items-center gap-1">
                <Phone className="size-3.5" /> {client.telephone}
              </span>
            )}
          </div>
        </div>
        <div className="text-right">
          {finances && finances.nbFactures > 0 ? (
            <>
              <p className="font-medium text-foreground">{formatPrix(finances.totalTTC)}</p>
              <p className={`text-sm ${finances.impayeTTC > 0 ? "text-danger" : "text-success"}`}>{pctPaye} % payé</p>
            </>
          ) : (
            <p className="text-sm text-muted">Aucune facture</p>
          )}
          <p className="mt-0.5 text-xs text-muted-foreground">{nbRdv} rendez-vous</p>
        </div>
      </Card>
    </Link>
  );
}
