create extension if not exists pgcrypto;
create extension if not exists btree_gist;

-- Profils liés aux comptes auth
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  phone text,
  created_at timestamptz not null default now()
);

-- Entreprises artisanales (l'équivalent du "cabinet médical")
create table public.entreprises (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  nom text not null,
  metier text,
  description text,
  adresse text,
  ville text,
  code_postal text,
  telephone text,
  email text,
  nb_salaries int not null default 4 check (nb_salaries >= 4),
  couleur text not null default '#2563eb',
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create type public.role_membre as enum ('owner','admin','salarie');

-- Appartenance d'un profil à une entreprise
create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references public.entreprises(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  role public.role_membre not null default 'salarie',
  created_at timestamptz not null default now(),
  unique (entreprise_id, profile_id)
);

-- Salariés / artisans réservables (pas forcément un compte auth)
create table public.salaries (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references public.entreprises(id) on delete cascade,
  profile_id uuid references public.profiles(id) on delete set null,
  nom text not null,
  fonction text,
  couleur text not null default '#0ea5e9',
  actif boolean not null default true,
  created_at timestamptz not null default now()
);

-- Prestations proposées
create table public.prestations (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references public.entreprises(id) on delete cascade,
  nom text not null,
  description text,
  duree_min int not null default 60 check (duree_min > 0),
  prix_cents int check (prix_cents >= 0),
  actif boolean not null default true,
  created_at timestamptz not null default now()
);

-- Quel salarié réalise quelle prestation
create table public.prestation_salaries (
  prestation_id uuid not null references public.prestations(id) on delete cascade,
  salarie_id uuid not null references public.salaries(id) on delete cascade,
  primary key (prestation_id, salarie_id)
);

-- Horaires de travail hebdomadaires (jour: 1=lundi .. 7=dimanche, ISO)
create table public.horaires (
  id uuid primary key default gen_random_uuid(),
  salarie_id uuid not null references public.salaries(id) on delete cascade,
  jour int not null check (jour between 1 and 7),
  debut time not null,
  fin time not null,
  check (fin > debut)
);

-- Absences / congés (blocage sur une plage)
create table public.absences (
  id uuid primary key default gen_random_uuid(),
  salarie_id uuid not null references public.salaries(id) on delete cascade,
  debut timestamptz not null,
  fin timestamptz not null,
  motif text,
  check (fin > debut)
);

-- Clients (les "patients"), propres à chaque entreprise
create table public.clients (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references public.entreprises(id) on delete cascade,
  profile_id uuid references public.profiles(id) on delete set null,
  nom text not null,
  email text,
  telephone text,
  est_interne boolean not null default false,
  adresse text,
  notes text,
  created_at timestamptz not null default now()
);

create type public.statut_rdv as enum ('confirme','annule','honore','absent');

-- Rendez-vous
create table public.rendez_vous (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references public.entreprises(id) on delete cascade,
  salarie_id uuid not null references public.salaries(id) on delete restrict,
  prestation_id uuid references public.prestations(id) on delete set null,
  client_id uuid references public.clients(id) on delete set null,
  debut timestamptz not null,
  fin timestamptz not null,
  statut public.statut_rdv not null default 'confirme',
  type_rdv text not null default 'externe' check (type_rdv in ('externe','interne')),
  notes text,
  cree_par uuid references auth.users(id),
  created_at timestamptz not null default now(),
  check (fin > debut),
  constraint rdv_pas_de_chevauchement
    exclude using gist (salarie_id with =, tstzrange(debut, fin) with &&)
    where (statut = 'confirme')
);

create index idx_rdv_salarie_debut on public.rendez_vous (salarie_id, debut);
create index idx_rdv_entreprise_debut on public.rendez_vous (entreprise_id, debut);
create index idx_clients_entreprise on public.clients (entreprise_id);
create index idx_prestations_entreprise on public.prestations (entreprise_id);
create index idx_salaries_entreprise on public.salaries (entreprise_id);
create index idx_memberships_profile on public.memberships (profile_id);
