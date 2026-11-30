-- Journal des commissions de parrainage versées (10% de chaque facture payée
-- par le filleul, reversé au parrain, tant que le filleul reste abonné).
-- La contrainte unique sur stripe_invoice_id garantit qu'on ne paie jamais
-- deux fois la même facture si Stripe redélivre l'événement webhook.
create table public.parrainage_versements (
  id uuid primary key default gen_random_uuid(),
  parrain_entreprise_id uuid not null references public.entreprises(id) on delete cascade,
  filleul_entreprise_id uuid not null references public.entreprises(id) on delete cascade,
  stripe_invoice_id text not null unique,
  montant_verse_cents int not null check (montant_verse_cents > 0),
  created_at timestamptz not null default now()
);

create index idx_parrainage_versements_parrain on public.parrainage_versements (parrain_entreprise_id);

alter table public.parrainage_versements enable row level security;
-- Aucune policy : table interne, accès via la clé service_role uniquement
-- (même principe que rate_limits).
