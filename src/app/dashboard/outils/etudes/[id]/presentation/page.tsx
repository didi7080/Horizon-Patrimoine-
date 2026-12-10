import { notFound } from "next/navigation";
import { getEntrepriseContext } from "@/lib/dashboard/context";
import { createAdminClient } from "@/lib/supabase/admin";
import { evaluerFormule, statutSeuil } from "@/lib/calculs/evaluateur";
import { formatPrix, cn } from "@/lib/utils";
import { BoutonImprimer } from "@/components/dashboard/outils/bouton-imprimer";
import { Badge } from "@/components/ui/badge";
import type { Champ, DonneesEtude, Formule, LigneEtude, LigneMateriel } from "@/lib/calculs/types";

export const revalidate = 0;

type ResultatFormule = { formule: Formule; valeur?: number };

function evaluerPourScope(champs: Champ[], formules: Formule[], valeurs: Record<string, string | number | boolean>): ResultatFormule[] {
  const portee: Record<string, number> = {};
  for (const champ of champs) {
    if (champ.type === "nombre") {
      const valeur = valeurs[champ.id];
      portee[champ.id] = typeof valeur === "number" ? valeur : Number(valeur ?? champ.defaut ?? 0);
    }
  }
  return formules.map((f) => {
    try {
      const valeur = evaluerFormule(f.expression, portee);
      portee[f.id] = valeur;
      return { formule: f, valeur };
    } catch {
      return { formule: f, valeur: undefined };
    }
  });
}

export default async function PresentationEtudePage({ params }: PageProps<"/dashboard/outils/etudes/[id]/presentation">) {
  const { id } = await params;
  const { entreprise } = await getEntrepriseContext();
  const admin = createAdminClient();
  if (!admin) notFound();

  const { data: etude } = await admin
    .from("etudes")
    .select("*, module:modules_calcul(nom, champs, formules, repetable, label_ligne)")
    .eq("id", id)
    .eq("entreprise_id", entreprise.id)
    .maybeSingle();
  if (!etude) notFound();

  const donnees = (etude.donnees as DonneesEtude) ?? {};
  const module_ = etude.module as
    | { nom: string; champs: Champ[]; formules: Formule[]; repetable: boolean; label_ligne: string | null }
    | null;
  const champsValeurs = donnees.champs ?? {};
  const materiel: LigneMateriel[] = donnees.materiel ?? [];
  const totalMateriel = materiel.reduce((s, l) => s + l.quantite * l.prixUnitaireCents, 0);

  const lignes: LigneEtude[] =
    donnees.lignes ??
    (module_?.repetable && Object.keys(champsValeurs).length > 0
      ? [{ id: "ligne_1", nom: module_.label_ligne?.trim() ? `${module_.label_ligne} 1` : "Ligne 1", champs: champsValeurs }]
      : []);
  const nomLigne = module_?.label_ligne?.trim() || "Ligne";

  const resultats = module_ && !module_.repetable ? evaluerPourScope(module_.champs, module_.formules, champsValeurs) : [];
  const resultatsParLigne = module_?.repetable ? lignes.map((l) => evaluerPourScope(module_.champs, module_.formules, l.champs)) : [];
  const totauxFormules = module_
    ? module_.formules.map((formule, i) => {
        const valeurs = resultatsParLigne.map((r) => r[i]?.valeur).filter((v): v is number => v !== undefined && Number.isFinite(v));
        return { formule, total: valeurs.length > 0 ? valeurs.reduce((a, b) => a + b, 0) : undefined };
      })
    : [];

  return (
    <div className="mx-auto max-w-3xl p-6 print:p-0">
      <div className="mb-6 flex items-center justify-between print:hidden">
        <p className="text-sm text-muted">Aperçu de la présentation client</p>
        <BoutonImprimer />
      </div>

      <div className="space-y-6 rounded-xl border border-border bg-background p-8 print:border-none print:p-0">
        <div className="flex items-center justify-between border-b border-border pb-4">
          <div>
            <p className="text-lg font-semibold text-foreground">{entreprise.nom}</p>
            {entreprise.adresse && <p className="text-sm text-muted">{entreprise.adresse}</p>}
            {entreprise.telephone && <p className="text-sm text-muted">{entreprise.telephone}</p>}
          </div>
          <p className="text-sm text-muted">{new Date(etude.created_at).toLocaleDateString("fr-FR")}</p>
        </div>

        <div>
          <h1 className="text-xl font-semibold text-foreground">{etude.titre}</h1>
          {(etude.client_nom || etude.client_adresse) && (
            <p className="mt-1 text-sm text-muted">
              {[etude.client_nom, etude.client_adresse, etude.client_telephone, etude.client_email].filter(Boolean).join(" · ")}
            </p>
          )}
        </div>

        {module_ && module_.repetable ? (
          <div>
            <h2 className="mb-2 font-medium text-foreground">{module_.nom}</h2>
            {lignes.length > 0 ? (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-muted">
                    <th className="py-1.5 pr-2">{nomLigne}</th>
                    {module_.champs.map((champ) => (
                      <th key={champ.id} className="py-1.5 pr-2 text-right">
                        {champ.label} {champ.unite && <span className="font-normal">({champ.unite})</span>}
                      </th>
                    ))}
                    {module_.formules.map((formule) => (
                      <th key={formule.id} className="py-1.5 pr-2 text-right">
                        {formule.label} {formule.unite && <span className="font-normal">({formule.unite})</span>}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {lignes.map((ligne, index) => (
                    <tr key={ligne.id} className="border-b border-border last:border-0">
                      <td className="py-1.5 pr-2 text-foreground">{ligne.nom}</td>
                      {module_.champs.map((champ) => (
                        <td key={champ.id} className="py-1.5 pr-2 text-right text-foreground">
                          {String(ligne.champs[champ.id] ?? "—")}
                        </td>
                      ))}
                      {module_.formules.map((formule, i) => {
                        const valeur = resultatsParLigne[index]?.[i]?.valeur;
                        const statut = valeur !== undefined ? statutSeuil(valeur, formule.seuil) : null;
                        return (
                          <td key={formule.id} className="py-1.5 pr-2 text-right">
                            <span
                              className={cn(
                                "inline-flex rounded px-1.5 py-0.5 font-medium text-foreground",
                                statut === "ok" && "bg-success-light text-success",
                                statut === "alerte" && "bg-danger-light text-danger",
                              )}
                            >
                              {valeur !== undefined && Number.isFinite(valeur)
                                ? valeur.toLocaleString("fr-FR", { maximumFractionDigits: formule.decimales ?? 2 })
                                : "—"}
                            </span>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={1 + module_.champs.length} className="py-2 text-right font-semibold text-foreground">
                      Total
                    </td>
                    {totauxFormules.map(({ formule, total }) => (
                      <td key={formule.id} className="py-2 pr-2 text-right font-semibold text-foreground">
                        {total !== undefined ? total.toLocaleString("fr-FR", { maximumFractionDigits: formule.decimales ?? 2 }) : "—"}
                      </td>
                    ))}
                  </tr>
                </tfoot>
              </table>
            ) : (
              <p className="text-sm text-muted">Aucune ligne renseignée.</p>
            )}
          </div>
        ) : (
          module_ && (
            <div>
              <h2 className="mb-2 font-medium text-foreground">{module_.nom}</h2>
              <table className="w-full text-sm">
                <tbody>
                  {module_.champs.map((champ) => (
                    <tr key={champ.id} className="border-b border-border last:border-0">
                      <td className="py-1.5 text-muted">{champ.label}</td>
                      <td className="py-1.5 text-right font-medium text-foreground">
                        {String(champsValeurs[champ.id] ?? "—")} {champ.unite}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {resultats.length > 0 && (
                <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {resultats.map(({ formule, valeur }) => {
                    const statut = valeur !== undefined ? statutSeuil(valeur, formule.seuil) : null;
                    return (
                      <div
                        key={formule.id}
                        className={cn(
                          "rounded-lg border p-3",
                          statut === "ok" && "border-success/30 bg-success-light",
                          statut === "alerte" && "border-danger/30 bg-danger-light",
                          !statut && "border-transparent bg-surface",
                        )}
                      >
                        <p className="text-xs text-muted">{formule.label}</p>
                        <p className="flex flex-wrap items-center gap-2 text-lg font-semibold text-foreground">
                          {valeur !== undefined && Number.isFinite(valeur)
                            ? valeur.toLocaleString("fr-FR", { maximumFractionDigits: formule.decimales ?? 2 })
                            : "—"}{" "}
                          <span className="text-sm font-normal text-muted">{formule.unite}</span>
                          {statut && <Badge variant={statut === "ok" ? "success" : "danger"}>{statut === "ok" ? "OK" : "Alerte"}</Badge>}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )
        )}

        {materiel.length > 0 && (
          <div>
            <h2 className="mb-2 font-medium text-foreground">Matériel & chiffrage</h2>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-muted">
                  <th className="py-1.5">Désignation</th>
                  <th className="py-1.5 text-right">Qté</th>
                  <th className="py-1.5 text-right">Prix unitaire</th>
                  <th className="py-1.5 text-right">Total</th>
                </tr>
              </thead>
              <tbody>
                {materiel.map((ligne) => (
                  <tr key={ligne.id} className="border-b border-border last:border-0">
                    <td className="py-1.5">
                      {ligne.designation} <span className="text-muted">({ligne.unite})</span>
                    </td>
                    <td className="py-1.5 text-right">{ligne.quantite}</td>
                    <td className="py-1.5 text-right">{formatPrix(ligne.prixUnitaireCents)}</td>
                    <td className="py-1.5 text-right font-medium">{formatPrix(ligne.quantite * ligne.prixUnitaireCents)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={3} className="py-2 text-right font-semibold text-foreground">
                    Total
                  </td>
                  <td className="py-2 text-right font-semibold text-foreground">{formatPrix(totalMateriel)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}

        {donnees.synthese && (
          <div>
            <h2 className="mb-2 font-medium text-foreground">Synthèse</h2>
            <p className="whitespace-pre-wrap text-sm text-muted">{donnees.synthese}</p>
          </div>
        )}

        <p className="border-t border-border pt-4 text-xs text-muted">
          Estimation réalisée par {entreprise.nom}. Les calculs ci-dessus sont des estimations ; un devis détaillé
          sera établi après validation.
        </p>
      </div>
    </div>
  );
}
