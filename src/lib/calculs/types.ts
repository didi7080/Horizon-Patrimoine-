export type TypeChamp = "nombre" | "texte" | "select" | "booleen";

export type Champ = {
  id: string;
  label: string;
  type: TypeChamp;
  unite?: string;
  options?: string[];
  defaut?: string | number | boolean;
  aide?: string;
};

export type Seuil = { valeur: number; sens: "min" | "max" };

export type Formule = {
  id: string;
  label: string;
  expression: string;
  unite?: string;
  decimales?: number;
  /** Seuil de validation optionnel : le résultat doit être ≥ (min) ou ≤ (max) cette valeur pour être considéré conforme. */
  seuil?: Seuil;
};

export type ModuleTemplate = {
  nom: string;
  champs: Champ[];
  formules: Formule[];
};

export type LigneMateriel = {
  id: string;
  designation: string;
  unite: string;
  quantite: number;
  prixUnitaireCents: number;
};

/** Une ligne d'une étude utilisant un module de calcul "répétable" (ex. une pièce, une section, une fenêtre...). */
export type LigneEtude = {
  id: string;
  nom: string;
  champs: Record<string, string | number | boolean>;
};

export type DonneesEtude = {
  /** Valeurs des champs quand le module n'est pas répétable (une seule série de valeurs par étude). */
  champs?: Record<string, string | number | boolean>;
  /** Lignes quand le module est répétable (plusieurs séries de valeurs, une par ligne). */
  lignes?: LigneEtude[];
  materiel?: LigneMateriel[];
  synthese?: string;
};
