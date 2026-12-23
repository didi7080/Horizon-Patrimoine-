-- Partenaires commerciaux (ex. CAPEB) : ils reversent une réduction à leurs
-- adhérents via un code promo Stripe appliqué à l'abonnement, et touchent en
-- échange une commission récurrente sur chaque facture payée par l'artisan
-- qu'ils ont apporté, tant qu'il reste abonné.
create table public.partenaires (
  id uuid primary key default gen_random_uuid(),
  nom text not null,
  code_promo text not null unique,
  commission_pourcent numeric(5,2) not null check (commission_pourcent > 0 and commission_pourcent <= 100),
  actif boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.partenaires enable row level security;
-- Aucune policy : table interne, accès via la clé service_role uniquement
-- (même principe que rate_limits et parrainage_versements).

alter table public.entreprises
  add column partenaire_id uuid references public.partenaires(id) on delete set null;

-- Journal des commissions dues : un pourcentage du montant réellement payé à
-- chaque facture, tant que l'entreprise reste attribuée à ce partenaire. La
-- contrainte unique sur stripe_invoice_id garantit qu'on ne compte jamais deux
-- fois la même facture si Stripe redélivre l'événement webhook (même principe
-- que parrainage_versements).
create table public.partenaire_versements (
  id uuid primary key default gen_random_uuid(),
  partenaire_id uuid not null references public.partenaires(id) on delete cascade,
  entreprise_id uuid not null references public.entreprises(id) on delete cascade,
  stripe_invoice_id text not null unique,
  montant_du_cents int not null check (montant_du_cents > 0),
  created_at timestamptz not null default now()
);

create index idx_partenaire_versements_partenaire on public.partenaire_versements (partenaire_id);

alter table public.partenaire_versements enable row level security;
-- Aucune policy : table interne, accès via la clé service_role uniquement.
