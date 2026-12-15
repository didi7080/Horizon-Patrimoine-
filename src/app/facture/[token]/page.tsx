import { SiteHeader } from "@/components/marketing/site-header";
import { SiteFooter } from "@/components/marketing/site-footer";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { calculerTotaux, type LigneDocument } from "@/lib/documents/types";
import { formatPrix, formatDateCourte } from "@/lib/utils";

export const revalidate = 0;

export type FacturePublique = {
  id: string;
  numero: string;
  statut: string;
  lignes: LigneDocument[] | null;
  client_nom: string;
  client_adresse: string | null;
  client_telephone: string | null;
  client_email: string | null;
  date_emission: string;
  date_echeance: string | null;
  notes: string | null;
  entreprise_nom: string;
  entreprise_forme_juridique: string | null;
  entreprise_adresse: string | null;
  entreprise_code_postal: string | null;
  entreprise_ville: string | null;
  entreprise_telephone: string | null;
  entreprise_email: string | null;
  entreprise_siret: string | null;
  entreprise_assujetti_tva: boolean;
  entreprise_numero_tva: string | null;
  entreprise_assurance_nom: string | null;
  entreprise_assurance_zone: string | null;
  entreprise_mentions_legales: string | null;
};

export default async function FactureTokenPage({ params }: PageProps<"/facture/[token]">) {
  const { token } = await params;
  const supabase = await createClient();
  const { data } = await supabase.rpc("facture_par_token", { p_token: token });
  const facture = data as FacturePublique | null;

  const photos: string[] = [];
  const admin = createAdminClient();
  if (facture && admin) {
    const { data: photosBrutes } = await admin
      .from("photos_document")
      .select("chemin_stockage")
      .eq("document_id", facture.id)
      .order("created_at");
    for (const photo of photosBrutes ?? []) {
      const { data: signee } = await admin.storage.from("photos-documents").createSignedUrl(photo.chemin_stockage, 3600);
      if (signee?.signedUrl) photos.push(signee.signedUrl);
    }
  }

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <main className="flex-1 bg-surface py-10">
        <div className="mx-auto max-w-3xl px-4 sm:px-6">
          {facture ? <ContenuFacture facture={facture} photos={photos} /> : <FactureIntrouvable />}
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}

function FactureIntrouvable() {
  return (
    <div className="rounded-xl border border-dashed border-border bg-background p-10 text-center">
      <p className="font-medium text-foreground">Facture introuvable</p>
      <p className="mt-1 text-sm text-muted">Ce lien n’est plus valide. Vérifiez l’e-mail reçu de l’artisan.</p>
    </div>
  );
}

function ContenuFacture({ facture, photos }: { facture: FacturePublique; photos: string[] }) {
  const lignes = facture.lignes ?? [];
  const totaux = calculerTotaux(lignes);
  const adresseComplete = [facture.entreprise_adresse, [facture.entreprise_code_postal, facture.entreprise_ville].filter(Boolean).join(" ")]
    .filter(Boolean)
    .join(" — ");

  return (
    <div className="space-y-6 rounded-xl border border-border bg-background p-8 text-sm">
      <div className="flex items-start justify-between gap-6 border-b border-border pb-4">
        <div>
          <p className="text-lg font-semibold text-foreground">{facture.entreprise_nom}</p>
          {facture.entreprise_forme_juridique && <p className="text-muted">{facture.entreprise_forme_juridique}</p>}
          {adresseComplete && <p className="text-muted">{adresseComplete}</p>}
          {facture.entreprise_telephone && <p className="text-muted">Tél. {facture.entreprise_telephone}</p>}
          {facture.entreprise_email && <p className="text-muted">{facture.entreprise_email}</p>}
          {facture.entreprise_siret && <p className="text-muted">SIRET {facture.entreprise_siret}</p>}
          {facture.entreprise_assujetti_tva ? (
            facture.entreprise_numero_tva && <p className="text-muted">TVA intracommunautaire {facture.entreprise_numero_tva}</p>
          ) : (
            <p className="text-muted">TVA non applicable, art. 293 B du CGI</p>
          )}
        </div>
        <div className="text-right">
          <h1 className="text-xl font-semibold text-foreground">FACTURE N° {facture.numero}</h1>
          <p className="mt-1 text-muted">Émise le {formatDateCourte(facture.date_emission)}</p>
          {facture.date_echeance && <p className="text-muted">Échéance : {formatDateCourte(facture.date_echeance)}</p>}
        </div>
      </div>

      <div>
        <p className="font-medium text-foreground">Client</p>
        <p className="text-muted">{facture.client_nom}</p>
        {facture.client_adresse && <p className="text-muted">{facture.client_adresse}</p>}
        {[facture.client_telephone, facture.client_email].filter(Boolean).length > 0 && (
          <p className="text-muted">{[facture.client_telephone, facture.client_email].filter(Boolean).join(" · ")}</p>
        )}
      </div>

      <table className="w-full">
        <thead>
          <tr className="border-b border-border text-left text-muted">
            <th className="py-1.5">Désignation</th>
            <th className="py-1.5 text-right">Qté</th>
            <th className="py-1.5 text-right">Unité</th>
            <th className="py-1.5 text-right">Prix unit. HT</th>
            <th className="py-1.5 text-right">TVA</th>
            <th className="py-1.5 text-right">Total HT</th>
          </tr>
        </thead>
        <tbody>
          {lignes.map((ligne) => (
            <tr key={ligne.id} className="border-b border-border last:border-0">
              <td className="py-1.5 text-foreground">{ligne.designation}</td>
              <td className="py-1.5 text-right text-foreground">{ligne.quantite}</td>
              <td className="py-1.5 text-right text-foreground">{ligne.unite}</td>
              <td className="py-1.5 text-right text-foreground">{formatPrix(ligne.prixUnitaireCents)}</td>
              <td className="py-1.5 text-right text-foreground">{ligne.tauxTva}%</td>
              <td className="py-1.5 text-right text-foreground">{formatPrix(ligne.quantite * ligne.prixUnitaireCents)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="flex flex-col items-end gap-1">
        <p className="text-muted">Total HT : {formatPrix(totaux.totalHT)}</p>
        {totaux.parTaux.map((t) => (
          <p key={t.taux} className="text-muted">
            Dont TVA {t.taux}% : {formatPrix(t.montantTva)}
          </p>
        ))}
        <p className="text-base font-semibold text-foreground">Total TTC : {formatPrix(totaux.totalTTC)}</p>
      </div>

      {facture.notes && (
        <div>
          <p className="font-medium text-foreground">Conditions particulières</p>
          <p className="whitespace-pre-line text-muted">{facture.notes}</p>
        </div>
      )}

      {photos.length > 0 && (
        <div>
          <p className="font-medium text-foreground">Photos</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {photos.map((url, i) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={i} src={url} alt="" className="h-24 w-24 rounded-md border border-border object-cover" />
            ))}
          </div>
        </div>
      )}

      <div className="space-y-1 border-t border-border pt-4 text-xs text-muted">
        {facture.entreprise_assurance_nom && (
          <p>
            Assurance responsabilité civile professionnelle et garantie décennale souscrite auprès de{" "}
            {facture.entreprise_assurance_nom}
            {facture.entreprise_assurance_zone ? `, couvrant ${facture.entreprise_assurance_zone}` : ""}.
          </p>
        )}
        {facture.entreprise_mentions_legales && <p className="whitespace-pre-line">{facture.entreprise_mentions_legales}</p>}
      </div>
    </div>
  );
}
