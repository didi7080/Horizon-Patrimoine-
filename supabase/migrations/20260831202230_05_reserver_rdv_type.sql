drop function if exists public.reserver_rdv(uuid,uuid,uuid,timestamptz,text,text,text,text);

create or replace function public.reserver_rdv(
  p_entreprise uuid,
  p_prestation uuid,
  p_salarie uuid,
  p_debut timestamptz,
  p_nom text,
  p_email text,
  p_tel text,
  p_notes text,
  p_interne boolean default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_duree int;
  v_fin timestamptz;
  v_client uuid;
  v_rdv uuid;
  v_membre boolean;
  v_interne boolean;
  v_type text;
begin
  select duree_min into v_duree
  from prestations
  where id = p_prestation and entreprise_id = p_entreprise and actif;
  if v_duree is null then raise exception 'Prestation introuvable'; end if;

  v_fin := p_debut + make_interval(mins => v_duree);
  if p_debut < now() then raise exception 'Ce créneau est déjà passé'; end if;

  if not exists (
    select 1 from prestation_salaries
    where prestation_id = p_prestation and salarie_id = p_salarie
  ) then
    raise exception 'Ce salarié ne réalise pas cette prestation';
  end if;

  if not exists (
    select 1 from horaires h
    where h.salarie_id = p_salarie
      and h.jour = extract(isodow from (p_debut at time zone 'Europe/Paris'))::int
      and (p_debut at time zone 'Europe/Paris')::time >= h.debut
      and (v_fin  at time zone 'Europe/Paris')::time <= h.fin
  ) then
    raise exception 'Ce créneau est hors des horaires de travail';
  end if;

  if exists (
    select 1 from rendez_vous r
    where r.salarie_id = p_salarie and r.statut = 'confirme'
      and tstzrange(r.debut, r.fin) && tstzrange(p_debut, v_fin)
  ) then
    raise exception 'Ce créneau vient d''être réservé';
  end if;

  if exists (
    select 1 from absences a
    where a.salarie_id = p_salarie
      and tstzrange(a.debut, a.fin) && tstzrange(p_debut, v_fin)
  ) then
    raise exception 'Le salarié est indisponible sur ce créneau';
  end if;

  v_membre := auth.uid() is not null and exists (
    select 1 from memberships m
    where m.entreprise_id = p_entreprise and m.profile_id = auth.uid()
  );

  -- Type de RDV : un membre choisit ; sinon toujours externe.
  if v_membre then
    v_interne := coalesce(p_interne, false);
  else
    v_interne := false;
  end if;
  v_type := case when v_interne then 'interne' else 'externe' end;

  if p_email is not null and length(trim(p_email)) > 0 then
    select id into v_client
    from clients
    where entreprise_id = p_entreprise and lower(email) = lower(trim(p_email))
    limit 1;
  end if;

  if v_client is null then
    insert into clients (entreprise_id, profile_id, nom, email, telephone, est_interne)
    values (p_entreprise, auth.uid(), p_nom, nullif(trim(p_email), ''), p_tel, v_interne)
    returning id into v_client;
  end if;

  insert into rendez_vous (
    entreprise_id, salarie_id, prestation_id, client_id,
    debut, fin, statut, type_rdv, notes, cree_par
  )
  values (
    p_entreprise, p_salarie, p_prestation, v_client,
    p_debut, v_fin, 'confirme', v_type, nullif(trim(p_notes), ''), auth.uid()
  )
  returning id into v_rdv;

  return v_rdv;
end;
$$;

revoke execute on function public.reserver_rdv(uuid,uuid,uuid,timestamptz,text,text,text,text,boolean) from public;
grant execute on function public.reserver_rdv(uuid,uuid,uuid,timestamptz,text,text,text,text,boolean) to anon, authenticated;
