-- Seuil d'alerte stock (dépôt).
alter table materiel_catalogue add column seuil_alerte numeric;

-- Chronomètre réel par intervention.
alter table rendez_vous add column debut_reel timestamptz;
alter table rendez_vous add column fin_reel timestamptz;

-- Lier une prise de stock à un chantier.
alter table mouvements_stock add column chantier_id uuid references chantiers(id) on delete set null;

drop function reapprovisionner_camion(uuid, uuid, numeric);
drop function ajuster_stock_depot(uuid, numeric);

-- prendre_piece_camion : accepte un chantier optionnel.
create or replace function prendre_piece_camion(p_materiel uuid, p_salarie uuid, p_quantite numeric, p_chantier uuid default null)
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
  if p_chantier is not null and not exists (select 1 from chantiers where id = p_chantier and entreprise_id = v_ent) then
    raise exception 'Chantier introuvable';
  end if;

  insert into mouvements_stock (entreprise_id, materiel_id, salarie_id, type, quantite, chantier_id, created_by)
  values (v_ent, p_materiel, p_salarie, 'prise', p_quantite, p_chantier, auth.uid());

  insert into stocks (entreprise_id, materiel_id, salarie_id, quantite)
  values (v_ent, p_materiel, p_salarie, -p_quantite)
  on conflict (materiel_id, salarie_id) where salarie_id is not null
  do update set quantite = stocks.quantite - p_quantite, updated_at = now();
end;
$$;

-- reapprovisionner_camion : renvoie désormais la nouvelle quantité dépôt + si le seuil d'alerte vient d'être franchi.
create function reapprovisionner_camion(p_materiel uuid, p_salarie uuid, p_quantite numeric)
returns table(nouvelle_quantite_depot numeric, alerte_franchie boolean)
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_ent uuid;
  v_seuil numeric;
  v_ancienne_quantite numeric;
  v_nouvelle_quantite numeric;
begin
  select entreprise_id, seuil_alerte into v_ent, v_seuil from materiel_catalogue where id = p_materiel;
  if v_ent is null then raise exception 'Article introuvable'; end if;
  if not is_member(v_ent) then raise exception 'Non autorisé'; end if;
  if p_quantite <= 0 then raise exception 'La quantité doit être positive'; end if;
  if not exists (select 1 from salaries where id = p_salarie and entreprise_id = v_ent) then
    raise exception 'Salarié introuvable';
  end if;

  insert into mouvements_stock (entreprise_id, materiel_id, salarie_id, type, quantite, created_by)
  values (v_ent, p_materiel, p_salarie, 'reappro', p_quantite, auth.uid());

  select coalesce(quantite, 0) into v_ancienne_quantite from stocks where materiel_id = p_materiel and salarie_id is null;
  v_ancienne_quantite := coalesce(v_ancienne_quantite, 0);

  insert into stocks (entreprise_id, materiel_id, salarie_id, quantite)
  values (v_ent, p_materiel, null, -p_quantite)
  on conflict (materiel_id) where salarie_id is null
  do update set quantite = stocks.quantite - p_quantite, updated_at = now()
  returning quantite into v_nouvelle_quantite;

  insert into stocks (entreprise_id, materiel_id, salarie_id, quantite)
  values (v_ent, p_materiel, p_salarie, p_quantite)
  on conflict (materiel_id, salarie_id) where salarie_id is not null
  do update set quantite = stocks.quantite + p_quantite, updated_at = now();

  return query select v_nouvelle_quantite,
    (v_seuil is not null and v_ancienne_quantite >= v_seuil and v_nouvelle_quantite < v_seuil);
end;
$$;

-- ajuster_stock_depot : même principe, renvoie la nouvelle quantité + franchissement de seuil.
create function ajuster_stock_depot(p_materiel uuid, p_quantite numeric)
returns table(nouvelle_quantite_depot numeric, alerte_franchie boolean)
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_ent uuid;
  v_seuil numeric;
  v_ancienne_quantite numeric;
  v_nouvelle_quantite numeric;
begin
  select entreprise_id, seuil_alerte into v_ent, v_seuil from materiel_catalogue where id = p_materiel;
  if v_ent is null then raise exception 'Article introuvable'; end if;
  if not is_member(v_ent) then raise exception 'Non autorisé'; end if;
  if p_quantite = 0 then raise exception 'La quantité ne peut pas être nulle'; end if;

  insert into mouvements_stock (entreprise_id, materiel_id, salarie_id, type, quantite, created_by)
  values (v_ent, p_materiel, null, 'ajustement_depot', p_quantite, auth.uid());

  select coalesce(quantite, 0) into v_ancienne_quantite from stocks where materiel_id = p_materiel and salarie_id is null;
  v_ancienne_quantite := coalesce(v_ancienne_quantite, 0);

  insert into stocks (entreprise_id, materiel_id, salarie_id, quantite)
  values (v_ent, p_materiel, null, p_quantite)
  on conflict (materiel_id) where salarie_id is null
  do update set quantite = stocks.quantite + p_quantite, updated_at = now()
  returning quantite into v_nouvelle_quantite;

  return query select v_nouvelle_quantite,
    (v_seuil is not null and v_ancienne_quantite >= v_seuil and v_nouvelle_quantite < v_seuil);
end;
$$;
