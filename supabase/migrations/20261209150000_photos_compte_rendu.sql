insert into storage.buckets (id, name, public) values ('photos-comptes-rendus', 'photos-comptes-rendus', false)
on conflict (id) do nothing;

create table photos_compte_rendu (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references entreprises(id) on delete cascade,
  compte_rendu_id uuid not null references comptes_rendus_chantier(id) on delete cascade,
  chemin_stockage text not null,
  created_by uuid,
  created_at timestamptz not null default now()
);

create index photos_compte_rendu_cr_idx on photos_compte_rendu(compte_rendu_id);

alter table photos_compte_rendu enable row level security;

create policy "photos cr visibles par les membres"
  on photos_compte_rendu for select
  using (is_member(entreprise_id));

create policy "photos cr ajoutees par les membres"
  on photos_compte_rendu for insert
  with check (is_member(entreprise_id));

create policy "photos cr supprimees par les membres"
  on photos_compte_rendu for delete
  using (is_member(entreprise_id));
