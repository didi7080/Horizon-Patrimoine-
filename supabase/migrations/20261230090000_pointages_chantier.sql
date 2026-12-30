-- Pointages de chantier : chronomètre démarrer/arrêter par salarié, pour calculer
-- le temps réel passé sur un chantier (distinct du chronomètre de rendez-vous,
-- un chantier pouvant s'étaler sur plusieurs jours/sessions).
create table pointages_chantier (
  id uuid primary key default gen_random_uuid(),
  chantier_id uuid not null references chantiers(id) on delete cascade,
  salarie_id uuid not null references salaries(id) on delete cascade,
  debut timestamptz not null default now(),
  fin timestamptz,
  created_at timestamptz not null default now()
);

create index pointages_chantier_chantier_id_idx on pointages_chantier (chantier_id);
create index pointages_chantier_salarie_id_idx on pointages_chantier (salarie_id);

alter table pointages_chantier enable row level security;

create policy "pointages visibles par les membres" on pointages_chantier
  for select using (exists (select 1 from chantiers c where c.id = pointages_chantier.chantier_id and is_member(c.entreprise_id)));

create policy "pointages ajoutes par les membres" on pointages_chantier
  for insert with check (exists (select 1 from chantiers c where c.id = pointages_chantier.chantier_id and is_member(c.entreprise_id)));

create policy "pointages modifies par les membres" on pointages_chantier
  for update using (exists (select 1 from chantiers c where c.id = pointages_chantier.chantier_id and is_member(c.entreprise_id)));

create policy "pointages retires par les membres" on pointages_chantier
  for delete using (exists (select 1 from chantiers c where c.id = pointages_chantier.chantier_id and is_member(c.entreprise_id)));

-- Notes libres du gérant sur un salarié (observations), affichées à côté de son total d'heures.
alter table salaries add column notes text;
