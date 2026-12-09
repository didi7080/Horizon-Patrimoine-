-- Comptes-rendus de chantier : historique d'entrées datées (dictées à la voix ou
-- tapées, puis structurées par l'IA), distinct des notes libres et des étapes.
create table comptes_rendus_chantier (
  id uuid primary key default gen_random_uuid(),
  chantier_id uuid not null references chantiers(id) on delete cascade,
  texte text not null,
  created_by uuid,
  created_at timestamptz not null default now()
);

create index comptes_rendus_chantier_chantier_id_idx on comptes_rendus_chantier (chantier_id);

alter table comptes_rendus_chantier enable row level security;

create policy "comptes rendus visibles par les membres" on comptes_rendus_chantier
  for select using (exists (select 1 from chantiers c where c.id = comptes_rendus_chantier.chantier_id and is_member(c.entreprise_id)));

create policy "comptes rendus ajoutes par les membres" on comptes_rendus_chantier
  for insert with check (exists (select 1 from chantiers c where c.id = comptes_rendus_chantier.chantier_id and is_member(c.entreprise_id)));

create policy "comptes rendus retires par les membres" on comptes_rendus_chantier
  for delete using (exists (select 1 from chantiers c where c.id = comptes_rendus_chantier.chantier_id and is_member(c.entreprise_id)));
