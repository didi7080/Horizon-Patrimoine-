create table rendez_vous_participants (
  rendez_vous_id uuid not null references rendez_vous(id) on delete cascade,
  salarie_id uuid not null references salaries(id) on delete cascade,
  google_event_id text,
  created_at timestamptz not null default now(),
  primary key (rendez_vous_id, salarie_id)
);

alter table rendez_vous_participants enable row level security;

create policy "participants visibles par les membres"
  on rendez_vous_participants for select
  using (exists (
    select 1 from rendez_vous r where r.id = rendez_vous_participants.rendez_vous_id and is_member(r.entreprise_id)
  ));

create policy "participants ajoutes par les membres"
  on rendez_vous_participants for insert
  with check (exists (
    select 1 from rendez_vous r where r.id = rendez_vous_participants.rendez_vous_id and is_member(r.entreprise_id)
  ));

create policy "participants modifies par les membres"
  on rendez_vous_participants for update
  using (exists (
    select 1 from rendez_vous r where r.id = rendez_vous_participants.rendez_vous_id and is_member(r.entreprise_id)
  ));

create policy "participants retires par les membres"
  on rendez_vous_participants for delete
  using (exists (
    select 1 from rendez_vous r where r.id = rendez_vous_participants.rendez_vous_id and is_member(r.entreprise_id)
  ));
