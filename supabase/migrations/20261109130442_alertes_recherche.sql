create table public.alertes_recherche (
  id uuid primary key default gen_random_uuid(),
  metier text not null,
  ville text,
  email text not null,
  created_at timestamptz not null default now(),
  notifie_le timestamptz
);

alter table public.alertes_recherche enable row level security;

create index alertes_recherche_metier_idx on public.alertes_recherche (metier);
