-- Réglages de réservation, zone, validation, marque
alter table public.entreprises
  add column if not exists delai_min_heures int not null default 12 check (delai_min_heures >= 0),
  add column if not exists fenetre_max_jours int not null default 60 check (fenetre_max_jours between 1 and 365),
  add column if not exists battement_min int not null default 0 check (battement_min >= 0),
  add column if not exists zone_codes text[] not null default '{}',
  add column if not exists validation_manuelle boolean not null default false,
  add column if not exists logo_url text,
  add column if not exists recap_actif boolean not null default true,
  add column if not exists avis_actif boolean not null default true,
  add column if not exists sms_actif boolean not null default false;

alter table public.prestations
  add column if not exists acompte_cents int check (acompte_cents is null or acompte_cents >= 0),
  add column if not exists champs_perso text[] not null default '{}',
  add column if not exists relance_jours int check (relance_jours is null or relance_jours > 0);

alter table public.rendez_vous
  add column if not exists champs_perso jsonb not null default '{}'::jsonb,
  add column if not exists adresse_client text,
  add column if not exists code_postal_client text,
  add column if not exists acompte_paye boolean not null default false;

-- Nouveau statut : demande en attente de validation par l'artisan
alter type public.statut_rdv add value if not exists 'demande';
