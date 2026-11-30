create type statut_chantier as enum ('en_cours', 'termine', 'annule');

create table chantiers (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references entreprises(id) on delete cascade,
  client_id uuid not null references clients(id) on delete cascade,
  titre text not null,
  adresse text,
  statut statut_chantier not null default 'en_cours',
  date_debut_prevue date,
  date_fin_prevue date,
  notes text,
  created_at timestamptz not null default now(),
  created_by uuid
);

create index chantiers_entreprise_id_idx on chantiers (entreprise_id);
create index chantiers_client_id_idx on chantiers (client_id);

alter table chantiers enable row level security;

create policy "chantiers geres par les membres" on chantiers
  for all using (is_member(entreprise_id)) with check (is_member(entreprise_id));

create table etapes_chantier (
  id uuid primary key default gen_random_uuid(),
  chantier_id uuid not null references chantiers(id) on delete cascade,
  titre text not null,
  ordre int not null default 0,
  fait boolean not null default false,
  fait_par uuid,
  fait_le timestamptz,
  created_at timestamptz not null default now()
);

create index etapes_chantier_chantier_id_idx on etapes_chantier (chantier_id);

alter table etapes_chantier enable row level security;

create policy "etapes visibles par les membres" on etapes_chantier
  for select using (exists (select 1 from chantiers c where c.id = etapes_chantier.chantier_id and is_member(c.entreprise_id)));

create policy "etapes ajoutees par les membres" on etapes_chantier
  for insert with check (exists (select 1 from chantiers c where c.id = etapes_chantier.chantier_id and is_member(c.entreprise_id)));

create policy "etapes modifiees par les membres" on etapes_chantier
  for update using (exists (select 1 from chantiers c where c.id = etapes_chantier.chantier_id and is_member(c.entreprise_id)));

create policy "etapes retirees par les membres" on etapes_chantier
  for delete using (exists (select 1 from chantiers c where c.id = etapes_chantier.chantier_id and is_member(c.entreprise_id)));

alter table rendez_vous add column chantier_id uuid references chantiers(id) on delete set null;
alter table documents add column chantier_id uuid references chantiers(id) on delete set null;

create index rendez_vous_chantier_id_idx on rendez_vous (chantier_id);
create index documents_chantier_id_idx on documents (chantier_id);
