alter table prestations add column urgence_active boolean not null default false;

create or replace function public.reserver_rdv(
  p_entreprise uuid, p_prestation uuid, p_salarie uuid, p_debut timestamptz,
  p_nom text, p_email text, p_tel text, p_notes text,
  p_adresse text default null, p_code_postal text default null, p_champs jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_duree int;
  v_urgence boolean;
  v_fin timestamptz;
  v_client uuid;
  v_token uuid;
  e record;
  v_statut statut_rdv;
  v_battement interval;
  v_ok boolean;
begin
  select delai_min_heures, fenetre_max_jours, battement_min, zone_codes,
         validation_manuelle
  into e
  from entreprises where id = p_entreprise;
  if e is null then raise exception 'Entreprise introuvable'; end if;

  if not public.entreprise_active(p_entreprise) then
    raise exception 'Les réservations en ligne sont momentanément indisponibles pour cette entreprise';
  end if;

  select duree_min, urgence_active into v_duree, v_urgence
  from prestations
  where id = p_prestation and entreprise_id = p_entreprise and actif;
  if v_duree is null then raise exception 'Prestation introuvable'; end if;

  v_fin := p_debut + make_interval(mins => v_duree);
  v_battement := make_interval(mins => coalesce(e.battement_min, 0));

  if not v_urgence and p_debut < now() + make_interval(hours => coalesce(e.delai_min_heures, 0)) then
    raise exception 'Ce créneau est trop proche. Réservation possible à partir de % h à l''avance.', e.delai_min_heures;
  end if;
  if p_debut > now() + make_interval(days => coalesce(e.fenetre_max_jours, 60)) then
    raise exception 'Ce créneau est trop loin dans le temps.';
  end if;

  if array_length(e.zone_codes, 1) is not null and array_length(e.zone_codes, 1) > 0 then
    v_ok := false;
    if p_code_postal is not null then
      select exists (
        select 1 from unnest(e.zone_codes) z
        where btrim(p_code_postal) like btrim(z) || '%'
      ) into v_ok;
    end if;
    if not v_ok then
      raise exception 'Cette entreprise n''intervient pas dans votre secteur (code postal %).', coalesce(p_code_postal, '?');
    end if;
  end if;

  if not exists (
    select 1 from prestation_salaries
    where prestation_id = p_prestation and salarie_id = p_salarie
  ) then
    raise exception 'Ce salarié ne réalise pas cette prestation';
  end if;

  if not v_urgence and not exists (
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
    where r.salarie_id = p_salarie and r.statut in ('confirme','demande')
      and tstzrange(r.debut - v_battement, r.fin + v_battement) && tstzrange(p_debut, v_fin)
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
    insert into clients (entreprise_id, profile_id, nom, email, telephone, adresse)
    values (p_entreprise, auth.uid(), p_nom, nullif(trim(p_email), ''), p_tel, nullif(trim(p_adresse), ''))
    returning id into v_client;
  else
    update clients set
      adresse = coalesce(nullif(trim(p_adresse), ''), adresse),
      telephone = coalesce(nullif(trim(p_tel), ''), telephone)
    where id = v_client;
  end if;

  v_statut := case when e.validation_manuelle then 'demande'::statut_rdv else 'confirme'::statut_rdv end;

  insert into rendez_vous (
    entreprise_id, salarie_id, prestation_id, client_id,
    debut, fin, statut, notes, cree_par,
    champs_perso, adresse_client, code_postal_client
  )
  values (
    p_entreprise, p_salarie, p_prestation, v_client,
    p_debut, v_fin, v_statut, nullif(trim(p_notes), ''), auth.uid(),
    coalesce(p_champs, '{}'::jsonb), nullif(trim(p_adresse), ''), nullif(trim(p_code_postal), '')
  )
  returning token into v_token;

  return v_token;
end;
$function$;

create or replace function public.creneaux_disponibles(p_prestation uuid, p_salarie uuid, p_from date, p_to date)
returns table(salarie_id uuid, salarie_nom text, debut timestamptz, fin timestamptz)
language plpgsql
stable security definer
set search_path to 'public'
as $function$
declare
  v_duree int;
  v_ent uuid;
  v_urgence boolean;
  v_delai int; v_fenetre int; v_battement int;
  step interval;
  batt interval;
  rec record;
  d date;
  d_max date;
  d_min_ts timestamptz;
  day_start timestamptz;
  day_end timestamptz;
  slot_start timestamptz;
  slot_end timestamptz;
begin
  select p.duree_min, p.entreprise_id, p.urgence_active into v_duree, v_ent, v_urgence
  from prestations p where p.id = p_prestation and p.actif;
  if v_duree is null then return; end if;

  select e.delai_min_heures, e.fenetre_max_jours, e.battement_min
    into v_delai, v_fenetre, v_battement
  from entreprises e where e.id = v_ent;

  step := make_interval(mins => v_duree);
  batt := make_interval(mins => coalesce(v_battement, 0));
  d_min_ts := case when v_urgence then now() else now() + make_interval(hours => coalesce(v_delai, 0)) end;
  d_max := least(p_to, (current_date + coalesce(v_fenetre, 60))::date);

  if v_urgence then
    for rec in
      select s.id as sid, s.nom as snom
      from salaries s
      join prestation_salaries ps on ps.salarie_id = s.id and ps.prestation_id = p_prestation
      where s.actif and s.entreprise_id = v_ent
        and (p_salarie is null or s.id = p_salarie)
    loop
      d := greatest(p_from, current_date);
      while d <= d_max loop
        day_start := (d::text || ' 00:00')::timestamp at time zone 'Europe/Paris';
        day_end   := day_start + interval '1 day';
        slot_start := day_start;
        while slot_start + step <= day_end loop
          slot_end := slot_start + step;
          if slot_start >= d_min_ts
            and not exists (
              select 1 from rendez_vous r
              where r.salarie_id = rec.sid and r.statut in ('confirme','demande')
                and tstzrange(r.debut - batt, r.fin + batt) && tstzrange(slot_start, slot_end)
            )
            and not exists (
              select 1 from absences a
              where a.salarie_id = rec.sid
                and tstzrange(a.debut, a.fin) && tstzrange(slot_start, slot_end)
            )
          then
            salarie_id := rec.sid; salarie_nom := rec.snom;
            debut := slot_start; fin := slot_end;
            return next;
          end if;
          slot_start := slot_start + step;
        end loop;
        d := d + 1;
      end loop;
    end loop;
  else
    for rec in
      select h.salarie_id as sid, s.nom as snom, h.jour, h.debut as hd, h.fin as hf
      from horaires h
      join prestation_salaries ps on ps.salarie_id = h.salarie_id and ps.prestation_id = p_prestation
      join salaries s on s.id = h.salarie_id
      where s.actif and s.entreprise_id = v_ent
        and (p_salarie is null or h.salarie_id = p_salarie)
    loop
      d := greatest(p_from, current_date);
      while d <= d_max loop
        if extract(isodow from d)::int = rec.jour then
          day_start := (d::text || ' ' || rec.hd::text)::timestamp at time zone 'Europe/Paris';
          day_end   := (d::text || ' ' || rec.hf::text)::timestamp at time zone 'Europe/Paris';
          slot_start := day_start;
          while slot_start + step <= day_end loop
            slot_end := slot_start + step;
            if slot_start >= d_min_ts
              and not exists (
                select 1 from rendez_vous r
                where r.salarie_id = rec.sid and r.statut in ('confirme','demande')
                  and tstzrange(r.debut - batt, r.fin + batt) && tstzrange(slot_start, slot_end)
              )
              and not exists (
                select 1 from absences a
                where a.salarie_id = rec.sid
                  and tstzrange(a.debut, a.fin) && tstzrange(slot_start, slot_end)
              )
            then
              salarie_id := rec.sid; salarie_nom := rec.snom;
              debut := slot_start; fin := slot_end;
              return next;
            end if;
            slot_start := slot_start + step;
          end loop;
        end if;
        d := d + 1;
      end loop;
    end loop;
  end if;
end;
$function$;
