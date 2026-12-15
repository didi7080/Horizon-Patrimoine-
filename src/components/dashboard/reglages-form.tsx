"use client";

import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Separator } from "@/components/ui/separator";
import { mettreAJourReglages } from "@/app/dashboard/actions";
import type { Tables } from "@/lib/types/database";

const COULEURS = ["#2563eb", "#1d6f5c", "#db2777", "#f59e0b", "#7c3aed", "#dc2626"];

function Interrupteur({
  name,
  label,
  description,
  defaultChecked,
}: {
  name: string;
  label: string;
  description: string;
  defaultChecked: boolean;
}) {
  const [checked, setChecked] = useState(defaultChecked);
  return (
    <label className="flex items-start justify-between gap-4 py-3">
      <span>
        <span className="block text-sm font-medium text-foreground">{label}</span>
        <span className="block text-sm text-muted">{description}</span>
      </span>
      <span className="relative inline-flex shrink-0 items-center">
        <input
          type="checkbox"
          name={name}
          checked={checked}
          onChange={(e) => setChecked(e.target.checked)}
          className="peer sr-only"
        />
        <span
          onClick={() => setChecked((c) => !c)}
          className="h-6 w-11 cursor-pointer rounded-full bg-border-strong transition-colors peer-checked:bg-brand"
        />
        <span
          onClick={() => setChecked((c) => !c)}
          className="pointer-events-none absolute left-0.5 top-0.5 size-5 cursor-pointer rounded-full bg-white shadow transition-transform peer-checked:translate-x-5"
        />
      </span>
    </label>
  );
}

export function ReglagesForm({ entreprise }: { entreprise: Tables<"entreprises"> }) {
  const [couleur, setCouleur] = useState(entreprise.couleur);
  const [pending, startTransition] = useTransition();

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    formData.set("couleur", couleur);
    startTransition(async () => {
      const resultat = await mettreAJourReglages(formData);
      if (!resultat.ok) {
        toast.error(resultat.erreur);
        return;
      }
      toast.success("Réglages enregistrés");
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-8">
      <section className="space-y-4">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          Fiche publique
        </h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="nom">Nom affiché</Label>
            <Input id="nom" name="nom" defaultValue={entreprise.nom} required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="telephone">Téléphone</Label>
            <Input id="telephone" name="telephone" defaultValue={entreprise.telephone ?? ""} />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="description">Description</Label>
          <Textarea id="description" name="description" defaultValue={entreprise.description ?? ""} />
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="adresse">Adresse</Label>
            <Input id="adresse" name="adresse" defaultValue={entreprise.adresse ?? ""} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ville">Ville</Label>
            <Input id="ville" name="ville" defaultValue={entreprise.ville ?? ""} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="codePostal">Code postal</Label>
            <Input id="codePostal" name="codePostal" defaultValue={entreprise.code_postal ?? ""} />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="email">E-mail de contact (reçoit les notifications)</Label>
          <Input id="email" name="email" type="email" defaultValue={entreprise.email ?? ""} />
        </div>
        <div className="space-y-1.5">
          <Label>Couleur de marque</Label>
          <div className="flex gap-2">
            {COULEURS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCouleur(c)}
                className="size-7 rounded-full"
                style={{ backgroundColor: c, boxShadow: couleur === c ? `0 0 0 2px ${c}` : undefined }}
                aria-label={c}
              />
            ))}
          </div>
        </div>
      </section>

      <Separator />

      <section className="space-y-4">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          Informations légales
        </h2>
        <p className="text-sm text-muted">
          Reprises automatiquement sur vos devis et factures pour respecter les mentions obligatoires.
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="siret">SIRET</Label>
            <Input id="siret" name="siret" defaultValue={entreprise.siret ?? ""} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="formeJuridique">Forme juridique</Label>
            <Input
              id="formeJuridique"
              name="formeJuridique"
              placeholder="Ex. Auto-entrepreneur, EURL..."
              defaultValue={entreprise.forme_juridique ?? ""}
            />
          </div>
        </div>
        <div className="divide-y divide-border">
          <Interrupteur
            name="assujettiTva"
            label="Assujetti à la TVA"
            description="Si désactivé, vos documents afficheront la mention « TVA non applicable, art. 293 B du CGI »."
            defaultChecked={entreprise.assujetti_tva}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="numeroTva">N° de TVA intracommunautaire (si assujetti)</Label>
          <Input id="numeroTva" name="numeroTva" defaultValue={entreprise.numero_tva ?? ""} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="assuranceNom">Assureur (garantie décennale / RC pro)</Label>
            <Input id="assuranceNom" name="assuranceNom" defaultValue={entreprise.assurance_nom ?? ""} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="assuranceZone">Zone de couverture de l’assurance</Label>
            <Input
              id="assuranceZone"
              name="assuranceZone"
              placeholder="Ex. France métropolitaine"
              defaultValue={entreprise.assurance_zone ?? ""}
            />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="mentionsLegales">Autres mentions légales (RCS, capital social...)</Label>
          <Textarea id="mentionsLegales" name="mentionsLegales" defaultValue={entreprise.mentions_legales ?? ""} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="emailComptable">E-mail du comptable</Label>
          <Input
            id="emailComptable"
            name="emailComptable"
            type="email"
            placeholder="comptable@exemple.fr"
            defaultValue={entreprise.email_comptable ?? ""}
          />
          <p className="text-xs text-muted">Mis en copie automatiquement à chaque envoi de facture au client.</p>
        </div>
      </section>

      <Separator />

      <section className="space-y-4">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          Règles de réservation
        </h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="delaiMinHeures">Délai minimum (heures)</Label>
            <Input
              id="delaiMinHeures"
              name="delaiMinHeures"
              type="number"
              min={0}
              defaultValue={entreprise.delai_min_heures}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="fenetreMaxJours">Réservable jusqu’à (jours)</Label>
            <Input
              id="fenetreMaxJours"
              name="fenetreMaxJours"
              type="number"
              min={1}
              max={365}
              defaultValue={entreprise.fenetre_max_jours}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="battementMin">Battement entre rendez-vous (min)</Label>
            <Input
              id="battementMin"
              name="battementMin"
              type="number"
              min={0}
              defaultValue={entreprise.battement_min}
            />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="zoneCodes">Zone d’intervention (codes postaux, séparés par virgule)</Label>
          <Input
            id="zoneCodes"
            name="zoneCodes"
            defaultValue={entreprise.zone_codes.join(", ")}
            placeholder="Laisser vide pour ne pas restreindre"
          />
        </div>
        <div className="divide-y divide-border">
          <Interrupteur
            name="validationManuelle"
            label="Validation manuelle des rendez-vous"
            description="Chaque demande doit être acceptée avant confirmation."
            defaultChecked={entreprise.validation_manuelle}
          />
          <Interrupteur
            name="avisActif"
            label="Demander un avis après le rendez-vous"
            description="Un e-mail est envoyé automatiquement une fois le rendez-vous honoré."
            defaultChecked={entreprise.avis_actif}
          />
          <Interrupteur
            name="smsActif"
            label="Rappels par SMS"
            description="En plus du rappel par e-mail."
            defaultChecked={entreprise.sms_actif}
          />
          <div className="space-y-1.5 py-3">
            <Label htmlFor="lienAvisGoogle">Lien d&apos;avis Google</Label>
            <Input
              id="lienAvisGoogle"
              name="lienAvisGoogle"
              type="url"
              placeholder="https://g.page/r/..."
              defaultValue={entreprise.lien_avis_google ?? ""}
            />
            <p className="text-sm text-muted">
              Si renseigné et les rappels par SMS activés, un SMS avec ce lien est envoyé au client en plus de
              l&apos;e-mail dès le rendez-vous marqué honoré — trouvez le vôtre sur votre fiche Google Business
              Profile (« Obtenir plus d&apos;avis »).
            </p>
          </div>
          <Interrupteur
            name="recapActif"
            label="Récapitulatif quotidien par e-mail"
            description="Envoyé chaque soir dès qu'une des catégories ci-dessous a quelque chose à signaler."
            defaultChecked={entreprise.recap_actif}
          />
          <div className="divide-y divide-border pl-4">
            <Interrupteur
              name="recapRdvActif"
              label="Rendez-vous de demain"
              description=""
              defaultChecked={entreprise.recap_rdv_actif}
            />
            <Interrupteur
              name="recapDevisActif"
              label="Devis sans réponse depuis plus de 5 jours"
              description=""
              defaultChecked={entreprise.recap_devis_actif}
            />
            <Interrupteur
              name="recapFacturesActif"
              label="Factures en retard de paiement"
              description=""
              defaultChecked={entreprise.recap_factures_actif}
            />
            <Interrupteur
              name="recapAvisActif"
              label="Nouveaux avis clients"
              description=""
              defaultChecked={entreprise.recap_avis_actif}
            />
            <Interrupteur
              name="recapDepensesActif"
              label="Notes de frais en attente de validation"
              description=""
              defaultChecked={entreprise.recap_depenses_actif}
            />
          </div>
          <Interrupteur
            name="recapStockActif"
            label="Récapitulatif stock hebdomadaire"
            description="Envoyé chaque lundi : pièces utilisées sur 7 jours et stock dépôt restant."
            defaultChecked={entreprise.recap_stock_actif}
          />
        </div>
      </section>

      <Separator />

      <section className="space-y-4">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Planning</h2>
        <div className="divide-y divide-border">
          <Interrupteur
            name="afficherChantiersPlanning"
            label="Afficher les chantiers en cours sur le planning"
            description="Les chantiers assignés à un salarié apparaissent en bandeau au-dessus des rendez-vous, sur les dates concernées (ou en permanence si aucune date n'est renseignée)."
            defaultChecked={entreprise.afficher_chantiers_planning}
          />
        </div>
      </section>

      <Button type="submit" disabled={pending}>
        {pending && <Loader2 className="size-4 animate-spin" />}
        Enregistrer les réglages
      </Button>
    </form>
  );
}
