create table public.factures_recurrentes (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references public.entreprises(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  titre text not null,
  lignes jsonb not null default '[]'::jsonb,
  notes text,
  intervalle text not null check (intervalle in ('mensuel', 'trimestriel', 'annuel')),
  prochaine_generation date not null,
  active boolean not null default true,
  derniere_generation_le timestamptz,
  created_by uuid,
  created_at timestamptz not null default now()
);
create index idx_factures_recurrentes_entreprise on public.factures_recurrentes (entreprise_id);
create index idx_factures_recurrentes_a_generer on public.factures_recurrentes (prochaine_generation) where active;

alter table public.factures_recurrentes enable row level security;
create policy "factures récurrentes visibles par les membres"
  on public.factures_recurrentes for select using (public.is_member(entreprise_id));
create policy "factures récurrentes créées par les membres"
  on public.factures_recurrentes for insert with check (public.is_member(entreprise_id));
create policy "factures récurrentes modifiées par les membres"
  on public.factures_recurrentes for update using (public.is_member(entreprise_id));
create policy "factures récurrentes supprimées par les membres"
  on public.factures_recurrentes for delete using (public.is_member(entreprise_id));
