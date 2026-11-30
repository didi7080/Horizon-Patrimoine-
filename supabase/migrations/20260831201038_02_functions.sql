-- Helpers pour les policies RLS
create or replace function public.is_member(e uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists(select 1 from memberships m where m.entreprise_id = e and m.profile_id = auth.uid());
$$;

create or replace function public.is_admin(e uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists(
    select 1 from memberships m
    where m.entreprise_id = e and m.profile_id = auth.uid() and m.role in ('owner','admin')
  );
$$;

-- Création automatique du profil à l'inscription
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, phone)
  values (new.id, new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'phone')
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Créer une entreprise + rattacher le créateur comme owner
create or replace function public.creer_entreprise(
  p_nom text,
  p_slug text,
  p_metier text,
  p_ville text,
  p_code_postal text,
  p_adresse text,
  p_telephone text,
  p_nb_salaries int
) returns public.entreprises
language plpgsql security definer set search_path = public as $$
declare
  v_ent public.entreprises;
begin
  if auth.uid() is null then
    raise exception 'Authentification requise';
  end if;
  if coalesce(p_nb_salaries, 0) < 4 then
    raise exception 'La plateforme est réservée aux entreprises d''au moins 4 salariés';
  end if;
  if exists (select 1 from entreprises where slug = p_slug) then
    raise exception 'Cet identifiant d''URL est déjà pris';
  end if;

  insert into profiles (id) values (auth.uid()) on conflict (id) do nothing;

  insert into entreprises (slug, nom, metier, ville, code_postal, adresse, telephone, nb_salaries, created_by)
  values (lower(p_slug), p_nom, p_metier, p_ville, p_code_postal, p_adresse, p_telephone, p_nb_salaries, auth.uid())
  returning * into v_ent;

  insert into memberships (entreprise_id, profile_id, role)
  values (v_ent.id, auth.uid(), 'owner');

  return v_ent;
end;
$$;

-- Créneaux disponibles pour une prestation (et éventuellement un salarié)
create or replace function public.creneaux_disponibles(
  p_prestation uuid,
  p_salarie uuid,
  p_from date,
  p_to date
) returns table(salarie_id uuid, salarie_nom text, debut timestamptz, fin timestamptz)
language plpgsql stable security definer set search_path = public as $$
declare
  v_duree int;
  v_ent uuid;
  step interval;
  rec record;
  d date;
  day_start timestamptz;
  day_end timestamptz;
  slot_start timestamptz;
  slot_end timestamptz;
begin
  select duree_min, entreprise_id into v_duree, v_ent
  from prestations where id = p_prestation and actif;
  if v_duree is null then return; end if;
  step := make_interval(mins => v_duree);

  for rec in
    select h.salarie_id as sid, s.nom as snom, h.jour, h.debut as hd, h.fin as hf
    from horaires h
    join prestation_salaries ps on ps.salarie_id = h.salarie_id and ps.prestation_id = p_prestation
    join salaries s on s.id = h.salarie_id
    where s.actif and s.entreprise_id = v_ent
      and (p_salarie is null or h.salarie_id = p_salarie)
  loop
    d := greatest(p_from, current_date);
    while d <= p_to loop
      if extract(isodow from d)::int = rec.jour then
        day_start := (d::text || ' ' || rec.hd::text)::timestamp at time zone 'Europe/Paris';
        day_end   := (d::text || ' ' || rec.hf::text)::timestamp at time zone 'Europe/Paris';
        slot_start := day_start;
        while slot_start + step <= day_end loop
          slot_end := slot_start + step;
          if slot_start > now()
            and not exists (
              select 1 from rendez_vous r
              where r.salarie_id = rec.sid and r.statut = 'confirme'
                and tstzrange(r.debut, r.fin) && tstzrange(slot_start, slot_end)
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
end;
$$;

-- Réserver un rendez-vous (flux public ou interne)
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
  v_rdv uuid;
  v_interne boolean := false;
  v_type text := 'externe';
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

  if auth.uid() is not null and exists (
    select 1 from memberships m
    where m.entreprise_id = p_entreprise and m.profile_id = auth.uid()
  ) then
    v_interne := true;
    v_type := 'interne';
  end if;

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

grant execute on function public.creer_entreprise(text,text,text,text,text,text,text,int) to authenticated;
grant execute on function public.creneaux_disponibles(uuid,uuid,date,date) to anon, authenticated;
grant execute on function public.reserver_rdv(uuid,uuid,uuid,timestamptz,text,text,text,text) to anon, authenticated;
