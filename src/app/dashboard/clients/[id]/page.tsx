import { notFound } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, FileDown, Mail, MapPin, MessageCircle, Phone } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { getEntrepriseContext } from "@/lib/dashboard/context";
import { createAdminClient } from "@/lib/supabase/admin";
import { ClientNotes } from "@/components/dashboard/client-notes";
import { SupprimerClientBouton } from "@/components/dashboard/clients/supprimer-client-bouton";
import { HistoriqueClient } from "@/components/dashboard/clients/historique-client";
import { RappelsClient, type RappelAffiche } from "@/components/dashboard/clients/rappels-client";
import { ChantierFormDialog } from "@/components/dashboard/chantiers/chantier-form-dialog";
import { ChantierCarte } from "@/components/dashboard/chantiers/chantier-carte";
import { construireHistorique } from "@/lib/clients/historique";
import { calculerTotaux, type LigneDocument } from "@/lib/documents/types";
import { formatPrix } from "@/lib/utils";

export const revalidate = 0;

export default async function ClientDetailPage({ params }: PageProps<"/dashboard/clients/[id]">) {
  const { id } = await params;
  const { entreprise } = await getEntrepriseContext();
  const admin = createAdminClient();
  if (!admin) notFound();

  const { data: client } = await admin.from("clients").select("*").eq("id", id).eq("entreprise_id", entreprise.id).maybeSingle();
  if (!client) notFound();

  const [{ data: documents }, { data: rendezVous }, { data: rappels }, { data: chantiers }] = await Promise.all([
    admin
      .from("documents")
      .select("id, type, numero, statut, lignes, date_emission, notes")
      .eq("client_id", id)
      .eq("entreprise_id", entreprise.id)
      .order("date_emission", { ascending: false }),
    admin
      .from("rendez_vous")
      .select("id, debut, statut, notes, prestation:prestations(nom)")
      .eq("client_id", id)
      .eq("entreprise_id", entreprise.id)
      .order("debut", { ascending: false }),
    admin
      .from("rappels_planifies")
      .select("id, titre, message, date_prevue, destinataire, statut")
      .eq("client_id", id)
      .eq("entreprise_id", entreprise.id)
      .order("date_prevue"),
    admin
      .from("chantiers")
      .select("id, titre, statut, date_fin_prevue, etapes_chantier(fait)")
      .eq("client_id", id)
      .eq("entreprise_id", entreprise.id)
      .order("date_fin_prevue", { ascending: true, nullsFirst: false }),
  ]);

  const historique = construireHistorique(documents ?? [], rendezVous ?? []);

  const factures = (documents ?? []).filter((d) => d.type === "facture");
  const totauxFactures = factures.map((f) => calculerTotaux((f.lignes as LigneDocument[] | null) ?? []));
  const totalFactureTTC = totauxFactures.reduce((s, t) => s + t.totalTTC, 0);
  const totalImpayeTTC = factures.reduce(
    (s, f, i) => s + (f.statut === "payee" ? 0 : totauxFactures[i].totalTTC),
    0,
  );

  return (
    <div className="max-w-4xl space-y-6">
      <Link href="/dashboard/clients" className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-foreground">
        <ArrowLeft className="size-3.5" /> Retour aux clients
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">{client.nom}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted">
            {client.email && (
              <a href={`mailto:${client.email}`} className="inline-flex items-center gap-1.5 hover:text-foreground hover:underline">
                <Mail className="size-3.5" /> {client.email}
              </a>
            )}
            {client.telephone && (
              <a href={`tel:${client.telephone}`} className="inline-flex items-center gap-1.5 hover:text-foreground hover:underline">
                <Phone className="size-3.5" /> {client.telephone}
              </a>
            )}
            {client.adresse && (
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="size-3.5" /> {client.adresse}
              </span>
            )}
          </div>
        </div>
        <SupprimerClientBouton clientId={client.id} clientNom={client.nom} />
      </div>

      <Card className="flex flex-wrap items-center justify-between gap-4 p-4">
        <div className="flex flex-wrap gap-6">
          <div>
            <p className="text-xs text-muted">Total facturé</p>
            <p className="text-lg font-semibold text-foreground">{formatPrix(totalFactureTTC)}</p>
          </div>
          <div>
            <p className="text-xs text-muted">Factures</p>
            <p className="text-lg font-semibold text-foreground">{factures.length}</p>
          </div>
          <div>
            <p className="text-xs text-muted">Impayé</p>
            <p className={`text-lg font-semibold ${totalImpayeTTC > 0 ? "text-danger" : "text-foreground"}`}>
              {formatPrix(totalImpayeTTC)}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {client.telephone && (
            <Button asChild variant="outline" size="sm">
              <a href={`tel:${client.telephone}`}>
                <Phone className="size-3.5" /> Appeler
              </a>
            </Button>
          )}
          {client.telephone && (
            <Button asChild variant="outline" size="sm">
              <a href={`sms:${client.telephone}`}>
                <MessageCircle className="size-3.5" /> SMS
              </a>
            </Button>
          )}
          {client.email && (
            <Button asChild variant="outline" size="sm">
              <a href={`mailto:${client.email}`}>
                <Mail className="size-3.5" /> E-mail
              </a>
            </Button>
          )}
          <Button asChild variant="outline" size="sm">
            <Link href={`/dashboard/clients/${client.id}/releve`}>
              <FileDown className="size-3.5" /> Relevé
            </Link>
          </Button>
        </div>
      </Card>

      <Card className="space-y-2 p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Notes internes</p>
        <ClientNotes clientId={client.id} notes={client.notes} />
      </Card>

      <Card className="space-y-3 p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Rappels programmés</p>
        <RappelsClient clientId={client.id} rappels={(rappels ?? []) as RappelAffiche[]} />
      </Card>

      <div>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-medium text-foreground">Chantiers</h2>
          <ChantierFormDialog clients={[]} clientIdFixe={client.id} />
        </div>
        {chantiers && chantiers.length > 0 ? (
          <div className="space-y-2">
            {chantiers.map((c) => (
              <ChantierCarte key={c.id} chantier={c} afficherClient={false} />
            ))}
          </div>
        ) : (
          <Card className="p-6 text-center text-sm text-muted">Aucun chantier pour ce client.</Card>
        )}
      </div>

      <div>
        <h2 className="mb-3 font-medium text-foreground">Historique</h2>
        <HistoriqueClient clientId={client.id} entrees={historique} />
      </div>
    </div>
  );
}
