-- Stock courant : une ligne par (matériel, salarié) pour le camion ; salarie_id null = dépôt commun.
create table stocks (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references entreprises(id) on delete cascade,
  materiel_id uuid not null references materiel_catalogue(id) on delete cascade,
  salarie_id uuid references salaries(id) on delete cascade,
  quantite numeric not null default 0,
  updated_at timestamptz not null default now()
);
create unique index stocks_depot_unique on stocks (materiel_id) where salarie_id is null;
create unique index stocks_camion_unique on stocks (materiel_id, salarie_id) where salarie_id is not null;
create index stocks_entreprise_idx on stocks (entreprise_id);

alter table stocks enable row level security;
create policy "stocks geres par les membres" on stocks for all using (is_member(entreprise_id)) with check (is_member(entreprise_id));

create type type_mouvement_stock as enum ('prise', 'reappro', 'ajustement_depot');

create table mouvements_stock (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references entreprises(id) on delete cascade,
  materiel_id uuid not null references materiel_catalogue(id) on delete cascade,
  salarie_id uuid references salaries(id) on delete set null,
  type type_mouvement_stock not null,
  quantite numeric not null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index mouvements_stock_entreprise_idx on mouvements_stock (entreprise_id, created_at desc);
create index mouvements_stock_salarie_idx on mouvements_stock (salarie_id, created_at desc);

alter table mouvements_stock enable row level security;
create policy "mouvements geres par les membres" on mouvements_stock for all using (is_member(entreprise_id)) with check (is_member(entreprise_id));

alter table entreprises add column recap_stock_actif boolean not null default true;

-- Un salarié prend une pièce dans son camion pour un chantier : décompte son stock camion.
create or replace function prendre_piece_camion(p_materiel uuid, p_salarie uuid, p_quantite numeric)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_ent uuid;
begin
  select entreprise_id into v_ent from materiel_catalogue where id = p_materiel;
  if v_ent is null then raise exception 'Article introuvable'; end if;
  if not is_member(v_ent) then raise exception 'Non autorisé'; end if;
  if p_quantite <= 0 then raise exception 'La quantité doit être positive'; end if;
  if not exists (select 1 from salaries where id = p_salarie and entreprise_id = v_ent) then
    raise exception 'Salarié introuvable';
  end if;

  insert into mouvements_stock (entreprise_id, materiel_id, salarie_id, type, quantite, created_by)
  values (v_ent, p_materiel, p_salarie, 'prise', p_quantite, auth.uid());

  insert into stocks (entreprise_id, materiel_id, salarie_id, quantite)
  values (v_ent, p_materiel, p_salarie, -p_quantite)
  on conflict (materiel_id, salarie_id) where salarie_id is not null
  do update set quantite = stocks.quantite - p_quantite, updated_at = now();
end;
$$;

-- Un salarié recharge son camion depuis le dépôt : décompte le dépôt, recharge son camion.
create or replace function reapprovisionner_camion(p_materiel uuid, p_salarie uuid, p_quantite numeric)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_ent uuid;
begin
  select entreprise_id into v_ent from materiel_catalogue where id = p_materiel;
  if v_ent is null then raise exception 'Article introuvable'; end if;
  if not is_member(v_ent) then raise exception 'Non autorisé'; end if;
  if p_quantite <= 0 then raise exception 'La quantité doit être positive'; end if;
  if not exists (select 1 from salaries where id = p_salarie and entreprise_id = v_ent) then
    raise exception 'Salarié introuvable';
  end if;

  insert into mouvements_stock (entreprise_id, materiel_id, salarie_id, type, quantite, created_by)
  values (v_ent, p_materiel, p_salarie, 'reappro', p_quantite, auth.uid());

  insert into stocks (entreprise_id, materiel_id, salarie_id, quantite)
  values (v_ent, p_materiel, null, -p_quantite)
  on conflict (materiel_id) where salarie_id is null
  do update set quantite = stocks.quantite - p_quantite, updated_at = now();

  insert into stocks (entreprise_id, materiel_id, salarie_id, quantite)
  values (v_ent, p_materiel, p_salarie, p_quantite)
  on conflict (materiel_id, salarie_id) where salarie_id is not null
  do update set quantite = stocks.quantite + p_quantite, updated_at = now();
end;
$$;

-- Le gérant ajuste le stock dépôt (réception fournisseur, correction d'inventaire). Quantité signée.
create or replace function ajuster_stock_depot(p_materiel uuid, p_quantite numeric)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_ent uuid;
begin
  select entreprise_id into v_ent from materiel_catalogue where id = p_materiel;
  if v_ent is null then raise exception 'Article introuvable'; end if;
  if not is_member(v_ent) then raise exception 'Non autorisé'; end if;
  if p_quantite = 0 then raise exception 'La quantité ne peut pas être nulle'; end if;

  insert into mouvements_stock (entreprise_id, materiel_id, salarie_id, type, quantite, created_by)
  values (v_ent, p_materiel, null, 'ajustement_depot', p_quantite, auth.uid());

  insert into stocks (entreprise_id, materiel_id, salarie_id, quantite)
  values (v_ent, p_materiel, null, p_quantite)
  on conflict (materiel_id) where salarie_id is null
  do update set quantite = stocks.quantite + p_quantite, updated_at = now();
end;
$$;
