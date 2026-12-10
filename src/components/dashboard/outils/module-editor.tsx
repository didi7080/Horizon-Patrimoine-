"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Trash2, Loader2, Save, FlaskConical } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { enregistrerModule } from "@/app/dashboard/outils/actions";
import { evaluerFormule, ErreurFormule, statutSeuil } from "@/lib/calculs/evaluateur";
import type { Champ, Formule, TypeChamp } from "@/lib/calculs/types";

const classeChampSelect =
  "flex h-10 w-full rounded-lg border border-border-strong bg-background px-3 py-2 text-sm text-foreground outline-none focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-brand/20";

function idAleatoire(prefixe: string) {
  return `${prefixe}_${Math.random().toString(36).slice(2, 8)}`;
}

const LIBELLES_TYPE: Record<TypeChamp, string> = {
  nombre: "Nombre",
  texte: "Texte",
  select: "Liste de choix",
  booleen: "Oui / Non",
};

export function ModuleEditor({
  moduleId,
  nomInitial,
  champsInitiaux,
  formulesInitiales,
  repetableInitial = false,
  labelLigneInitial,
}: {
  moduleId: string | null;
  nomInitial: string;
  champsInitiaux: Champ[];
  formulesInitiales: Formule[];
  repetableInitial?: boolean;
  labelLigneInitial?: string | null;
}) {
  const router = useRouter();
  const [nom, setNom] = useState(nomInitial);
  const [champs, setChamps] = useState<Champ[]>(champsInitiaux);
  const [formules, setFormules] = useState<Formule[]>(formulesInitiales);
  const [repetable, setRepetable] = useState(repetableInitial);
  const [labelLigne, setLabelLigne] = useState(labelLigneInitial ?? "");
  const [valeursTest, setValeursTest] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();
  const [erreur, setErreur] = useState<string | null>(null);

  function ajouterChamp() {
    setChamps((c) => [...c, { id: idAleatoire("champ"), label: "", type: "nombre" }]);
  }

  /** Raccourci "enfantin" : une quantité, un prix par unité, et le total se calcule seul — sans écrire de formule. */
  function ajouterLigneTarifee() {
    const idQte = idAleatoire("champ");
    const idPrix = idAleatoire("champ");
    setChamps((c) => [
      ...c,
      { id: idQte, label: "Quantité", type: "nombre" as const },
      { id: idPrix, label: "Prix unitaire", type: "nombre" as const, unite: "€" },
    ]);
    setFormules((f) => [...f, { id: idAleatoire("formule"), label: "Total", expression: `${idQte} * ${idPrix}`, unite: "€" }]);
  }
  function modifierChamp(index: number, patch: Partial<Champ>) {
    setChamps((c) => c.map((champ, i) => (i === index ? { ...champ, ...patch } : champ)));
  }
  function supprimerChamp(index: number) {
    setChamps((c) => c.filter((_, i) => i !== index));
  }

  function ajouterFormule() {
    setFormules((f) => [...f, { id: idAleatoire("formule"), label: "", expression: "" }]);
  }
  function modifierFormule(index: number, patch: Partial<Formule>) {
    setFormules((f) => f.map((formule, i) => (i === index ? { ...formule, ...patch } : formule)));
  }
  function supprimerFormule(index: number) {
    setFormules((f) => f.filter((_, i) => i !== index));
  }

  const portee: Record<string, number> = {};
  for (const champ of champs) {
    if (champ.type === "nombre") {
      const brut = valeursTest[champ.id];
      portee[champ.id] = brut !== undefined && brut !== "" ? Number(brut) : Number(champ.defaut ?? 0);
    }
  }
  const resultatsTest: { formule: Formule; valeur?: number; erreur?: string }[] = [];
  for (const formule of formules) {
    if (!formule.expression.trim()) continue;
    try {
      const valeur = evaluerFormule(formule.expression, portee);
      resultatsTest.push({ formule, valeur });
      portee[formule.id] = valeur;
    } catch (err) {
      resultatsTest.push({ formule, erreur: err instanceof ErreurFormule ? err.message : "Erreur" });
    }
  }

  function enregistrer() {
    setErreur(null);
    if (!nom.trim()) {
      setErreur("Le nom du modèle est requis.");
      return;
    }
    for (const champ of champs) {
      if (!champ.id.trim() || !champ.label.trim()) {
        setErreur("Chaque champ doit avoir un identifiant et un libellé.");
        return;
      }
    }
    for (const formule of formules) {
      if (!formule.id.trim() || !formule.label.trim() || !formule.expression.trim()) {
        setErreur("Chaque formule doit avoir un identifiant, un libellé et une expression.");
        return;
      }
    }
    const formData = new FormData();
    if (moduleId) formData.set("id", moduleId);
    formData.set("nom", nom);
    formData.set("champs", JSON.stringify(champs));
    formData.set("formules", JSON.stringify(formules));
    if (repetable) formData.set("repetable", "on");
    formData.set("labelLigne", labelLigne);
    startTransition(async () => {
      const resultat = await enregistrerModule(formData);
      if (!resultat.ok) {
        setErreur(resultat.erreur);
        return;
      }
      toast.success("Modèle enregistré");
      if (!moduleId) router.replace(`/dashboard/outils/modules/${resultat.id}`);
    });
  }

  return (
    <div className="space-y-6">
      <Card className="space-y-3 p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-brand">Étape 1</p>
        <Label htmlFor="nom-module">Nom du modèle</Label>
        <Input
          id="nom-module"
          value={nom}
          onChange={(e) => setNom(e.target.value)}
          placeholder="Ex. Dosage béton, Métré carrelage..."
        />
        <p className="text-sm text-muted">Un nom pour le retrouver facilement — vous pourrez toujours le modifier plus tard.</p>
      </Card>

      <Card className="space-y-3 border-brand/30 bg-brand-light/40 p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-brand">Étape 2 — le plus simple pour commencer</p>
        <div>
          <h2 className="font-medium text-foreground">Ajouter un prix à l&apos;unité</h2>
          <p className="text-sm text-muted">
            Une quantité, un prix pour chaque unité, et le total se calcule automatiquement — pas besoin
            d&apos;écrire de formule. Par exemple : vous facturez 2 € le m² de peinture ? Une ligne « Surface »
            et une ligne « Prix au m² » suffisent, le total se met à jour tout seul.
          </p>
        </div>
        <Button type="button" onClick={ajouterLigneTarifee}>
          <Plus className="size-4" /> Ajouter un prix à l&apos;unité
        </Button>
      </Card>

      <Card className="space-y-3 p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-brand">Étape 3</p>
        <label className="flex items-start gap-2.5">
          <input
            type="checkbox"
            checked={repetable}
            onChange={(e) => setRepetable(e.target.checked)}
            className="mt-1 size-4 shrink-0 rounded border-border-strong accent-brand"
          />
          <span>
            <span className="block font-medium text-foreground">Répéter ce modèle plusieurs fois par étude</span>
            <span className="block text-sm text-muted">
              Vous calculez un seul total pour toute l&apos;étude (ex. un devis de peinture pour toute la
              maison) ? Laissez décoché. Vous refaites le même calcul plusieurs fois (ex. une pièce après
              l&apos;autre, une fenêtre après l&apos;autre) ? Cochez : l&apos;étude affichera un tableau avec
              une ligne par élément et un total automatique.
            </span>
          </span>
        </label>
        {repetable && (
          <div className="space-y-1.5 pl-6">
            <Label htmlFor="label-ligne">Nom d&apos;une ligne</Label>
            <Input
              id="label-ligne"
              value={labelLigne}
              onChange={(e) => setLabelLigne(e.target.value)}
              placeholder="Ex. Pièce, Section, Fenêtre, Zone..."
            />
          </div>
        )}
      </Card>

      <Card className="space-y-4 p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-brand">Étape 4 — si besoin d&apos;aller plus loin</p>
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-medium text-foreground">Champs à saisir</h2>
            <p className="text-sm text-muted">
              Les informations que vous (ou votre salarié) renseignez sur le terrain, à combiner vous-même dans
              une formule ci-dessous. L&apos;<span className="font-medium text-foreground">identifiant</span> ne
              sert qu&apos;à écrire vos formules (ex. « longueur ») ; c&apos;est le{" "}
              <span className="font-medium text-foreground">libellé</span> que vous verrez affiché.
            </p>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={ajouterChamp}>
            <Plus className="size-3.5" /> Ajouter un champ
          </Button>
        </div>

        {champs.length === 0 && (
          <p className="text-sm text-muted">
            Aucun champ pour le moment — inutile d&apos;en ajouter si l&apos;étape 2 ci-dessus vous suffit déjà.
          </p>
        )}

        <div className="space-y-3">
          {champs.map((champ, index) => (
            <div key={index} className="grid grid-cols-1 gap-2 rounded-lg border border-border p-3 sm:grid-cols-12 sm:items-start sm:gap-3">
              <div className="sm:col-span-3">
                <Label className="text-xs text-muted">Identifiant (sans espace)</Label>
                <Input
                  value={champ.id}
                  onChange={(e) => modifierChamp(index, { id: e.target.value.replace(/\s+/g, "_") })}
                  className="font-mono text-xs"
                />
              </div>
              <div className="sm:col-span-4">
                <Label className="text-xs text-muted">Libellé affiché</Label>
                <Input value={champ.label} onChange={(e) => modifierChamp(index, { label: e.target.value })} />
              </div>
              <div className="sm:col-span-2">
                <Label className="text-xs text-muted">Type</Label>
                <select
                  className={classeChampSelect}
                  value={champ.type}
                  onChange={(e) => modifierChamp(index, { type: e.target.value as TypeChamp })}
                >
                  {Object.entries(LIBELLES_TYPE).map(([valeur, libelle]) => (
                    <option key={valeur} value={valeur}>
                      {libelle}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <Label className="text-xs text-muted">Unité</Label>
                <Input value={champ.unite ?? ""} onChange={(e) => modifierChamp(index, { unite: e.target.value })} placeholder="m², kg..." />
              </div>
              <div className="flex items-end justify-end sm:col-span-1">
                <Button type="button" variant="ghost" size="sm" onClick={() => supprimerChamp(index)}>
                  <Trash2 className="size-4 text-destructive" />
                </Button>
              </div>
              {champ.type === "nombre" && (
                <div className="sm:col-span-3">
                  <Label className="text-xs text-muted">Valeur par défaut</Label>
                  <Input
                    type="number"
                    value={champ.defaut === undefined ? "" : String(champ.defaut)}
                    onChange={(e) => modifierChamp(index, { defaut: e.target.value === "" ? undefined : Number(e.target.value) })}
                  />
                </div>
              )}
              <div className="sm:col-span-9">
                <Label className="text-xs text-muted">Aide (optionnel)</Label>
                <Input value={champ.aide ?? ""} onChange={(e) => modifierChamp(index, { aide: e.target.value })} placeholder="Explication, valeurs usuelles..." />
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Card className="space-y-4 p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-brand">Étape 5 — pour les calculs sur mesure</p>
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-medium text-foreground">Vos formules</h2>
            <p className="text-sm text-muted">
              Utilisez les identifiants des champs ci-dessus. Ex. : <code className="font-mono">longueur * largeur</code> pour
              une surface, ou <code className="font-mono">(longueur + largeur) * 2</code> pour un périmètre. Opérateurs :
              + − × (*) ÷ (/) puissance (^) et parenthèses. Fonctions : min, max, round, abs, sqrt, pow, floor, ceil.
            </p>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={ajouterFormule}>
            <Plus className="size-3.5" /> Ajouter une formule
          </Button>
        </div>

        {formules.length === 0 && (
          <p className="text-sm text-muted">
            Aucune formule pour le moment — inutile d&apos;en écrire si l&apos;étape 2 ci-dessus vous suffit déjà.
          </p>
        )}

        <div className="space-y-3">
          {formules.map((formule, index) => {
            const resultat = resultatsTest.find((r) => r.formule === formule);
            return (
              <div key={index} className="grid grid-cols-1 gap-2 rounded-lg border border-border p-3 sm:grid-cols-12 sm:items-start sm:gap-3">
                <div className="sm:col-span-3">
                  <Label className="text-xs text-muted">Identifiant</Label>
                  <Input
                    value={formule.id}
                    onChange={(e) => modifierFormule(index, { id: e.target.value.replace(/\s+/g, "_") })}
                    className="font-mono text-xs"
                  />
                </div>
                <div className="sm:col-span-3">
                  <Label className="text-xs text-muted">Libellé affiché</Label>
                  <Input value={formule.label} onChange={(e) => modifierFormule(index, { label: e.target.value })} />
                </div>
                <div className="sm:col-span-4">
                  <Label className="text-xs text-muted">Expression</Label>
                  <Input
                    value={formule.expression}
                    onChange={(e) => modifierFormule(index, { expression: e.target.value })}
                    className="font-mono text-xs"
                    placeholder="longueur * largeur"
                  />
                </div>
                <div className="sm:col-span-1">
                  <Label className="text-xs text-muted">Unité</Label>
                  <Input value={formule.unite ?? ""} onChange={(e) => modifierFormule(index, { unite: e.target.value })} />
                </div>
                <div className="flex items-end justify-end sm:col-span-1">
                  <Button type="button" variant="ghost" size="sm" onClick={() => supprimerFormule(index)}>
                    <Trash2 className="size-4 text-destructive" />
                  </Button>
                </div>
                <div className="flex flex-wrap items-end gap-2 sm:col-span-6">
                  <div className="flex-1">
                    <Label className="text-xs text-muted">Seuil de validation (optionnel)</Label>
                    <select
                      className={classeChampSelect}
                      value={formule.seuil?.sens ?? "aucun"}
                      onChange={(e) => {
                        const sens = e.target.value;
                        if (sens !== "min" && sens !== "max") {
                          modifierFormule(index, { seuil: undefined });
                        } else {
                          modifierFormule(index, { seuil: { sens, valeur: formule.seuil?.valeur ?? 0 } });
                        }
                      }}
                    >
                      <option value="aucun">Aucun</option>
                      <option value="min">Minimum (doit être ≥)</option>
                      <option value="max">Maximum (doit être ≤)</option>
                    </select>
                  </div>
                  {formule.seuil && (
                    <div className="flex-1">
                      <Label className="text-xs text-muted">Valeur du seuil</Label>
                      <Input
                        type="number"
                        value={formule.seuil.valeur}
                        onChange={(e) => modifierFormule(index, { seuil: { sens: formule.seuil!.sens, valeur: Number(e.target.value) } })}
                      />
                    </div>
                  )}
                </div>
                <div className="sm:col-span-12">
                  {resultat?.erreur ? (
                    <p className="text-xs text-destructive">{resultat.erreur}</p>
                  ) : resultat?.valeur !== undefined ? (
                    <p className="flex flex-wrap items-center gap-2 text-xs text-muted">
                      Résultat avec les valeurs de test : <span className="font-medium text-foreground">{arrondir(resultat.valeur, formule.decimales)}</span>{" "}
                      {formule.unite}
                      {(() => {
                        const statut = statutSeuil(resultat.valeur, formule.seuil);
                        if (!statut) return null;
                        return <Badge variant={statut === "ok" ? "success" : "danger"}>{statut === "ok" ? "OK" : "Alerte"}</Badge>;
                      })()}
                    </p>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      {champs.some((c) => c.type === "nombre") && (
        <Card className="space-y-3 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-brand">Étape 6 — vérifiez avant d&apos;enregistrer</p>
          <div className="flex items-center gap-2">
            <FlaskConical className="size-4 text-brand" />
            <h2 className="font-medium text-foreground">Tester avec des valeurs</h2>
          </div>
          <p className="text-sm text-muted">Essayez quelques chiffres pour vérifier que le résultat correspond bien à ce que vous attendez.</p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {champs
              .filter((c) => c.type === "nombre")
              .map((champ) => (
                <div key={champ.id}>
                  <Label className="text-xs text-muted">{champ.label || champ.id}</Label>
                  <Input
                    type="number"
                    value={valeursTest[champ.id] ?? (champ.defaut !== undefined ? String(champ.defaut) : "")}
                    onChange={(e) => setValeursTest((v) => ({ ...v, [champ.id]: e.target.value }))}
                  />
                </div>
              ))}
          </div>
        </Card>
      )}

      {erreur && <p className="text-sm text-destructive">{erreur}</p>}

      <div className="space-y-2">
        <Button type="button" onClick={enregistrer} disabled={pending} className={cn(pending && "opacity-80")}>
          {pending ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
          Enregistrer le modèle
        </Button>
        <p className="text-xs text-muted">Pas de risque à se tromper : vous pourrez toujours revenir modifier ce modèle plus tard.</p>
      </div>
    </div>
  );
}

function arrondir(valeur: number, decimales?: number): string {
  if (!Number.isFinite(valeur)) return "—";
  return valeur.toLocaleString("fr-FR", { maximumFractionDigits: decimales ?? 2 });
}
