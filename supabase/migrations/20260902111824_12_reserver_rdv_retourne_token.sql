create or replace function public.reserver_rdv(
  p_entreprise uuid,
  p_prestation uuid,
  p_salarie uuid,
  p_debut timestamptz,
  p_nom text,
  p_email text,
  p_tel text,
  p_notes text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_duree int;
  v_fin timestamptz;
  v_client uuid;
  v_token uuid;
begin
  if not public.entreprise_active(p_entreprise) then
    raise exception 'Les réservations en ligne sont momentanément indisponibles pour cette entreprise';
  end if;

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

  if p_email is not null and length(trim(p_email)) > 0 then
    select id into v_client from clients
    where entreprise_id = p_entreprise and lower(email) = lower(trim(p_email))
    limit 1;
  end if;

  if v_client is null then
    insert into clients (entreprise_id, profile_id, nom, email, telephone)
    values (p_entreprise, auth.uid(), p_nom, nullif(trim(p_email), ''), p_tel)
    returning id into v_client;
  end if;

  insert into rendez_vous (
    entreprise_id, salarie_id, prestation_id, client_id,
    debut, fin, statut, notes, cree_par
  )
  values (
    p_entreprise, p_salarie, p_prestation, v_client,
    p_debut, v_fin, 'confirme', nullif(trim(p_notes), ''), auth.uid()
  )
  returning token into v_token;

  return v_token;
end;
$$;

revoke execute on function public.reserver_rdv(uuid,uuid,uuid,timestamptz,text,text,text,text) from public;
grant execute on function public.reserver_rdv(uuid,uuid,uuid,timestamptz,text,text,text,text) to anon, authenticated;
