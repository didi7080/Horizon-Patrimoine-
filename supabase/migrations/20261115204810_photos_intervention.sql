insert into storage.buckets (id, name, public) values ('photos-interventions', 'photos-interventions', false)
on conflict (id) do nothing;

create table photos_intervention (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references entreprises(id) on delete cascade,
  rendez_vous_id uuid not null references rendez_vous(id) on delete cascade,
  type text not null default 'avant' check (type in ('avant', 'apres')),
  chemin_stockage text not null,
  created_by uuid,
  created_at timestamptz not null default now()
);

create index photos_intervention_rdv_idx on photos_intervention(rendez_vous_id);

alter table photos_intervention enable row level security;

create policy "photos visibles par les membres"
  on photos_intervention for select
  using (is_member(entreprise_id));

create policy "photos ajoutees par les membres"
  on photos_intervention for insert
  with check (is_member(entreprise_id));

create policy "photos supprimees par les membres"
  on photos_intervention for delete
  using (is_member(entreprise_id));
