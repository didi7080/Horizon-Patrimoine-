create table public.lignes_bibliotheque (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references public.entreprises(id) on delete cascade,
  designation text not null,
  unite text not null default 'heure',
  prix_unitaire_cents integer not null default 0,
  taux_tva numeric not null default 20,
  created_at timestamptz not null default now()
);

alter table public.lignes_bibliotheque enable row level security;

create index lignes_bibliotheque_entreprise_id_idx on public.lignes_bibliotheque (entreprise_id);
