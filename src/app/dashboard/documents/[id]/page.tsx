import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getEntrepriseContext } from "@/lib/dashboard/context";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { DocumentEditeur } from "@/components/dashboard/documents/document-editeur";
import { ChantierLien } from "@/components/dashboard/chantiers/chantier-lien";
import { EnvoyerFactureSuperPdpButton } from "@/components/dashboard/documents/envoyer-facture-superpdp-button";
import { PhotosDocument, type PhotoDocumentAffichee } from "@/components/dashboard/documents/photos-document";
import { lierDocumentChantier } from "@/app/dashboard/chantiers/actions";
import type { LigneDocument, TypeDocument } from "@/lib/documents/types";

export const revalidate = 0;

export default async function DocumentPage({ params }: PageProps<"/dashboard/documents/[id]">) {
  const { id } = await params;
  const { entreprise } = await getEntrepriseContext();
  const admin = createAdminClient();
  if (!admin) notFound();

  const supabase = await createClient();
  const [{ data: document }, { data: bibliotheque }, { data: chantiersEntreprise }, { data: materielCatalogue }] = await Promise.all([
    admin.from("documents").select("*, chantiers(id, titre)").eq("id", id).eq("entreprise_id", entreprise.id).maybeSingle(),
    admin.from("lignes_bibliotheque").select("*").eq("entreprise_id", entreprise.id).order("designation"),
    supabase
      .from("chantiers")
      .select("id, titre, clients(nom)")
      .eq("entreprise_id", entreprise.id)
      .eq("statut", "en_cours")
      .order("titre"),
    admin
      .from("materiel_catalogue")
      .select("id, designation, unite, prix_achat_cents, coefficient")
      .eq("entreprise_id", entreprise.id)
      .eq("actif", true)
      .order("designation"),
  ]);
  if (!document) notFound();
  const chantiersEquipe = (chantiersEntreprise ?? []).map((c) => ({ id: c.id, titre: `${c.titre} — ${c.clients?.nom ?? ""}` }));

  let clientSiret: string | null = null;
  if (document.client_id) {
    const { data: client } = await admin.from("clients").select("siret").eq("id", document.client_id).maybeSingle();
    clientSiret = client?.siret ?? null;
  }

  let factureExistanteId: string | null = null;
  if (document.type === "devis") {
    const { data: factureExistante } = await admin
      .from("documents")
      .select("id")
      .eq("devis_origine_id", document.id)
      .eq("entreprise_id", entreprise.id)
      .eq("type", "facture")
      .maybeSingle();
    factureExistanteId = factureExistante?.id ?? null;
  }

  // Photos du document : bucket privé, toujours via le client admin (signed URL).
  const { data: photosBrutes } = await admin
    .from("photos_document")
    .select("id, chemin_stockage")
    .eq("document_id", document.id)
    .order("created_at");
  const photosDocument: PhotoDocumentAffichee[] = [];
  for (const photo of photosBrutes ?? []) {
    const { data } = await admin.storage.from("photos-documents").createSignedUrl(photo.chemin_stockage, 300);
    if (data?.signedUrl) photosDocument.push({ id: photo.id, url: data.signedUrl });
  }

  return (
    <div className="max-w-3xl space-y-6">
      <Link href="/dashboard/documents" className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-foreground">
        <ArrowLeft className="size-3.5" /> Retour aux devis & factures
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">
            {document.type === "devis" ? "Devis" : "Facture"} {document.numero}
          </h1>
          <p className="mt-1 text-muted">Client : {document.client_nom}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {document.type === "facture" && entreprise.superpdp_connecte_le && clientSiret && (
            <EnvoyerFactureSuperPdpButton documentId={document.id} dejaEnvoyee={document.superpdp_statut === "envoyee"} />
          )}
          {chantiersEquipe.length > 0 && (
            <ChantierLien
              chantiers={chantiersEquipe}
              chantierActuel={document.chantiers}
              onChange={lierDocumentChantier.bind(null, document.id)}
            />
          )}
        </div>
      </div>

      {document.type === "facture" && !entreprise.superpdp_connecte_le && (
        <div className="rounded-lg border border-brand/30 bg-brand/5 px-4 py-3 text-sm">
          <p className="text-foreground">
            <span className="font-medium">Facturation électronique :</span> obligatoire progressivement d’ici 2027. Activez-la
            gratuitement en quelques minutes pour envoyer vos factures automatiquement, conformes, depuis ArtisanRDV.
          </p>
          <Link href="/dashboard/reglages#facturation-electronique" className="mt-1 inline-block font-medium text-brand underline">
            Activer dans Réglages →
          </Link>
        </div>
      )}

      <DocumentEditeur
        documentId={document.id}
        type={document.type as TypeDocument}
        statutInitial={document.statut}
        lignesInitiales={(document.lignes as LigneDocument[] | null) ?? []}
        clientNomInitial={document.client_nom}
        clientAdresseInitiale={document.client_adresse}
        clientTelephoneInitial={document.client_telephone}
        clientEmailInitial={document.client_email}
        clientSiretInitial={clientSiret}
        dateEmission={document.date_emission}
        dateValiditeInitiale={document.date_validite}
        dateEcheanceInitiale={document.date_echeance}
        datePrestationInitiale={document.date_prestation}
        notesInitiales={document.notes}
        devisOrigineId={document.devis_origine_id}
        factureExistanteId={factureExistanteId}
        bibliotheque={bibliotheque ?? []}
        materielCatalogue={materielCatalogue ?? []}
        signatureImage={document.signature_image}
        signatureNom={document.signature_nom}
        signatureDate={document.signature_date}
      />

      <PhotosDocument documentId={document.id} photosInitiales={photosDocument} />
    </div>
  );
}
