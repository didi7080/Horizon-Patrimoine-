"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle, Check, Loader2, Plus, Save, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { formatPrix, cn } from "@/lib/utils";
import { evaluerFormule, ErreurFormule, statutSeuil } from "@/lib/calculs/evaluateur";
import { enregistrerDonneesEtude, changerStatutEtude } from "@/app/dashboard/outils/actions";
import type { Champ, Formule, LigneEtude, LigneMateriel } from "@/lib/calculs/types";

const classeSelect =
  "flex h-10 w-full rounded-lg border border-border-strong bg-background px-3 py-2 text-sm text-foreground outline-none focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-brand/20";

function idAleatoire() {
  return `ligne_${Math.random().toString(36).slice(2, 8)}`;
}

type ResultatFormule = { formule: Formule; valeur?: number; erreur?: string };

/** Évalue toutes les formules d'un module pour une série de valeurs de champs donnée (une étude à saisie unique, ou une ligne d'une étude répétable). */
function evaluerPourScope(moduleChamps: Champ[], moduleFormules: Formule[], valeurs: Record<string, string>): ResultatFormule[] {
  const portee: Record<string, number> = {};
  for (const champ of moduleChamps) {
    if (champ.type === "nombre") {
      portee[champ.id] = valeurs[champ.id] !== undefined && valeurs[champ.id] !== "" ? Number(valeurs[champ.id]) : Number(champ.defaut ?? 0);
    }
  }
  const resultats: ResultatFormule[] = [];
  for (const formule of moduleFormules) {
    try {
      const valeur = evaluerFormule(formule.expression, portee);
      resultats.push({ formule, valeur });
      portee[formule.id] = valeur;
    } catch (err) {
      resultats.push({ formule, erreur: err instanceof ErreurFormule ? err.message : "Erreur" });
    }
  }
  return resultats;
}

/** Une cellule de saisie compacte pour un champ du module, dans une ligne du tableau répétable. */
function CelluleChamp({ champ, valeur, onChange }: { champ: Champ; valeur: string; onChange: (valeur: string) => void }) {
  if (champ.type === "select" && champ.options) {
    return (
      <select className={classeSelect} value={valeur} onChange={(e) => onChange(e.target.value)}>
        <option value="">—</option>
        {champ.options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    );
  }
  if (champ.type === "booleen") {
    return (
      <select className={classeSelect} value={valeur || "false"} onChange={(e) => onChange(e.target.value)}>
        <option value="false">Non</option>
        <option value="true">Oui</option>
      </select>
    );
  }
  return (
    <Input type={champ.type === "nombre" ? "number" : "text"} value={valeur} onChange={(e) => onChange(e.target.value)} className="min-w-24" />
  );
}

type LigneEditee = { id: string; nom: string; valeurs: Record<string, string> };

function versLigneEditee(ligne: LigneEtude): LigneEditee {
  return { id: ligne.id, nom: ligne.nom, valeurs: Object.fromEntries(Object.entries(ligne.champs).map(([k, v]) => [k, String(v)])) };
}

export function EtudeEditeur({
  etudeId,
  statutInitial,
  moduleChamps,
  moduleFormules,
  moduleNom,
  moduleRepetable,
  moduleLabelLigne,
  valeursInitiales,
  lignesInitiales,
  materielInitial,
  syntheseInitiale,
  catalogue,
}: {
  etudeId: string;
  statutInitial: "brouillon" | "termine" | string;
  moduleChamps: Champ[];
  moduleFormules: Formule[];
  moduleNom: string | null;
  moduleRepetable: boolean;
  moduleLabelLigne: string | null;
  valeursInitiales: Record<string, string | number | boolean>;
  lignesInitiales: LigneEtude[];
  materielInitial: LigneMateriel[];
  syntheseInitiale: string;
  catalogue: { id: string; designation: string; unite: string; prix_achat_cents: number | null; coefficient: number }[];
}) {
  const router = useRouter();
  const [valeurs, setValeurs] = useState<Record<string, string>>(
    Object.fromEntries(Object.entries(valeursInitiales).map(([k, v]) => [k, String(v)])),
  );
  const [lignes, setLignes] = useState<LigneEditee[]>(lignesInitiales.map(versLigneEditee));
  const [materiel, setMateriel] = useState<LigneMateriel[]>(materielInitial);
  const [synthese, setSynthese] = useState(syntheseInitiale);
  const [statut, setStatut] = useState(statutInitial);
  const [pending, startTransition] = useTransition();
  const [pendingStatut, startTransitionStatut] = useTransition();
  const [erreur, setErreur] = useState<string | null>(null);
  const [modifie, setModifie] = useState(false);
  const premierRendu = useRef(true);

  const nomLigne = moduleLabelLigne?.trim() || "Ligne";

  const resultats = useMemo(() => evaluerPourScope(moduleChamps, moduleFormules, valeurs), [moduleChamps, moduleFormules, valeurs]);

  const resultatsParLigne = useMemo(
    () => lignes.map((ligne) => evaluerPourScope(moduleChamps, moduleFormules, ligne.valeurs)),
    [lignes, moduleChamps, moduleFormules],
  );
  const totauxFormules = useMemo(
    () =>
      moduleFormules.map((formule, indexFormule) => {
        const valeursLignes = resultatsParLigne.map((r) => r[indexFormule]?.valeur).filter((v): v is number => v !== undefined && Number.isFinite(v));
        return { formule, total: valeursLignes.length > 0 ? valeursLignes.reduce((a, b) => a + b, 0) : undefined };
      }),
    [resultatsParLigne, moduleFormules],
  );

  const totalMateriel = useMemo(
    () => materiel.reduce((somme, ligne) => somme + ligne.quantite * ligne.prixUnitaireCents, 0),
    [materiel],
  );

  function ajouterLigneEtude() {
    setLignes((ls) => [...ls, { id: idAleatoire(), nom: `${nomLigne} ${ls.length + 1}`, valeurs: {} }]);
  }
  function modifierNomLigne(index: number, nom: string) {
    setLignes((ls) => ls.map((l, i) => (i === index ? { ...l, nom } : l)));
  }
  function modifierValeurLigne(index: number, champId: string, valeur: string) {
    setLignes((ls) => ls.map((l, i) => (i === index ? { ...l, valeurs: { ...l.valeurs, [champId]: valeur } } : l)));
  }
  function supprimerLigneEtude(index: number) {
    setLignes((ls) => ls.filter((_, i) => i !== index));
  }

  function ajouterLigne() {
    setMateriel((m) => [...m, { id: idAleatoire(), designation: "", unite: "u", quantite: 1, prixUnitaireCents: 0 }]);
  }
  function ajouterDepuisCatalogue(articleId: string) {
    const article = catalogue.find((a) => a.id === articleId);
    if (!article) return;
    const prixVenteCents = Math.round((article.prix_achat_cents ?? 0) * article.coefficient);
    setMateriel((m) => [
      ...m,
      { id: idAleatoire(), designation: article.designation, unite: article.unite, quantite: 1, prixUnitaireCents: prixVenteCents },
    ]);
  }
  function modifierLigne(index: number, patch: Partial<LigneMateriel>) {
    setMateriel((m) => m.map((ligne, i) => (i === index ? { ...ligne, ...patch } : ligne)));
  }
  function supprimerLigne(index: number) {
    setMateriel((m) => m.filter((_, i) => i !== index));
  }

  function sauvegarder(silencieux: boolean) {
    setErreur(null);
    let champsAEnregistrer: Record<string, string | number | boolean> | undefined;
    let lignesAEnregistrer: LigneEtude[] | undefined;
    if (moduleRepetable) {
      lignesAEnregistrer = lignes.map((ligne) => {
        const champsLigne: Record<string, string | number | boolean> = {};
        for (const champ of moduleChamps) {
          const brut = ligne.valeurs[champ.id];
          if (brut === undefined) continue;
          champsLigne[champ.id] = champ.type === "nombre" ? Number(brut) : brut;
        }
        return { id: ligne.id, nom: ligne.nom, champs: champsLigne };
      });
    } else {
      champsAEnregistrer = {};
      for (const champ of moduleChamps) {
        const brut = valeurs[champ.id];
        if (brut === undefined) continue;
        champsAEnregistrer[champ.id] = champ.type === "nombre" ? Number(brut) : brut;
      }
    }
    startTransition(async () => {
      const resultat = await enregistrerDonneesEtude(etudeId, {
        champs: champsAEnregistrer,
        lignes: lignesAEnregistrer,
        materiel,
        synthese,
      });
      if (!resultat.ok) {
        setErreur(resultat.erreur);
        return;
      }
      setModifie(false);
      if (!silencieux) {
        toast.success("Étude enregistrée");
        router.refresh();
      }
    });
  }

  // Enregistrement automatique : dès qu'un champ change, on attend une courte pause
  // dans la saisie avant de sauvegarder en silence, pour ne pas dépendre d'un clic
  // en bas de page qu'on peut oublier (coupure réseau, appel client, etc. sur chantier).
  useEffect(() => {
    if (premierRendu.current) {
      premierRendu.current = false;
      return;
    }
    setModifie(true);
  }, [valeurs, lignes, materiel, synthese]);

  useEffect(() => {
    if (!modifie) return;
    const minuteur = setTimeout(() => sauvegarder(true), 1500);
    return () => clearTimeout(minuteur);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modifie, valeurs, lignes, materiel, synthese]);

  function basculerStatut() {
    const nouveauStatut = statut === "termine" ? "brouillon" : "termine";
    startTransitionStatut(async () => {
      const resultat = await changerStatutEtude(etudeId, nouveauStatut);
      if (!resultat.ok) {
        toast.error(resultat.erreur);
        return;
      }
      setStatut(nouveauStatut);
      toast.success(nouveauStatut === "termine" ? "Étude marquée comme terminée" : "Étude repassée en brouillon");
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Badge variant={statut === "termine" ? "success" : "neutral"}>
            {statut === "termine" ? "Terminée" : "Brouillon"}
          </Badge>
          <span className="flex items-center gap-1 text-xs text-muted">
            {pending ? (
              <>
                <Loader2 className="size-3 animate-spin" /> Enregistrement…
              </>
            ) : modifie ? (
              "Modifications non enregistrées…"
            ) : (
              <>
                <Check className="size-3 text-success" /> Enregistré
              </>
            )}
          </span>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={basculerStatut} disabled={pendingStatut}>
          {pendingStatut && <Loader2 className="size-3.5 animate-spin" />}
          {statut === "termine" ? "Repasser en brouillon" : "Marquer comme terminée"}
        </Button>
      </div>

      {moduleChamps.length > 0 && moduleRepetable ? (
        <Card className="space-y-4 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-medium text-foreground">{moduleNom}</h2>
            <Button type="button" variant="outline" size="sm" onClick={ajouterLigneEtude}>
              <Plus className="size-3.5" /> Ajouter {moduleLabelLigne?.trim() ? `: ${moduleLabelLigne}` : "une ligne"}
            </Button>
          </div>

          {lignes.length > 0 ? (
            <>
            <div className="hidden overflow-x-auto sm:block">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-muted">
                    <th className="py-1.5 pr-2">{nomLigne}</th>
                    {moduleChamps.map((champ) => (
                      <th key={champ.id} className="py-1.5 pr-2" title={champ.aide || undefined}>
                        {champ.label} {champ.unite && <span className="font-normal">({champ.unite})</span>}
                      </th>
                    ))}
                    {moduleFormules.map((formule) => (
                      <th key={formule.id} className="py-1.5 pr-2 text-right">
                        {formule.label} {formule.unite && <span className="font-normal">({formule.unite})</span>}
                      </th>
                    ))}
                    <th className="py-1.5" />
                  </tr>
                </thead>
                <tbody>
                  {lignes.map((ligne, index) => {
                    const resultatsLigne = resultatsParLigne[index] ?? [];
                    return (
                      <tr key={ligne.id} className="border-b border-border last:border-0">
                        <td className="py-1.5 pr-2">
                          <Input value={ligne.nom} onChange={(e) => modifierNomLigne(index, e.target.value)} className="min-w-28" />
                        </td>
                        {moduleChamps.map((champ) => (
                          <td key={champ.id} className="py-1.5 pr-2">
                            <CelluleChamp
                              champ={champ}
                              valeur={ligne.valeurs[champ.id] ?? (champ.defaut !== undefined ? String(champ.defaut) : "")}
                              onChange={(valeur) => modifierValeurLigne(index, champ.id, valeur)}
                            />
                          </td>
                        ))}
                        {moduleFormules.map((formule, indexFormule) => {
                          const resultat = resultatsLigne[indexFormule];
                          const statutFormule = resultat?.valeur !== undefined ? statutSeuil(resultat.valeur, formule.seuil) : null;
                          return (
                            <td key={formule.id} className="py-1.5 pr-2 text-right">
                              {resultat?.erreur ? (
                                <span className="text-xs text-destructive">{resultat.erreur}</span>
                              ) : (
                                <span
                                  className={cn(
                                    "inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-medium text-foreground",
                                    statutFormule === "ok" && "bg-success-light text-success",
                                    statutFormule === "alerte" && "bg-danger-light text-danger",
                                  )}
                                >
                                  {statutFormule === "alerte" && <AlertTriangle className="size-3" />}
                                  {resultat?.valeur !== undefined && Number.isFinite(resultat.valeur)
                                    ? resultat.valeur.toLocaleString("fr-FR", { maximumFractionDigits: formule.decimales ?? 2 })
                                    : "—"}
                                </span>
                              )}
                            </td>
                          );
                        })}
                        <td className="py-1.5 text-right">
                          <Button type="button" variant="ghost" size="sm" onClick={() => supprimerLigneEtude(index)}>
                            <Trash2 className="size-4 text-destructive" />
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={1 + moduleChamps.length} className="py-2 text-right font-semibold text-foreground">
                      Total
                    </td>
                    {totauxFormules.map(({ formule, total }) => (
                      <td key={formule.id} className="py-2 pr-2 text-right font-semibold text-foreground">
                        {total !== undefined ? total.toLocaleString("fr-FR", { maximumFractionDigits: formule.decimales ?? 2 }) : "—"}
                      </td>
                    ))}
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>

            <div className="space-y-3 sm:hidden">
              {lignes.map((ligne, index) => {
                const resultatsLigne = resultatsParLigne[index] ?? [];
                return (
                  <div key={ligne.id} className="space-y-3 rounded-lg border border-border p-3">
                    <div className="flex items-center gap-2">
                      <Input value={ligne.nom} onChange={(e) => modifierNomLigne(index, e.target.value)} className="flex-1" />
                      <Button type="button" variant="ghost" size="sm" onClick={() => supprimerLigneEtude(index)}>
                        <Trash2 className="size-4 text-destructive" />
                      </Button>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      {moduleChamps.map((champ) => (
                        <div key={champ.id} className="space-y-1">
                          <Label className="text-xs text-muted">
                            {champ.label} {champ.unite && <span>({champ.unite})</span>}
                          </Label>
                          <CelluleChamp
                            champ={champ}
                            valeur={ligne.valeurs[champ.id] ?? (champ.defaut !== undefined ? String(champ.defaut) : "")}
                            onChange={(valeur) => modifierValeurLigne(index, champ.id, valeur)}
                          />
                        </div>
                      ))}
                    </div>
                    {resultatsLigne.length > 0 && (
                      <div className="flex flex-wrap gap-2 border-t border-border pt-3">
                        {resultatsLigne.map((resultat, indexFormule) => {
                          const formule = moduleFormules[indexFormule];
                          const statutFormule = resultat?.valeur !== undefined ? statutSeuil(resultat.valeur, formule.seuil) : null;
                          return (
                            <span
                              key={formule.id}
                              className={cn(
                                "inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs",
                                statutFormule === "ok" && "bg-success-light text-success",
                                statutFormule === "alerte" && "bg-danger-light text-danger",
                                !statutFormule && "bg-surface text-foreground",
                              )}
                            >
                              {statutFormule === "alerte" && <AlertTriangle className="size-3" />}
                              <span>{formule.label} :</span>
                              <span className="font-medium">
                                {resultat?.erreur
                                  ? resultat.erreur
                                  : resultat?.valeur !== undefined && Number.isFinite(resultat.valeur)
                                    ? resultat.valeur.toLocaleString("fr-FR", { maximumFractionDigits: formule.decimales ?? 2 })
                                    : "—"}
                              </span>
                              {formule.unite && !resultat?.erreur && <span>{formule.unite}</span>}
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
              {totauxFormules.some((t) => t.total !== undefined) && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface p-3 text-sm">
                  <span className="font-semibold text-foreground">Total</span>
                  <div className="flex flex-wrap gap-x-3 gap-y-1">
                    {totauxFormules.map(({ formule, total }) => (
                      <span key={formule.id} className="font-medium text-foreground">
                        {formule.label} :{" "}
                        {total !== undefined ? total.toLocaleString("fr-FR", { maximumFractionDigits: formule.decimales ?? 2 }) : "—"}{" "}
                        <span className="font-normal text-muted">{formule.unite}</span>
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
            </>
          ) : (
            <p className="text-sm text-muted">
              Aucune ligne pour le moment. Cliquez sur « Ajouter » ci-dessus pour commencer — vous pourrez en
              ajouter autant que nécessaire, et en supprimer à tout moment.
            </p>
          )}
        </Card>
      ) : moduleChamps.length > 0 ? (
        <Card className="space-y-4 p-4">
          <h2 className="font-medium text-foreground">{moduleNom}</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {moduleChamps.map((champ) => (
              <div key={champ.id} className="space-y-1.5">
                <Label htmlFor={`champ-${champ.id}`}>
                  {champ.label} {champ.unite && <span className="text-muted">({champ.unite})</span>}
                </Label>
                {champ.type === "select" && champ.options ? (
                  <select
                    id={`champ-${champ.id}`}
                    className={classeSelect}
                    value={valeurs[champ.id] ?? ""}
                    onChange={(e) => setValeurs((v) => ({ ...v, [champ.id]: e.target.value }))}
                  >
                    <option value="">—</option>
                    {champ.options.map((o) => (
                      <option key={o} value={o}>
                        {o}
                      </option>
                    ))}
                  </select>
                ) : champ.type === "booleen" ? (
                  <select
                    id={`champ-${champ.id}`}
                    className={classeSelect}
                    value={valeurs[champ.id] ?? "false"}
                    onChange={(e) => setValeurs((v) => ({ ...v, [champ.id]: e.target.value }))}
                  >
                    <option value="false">Non</option>
                    <option value="true">Oui</option>
                  </select>
                ) : (
                  <Input
                    id={`champ-${champ.id}`}
                    type={champ.type === "nombre" ? "number" : "text"}
                    value={valeurs[champ.id] ?? (champ.defaut !== undefined ? String(champ.defaut) : "")}
                    onChange={(e) => setValeurs((v) => ({ ...v, [champ.id]: e.target.value }))}
                  />
                )}
                {champ.aide && <p className="text-xs text-muted">{champ.aide}</p>}
              </div>
            ))}
          </div>

          {resultats.length > 0 && (
            <div className="grid grid-cols-1 gap-3 border-t border-border pt-4 sm:grid-cols-3">
              {resultats.map(({ formule, valeur, erreur: erreurFormule }) => {
                const statutFormule = valeur !== undefined ? statutSeuil(valeur, formule.seuil) : null;
                return (
                  <div
                    key={formule.id}
                    className={cn(
                      "rounded-lg border p-3",
                      statutFormule === "ok" && "border-success/30 bg-success-light",
                      statutFormule === "alerte" && "border-danger/30 bg-danger-light",
                      !statutFormule && "border-transparent bg-surface",
                    )}
                  >
                    <p className="text-xs text-muted">{formule.label}</p>
                    {erreurFormule ? (
                      <p className="text-sm text-destructive">{erreurFormule}</p>
                    ) : (
                      <p className="flex flex-wrap items-center gap-2 text-lg font-semibold text-foreground">
                        {valeur !== undefined && Number.isFinite(valeur)
                          ? valeur.toLocaleString("fr-FR", { maximumFractionDigits: formule.decimales ?? 2 })
                          : "—"}{" "}
                        <span className="text-sm font-normal text-muted">{formule.unite}</span>
                        {statutFormule && <Badge variant={statutFormule === "ok" ? "success" : "danger"}>{statutFormule === "ok" ? "OK" : "Alerte"}</Badge>}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      ) : (
        <Card className="p-6 text-sm text-muted">
          Cette étude n’a pas de modèle de calcul associé. Vous pouvez tout de même utiliser le catalogue
          matériel et la synthèse ci-dessous.
        </Card>
      )}

      <Card className="space-y-4 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-medium text-foreground">Matériel & chiffrage</h2>
          <div className="flex items-center gap-2">
            {catalogue.length > 0 && (
              <select
                className={classeSelect}
                defaultValue=""
                onChange={(e) => {
                  if (e.target.value) ajouterDepuisCatalogue(e.target.value);
                  e.target.value = "";
                }}
              >
                <option value="">Ajouter depuis le catalogue...</option>
                {catalogue.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.designation}
                  </option>
                ))}
              </select>
            )}
            <Button type="button" variant="outline" size="sm" onClick={ajouterLigne}>
              <Plus className="size-3.5" /> Ligne libre
            </Button>
          </div>
        </div>

        {materiel.length > 0 ? (
          <div className="space-y-2">
            {materiel.map((ligne, index) => (
              <div key={ligne.id} className="grid grid-cols-1 gap-2 rounded-lg border border-border p-3 sm:grid-cols-12 sm:items-center">
                <div className="sm:col-span-5">
                  <Input
                    value={ligne.designation}
                    onChange={(e) => modifierLigne(index, { designation: e.target.value })}
                    placeholder="Désignation"
                  />
                </div>
                <div className="sm:col-span-2">
                  <Input value={ligne.unite} onChange={(e) => modifierLigne(index, { unite: e.target.value })} placeholder="Unité" />
                </div>
                <div className="sm:col-span-2">
                  <Input
                    type="number"
                    value={ligne.quantite}
                    onChange={(e) => modifierLigne(index, { quantite: Number(e.target.value) })}
                    placeholder="Qté"
                  />
                </div>
                <div className="sm:col-span-2">
                  <Input
                    type="number"
                    step="0.01"
                    value={(ligne.prixUnitaireCents / 100).toFixed(2)}
                    onChange={(e) => modifierLigne(index, { prixUnitaireCents: Math.round(Number(e.target.value) * 100) })}
                    placeholder="Prix unitaire €"
                  />
                </div>
                <div className="flex items-center justify-end gap-2 sm:col-span-1">
                  <Button type="button" variant="ghost" size="sm" onClick={() => supprimerLigne(index)}>
                    <Trash2 className="size-4 text-destructive" />
                  </Button>
                </div>
              </div>
            ))}
            <div className="flex justify-end pt-2">
              <p className="text-base font-semibold text-foreground">Total : {formatPrix(totalMateriel)}</p>
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted">Aucune ligne pour le moment.</p>
        )}
      </Card>

      <Card className="space-y-3 p-4">
        <Label htmlFor="synthese">Synthèse / notes pour le client</Label>
        <Textarea
          id="synthese"
          value={synthese}
          onChange={(e) => setSynthese(e.target.value)}
          rows={5}
          placeholder="Résumé des travaux, recommandations, conditions..."
        />
      </Card>

      {erreur && <p className="text-sm text-destructive">{erreur}</p>}

      <Button type="button" onClick={() => sauvegarder(false)} disabled={pending}>
        {pending ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
        Enregistrer l’étude
      </Button>
    </div>
  );
}
