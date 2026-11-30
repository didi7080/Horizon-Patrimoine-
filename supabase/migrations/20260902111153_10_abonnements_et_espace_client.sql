/* ============ Schéma privé + réglages ============ */
create schema if not exists private;
revoke all on schema private from public;

create table if not exists private.settings (
  key text primary key,
  value text
);

insert into private.settings (key, value) values
  ('sync_secret', encode(gen_random_bytes(24), 'hex')),
  ('resend_api_key', ''),
  ('email_from', 'Artisan RDV <onboarding@resend.dev>'),
  ('site_url', 'http://localhost:3000')
on conflict (key) do nothing;

/* ============ Abonnements ============ */
create type public.statut_abonnement as enum ('essai','actif','impaye','annule');

create table public.abonnements (
  entreprise_id uuid primary key references public.entreprises(id) on delete cascade,
  statut public.statut_abonnement not null default 'essai',
  essai_fin timestamptz not null default (now() + interval '14 days'),
  stripe_customer_id text,
  stripe_subscription_id text,
  periode_fin timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.abonnements enable row level security;
create policy "abonnement visible par les membres"
  on public.abonnements for select using (public.is_member(entreprise_id));

-- lignes pour les entreprises déjà créées
insert into public.abonnements (entreprise_id) 
select id from public.entreprises
on conflict (entreprise_id) do nothing;

create or replace function public.entreprise_active(e uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((
    select case a.statut
      when 'actif'  then true
      when 'essai'  then a.essai_fin > now()
      when 'impaye' then coalesce(a.periode_fin, now()) > now() - interval '7 days'
      else false
    end
    from abonnements a where a.entreprise_id = e
  ), false);
$$;
grant execute on function public.entreprise_active(uuid) to anon, authenticated;

-- synchronisation depuis Stripe (route webhook, protégée par un secret partagé)
create or replace function public.sync_abonnement(
  p_secret text,
  p_entreprise uuid,
  p_statut text,
  p_customer text default null,
  p_subscription text default null,
  p_periode_fin timestamptz default null
) returns void
language plpgsql security definer set search_path = public, private as $$
begin
  if p_secret is null
     or p_secret <> coalesce((select value from private.settings where key = 'sync_secret'), '\x00') then
    raise exception 'Non autorisé';
  end if;
  update abonnements set
    statut = p_statut::statut_abonnement,
    stripe_customer_id = coalesce(p_customer, stripe_customer_id),
    stripe_subscription_id = coalesce(p_subscription, stripe_subscription_id),
    periode_fin = coalesce(p_periode_fin, periode_fin),
    updated_at = now()
  where entreprise_id = p_entreprise;
end;
$$;
grant execute on function public.sync_abonnement(text,uuid,text,text,text,timestamptz) to anon, authenticated;

/* ============ creer_entreprise : + ligne d'abonnement (essai 14 j) ============ */
create or replace function public.creer_entreprise(
  p_nom text,
  p_slug text,
  p_metier text,
  p_ville text,
  p_code_postal text,
  p_adresse text,
  p_telephone text,
  p_nb_salaries int default 1
) returns public.entreprises
language plpgsql security definer set search_path = public as $$
declare
  v_ent public.entreprises;
  v_slug text := lower(regexp_replace(coalesce(nullif(trim(p_slug), ''), p_nom), '[^a-z0-9]+', '-', 'g'));
begin
  if auth.uid() is null then
    raise exception 'Authentification requise';
  end if;

  v_slug := trim(both '-' from v_slug);
  if v_slug = '' then v_slug := 'entreprise'; end if;
  if exists (select 1 from entreprises where slug = v_slug) then
    v_slug := v_slug || '-' || substr(gen_random_uuid()::text, 1, 6);
  end if;

  insert into profiles (id) values (auth.uid()) on conflict (id) do nothing;

  insert into entreprises (slug, nom, metier, ville, code_postal, adresse, telephone, nb_salaries, created_by)
  values (v_slug, p_nom, p_metier, p_ville, p_code_postal, p_adresse, p_telephone,
          greatest(coalesce(p_nb_salaries, 1), 0), auth.uid())
  returning * into v_ent;

  insert into memberships (entreprise_id, profile_id, role)
  values (v_ent.id, auth.uid(), 'owner');

  insert into abonnements (entreprise_id) values (v_ent.id)
  on conflict (entreprise_id) do nothing;

  return v_ent;
end;
$$;

/* ============ reserver_rdv : bloqué si l'entreprise n'est pas active ============ */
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
  returning id into v_rdv;

  return v_rdv;
end;
$$;

/* ============ Espace client : jeton de gestion du RDV ============ */
alter table public.rendez_vous add column if not exists token uuid not null default gen_random_uuid();
create unique index if not exists idx_rdv_token on public.rendez_vous(token);
alter table public.rendez_vous add column if not exists rappel_envoye boolean not null default false;

create or replace function public.rdv_par_token(p_token uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'statut', r.statut,
    'debut', r.debut,
    'fin', r.fin,
    'notes', r.notes,
    'prestation_id', r.prestation_id,
    'salarie_id', r.salarie_id,
    'entreprise_id', r.entreprise_id,
    'prestation_nom', pr.nom,
    'prestation_duree', pr.duree_min,
    'salarie_nom', s.nom,
    'entreprise_nom', e.nom,
    'entreprise_slug', e.slug,
    'entreprise_tel', e.telephone,
    'client_nom', c.nom
  )
  from rendez_vous r
  join entreprises e on e.id = r.entreprise_id
  left join prestations pr on pr.id = r.prestation_id
  left join salaries s on s.id = r.salarie_id
  left join clients c on c.id = r.client_id
  where r.token = p_token;
$$;
grant execute on function public.rdv_par_token(uuid) to anon, authenticated;

create or replace function public.annuler_rdv_public(p_token uuid)
returns void language plpgsql security definer set search_path = public as $$
declare r public.rendez_vous;
begin
  select * into r from rendez_vous where token = p_token;
  if r.id is null then raise exception 'Rendez-vous introuvable'; end if;
  if r.statut <> 'confirme' then raise exception 'Ce rendez-vous ne peut plus être modifié'; end if;
  if r.debut < now() then raise exception 'Ce rendez-vous est déjà passé'; end if;
  update rendez_vous set statut = 'annule' where id = r.id;
end;
$$;
grant execute on function public.annuler_rdv_public(uuid) to anon, authenticated;

create or replace function public.reporter_rdv_public(p_token uuid, p_nouveau_debut timestamptz)
returns void language plpgsql security definer set search_path = public as $$
declare
  r public.rendez_vous;
  v_duree int;
  v_fin timestamptz;
begin
  select * into r from rendez_vous where token = p_token;
  if r.id is null then raise exception 'Rendez-vous introuvable'; end if;
  if r.statut <> 'confirme' then raise exception 'Ce rendez-vous ne peut plus être modifié'; end if;
  if r.debut < now() then raise exception 'Ce rendez-vous est déjà passé'; end if;
  if p_nouveau_debut < now() then raise exception 'Ce créneau est déjà passé'; end if;

  select duree_min into v_duree from prestations where id = r.prestation_id;
  v_duree := coalesce(v_duree, (extract(epoch from (r.fin - r.debut)) / 60)::int);
  v_fin := p_nouveau_debut + make_interval(mins => v_duree);

  if not exists (
    select 1 from horaires h
    where h.salarie_id = r.salarie_id
      and h.jour = extract(isodow from (p_nouveau_debut at time zone 'Europe/Paris'))::int
      and (p_nouveau_debut at time zone 'Europe/Paris')::time >= h.debut
      and (v_fin at time zone 'Europe/Paris')::time <= h.fin
  ) then raise exception 'Ce créneau est hors des horaires de travail'; end if;

  if exists (
    select 1 from rendez_vous x
    where x.salarie_id = r.salarie_id and x.statut = 'confirme' and x.id <> r.id
      and tstzrange(x.debut, x.fin) && tstzrange(p_nouveau_debut, v_fin)
  ) then raise exception 'Ce créneau vient d''être réservé'; end if;

  if exists (
    select 1 from absences a
    where a.salarie_id = r.salarie_id
      and tstzrange(a.debut, a.fin) && tstzrange(p_nouveau_debut, v_fin)
  ) then raise exception 'Le salarié est indisponible sur ce créneau'; end if;

  update rendez_vous
  set debut = p_nouveau_debut, fin = v_fin, rappel_envoye = false
  where id = r.id;
end;
$$;
grant execute on function public.reporter_rdv_public(uuid, timestamptz) to anon, authenticated;

/* démo : l'entreprise de démonstration reste toujours active */
update public.abonnements set statut = 'actif'
where entreprise_id = (select id from public.entreprises where slug = 'bati-pro');
