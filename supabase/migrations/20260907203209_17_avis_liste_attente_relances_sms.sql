alter table public.rendez_vous
  add column if not exists relance_envoyee boolean not null default false,
  add column if not exists avis_demande boolean not null default false;

/* ================= Avis clients ================= */
create table public.avis (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references public.entreprises(id) on delete cascade,
  rdv_id uuid unique references public.rendez_vous(id) on delete set null,
  salarie_id uuid references public.salaries(id) on delete set null,
  note int not null check (note between 1 and 5),
  commentaire text,
  auteur_nom text,
  publie boolean not null default true,
  created_at timestamptz not null default now()
);
create index idx_avis_entreprise on public.avis (entreprise_id) where publie;

alter table public.avis enable row level security;
create policy "avis publiés visibles par tous"
  on public.avis for select using (publie or public.is_member(entreprise_id));
create policy "avis gérés par les membres"
  on public.avis for update using (public.is_member(entreprise_id));
create policy "avis supprimables par un admin"
  on public.avis for delete using (public.is_admin(entreprise_id));

create or replace function public.laisser_avis(
  p_token uuid, p_note int, p_commentaire text
) returns void language plpgsql security definer set search_path = public as $$
declare r rendez_vous;
begin
  select * into r from rendez_vous where token = p_token;
  if r.id is null then raise exception 'Rendez-vous introuvable'; end if;
  if r.statut <> 'honore' then raise exception 'Avis possible seulement après le rendez-vous'; end if;
  if exists (select 1 from avis where rdv_id = r.id) then
    raise exception 'Un avis a déjà été déposé pour ce rendez-vous';
  end if;
  if p_note < 1 or p_note > 5 then raise exception 'Note invalide'; end if;

  insert into avis (entreprise_id, rdv_id, salarie_id, note, commentaire, auteur_nom)
  select r.entreprise_id, r.id, r.salarie_id, p_note, nullif(btrim(p_commentaire), ''),
         (select nom from clients c where c.id = r.client_id);
end;
$$;
grant execute on function public.laisser_avis(uuid, int, text) to anon, authenticated;

create or replace function public.avis_entreprise(p_slug text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'moyenne', round(avg(a.note)::numeric, 1),
    'nombre', count(*),
    'liste', coalesce(jsonb_agg(
      jsonb_build_object('note', a.note, 'commentaire', a.commentaire,
        'auteur', a.auteur_nom, 'date', a.created_at)
      order by a.created_at desc
    ) filter (where a.commentaire is not null), '[]'::jsonb)
  )
  from avis a
  join entreprises e on e.id = a.entreprise_id
  where e.slug = p_slug and a.publie;
$$;
grant execute on function public.avis_entreprise(text) to anon, authenticated;

/* ================= Liste d'attente ================= */
create table public.liste_attente (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references public.entreprises(id) on delete cascade,
  prestation_id uuid references public.prestations(id) on delete cascade,
  salarie_id uuid references public.salaries(id) on delete set null,
  client_nom text not null,
  client_email text,
  client_tel text,
  cree_le timestamptz not null default now(),
  notifie_le timestamptz
);
create index idx_attente_ent on public.liste_attente (entreprise_id) where notifie_le is null;

alter table public.liste_attente enable row level security;
create policy "liste d'attente visible par les membres"
  on public.liste_attente for select using (public.is_member(entreprise_id));
create policy "liste d'attente gérée par les membres"
  on public.liste_attente for delete using (public.is_member(entreprise_id));

create or replace function public.rejoindre_liste_attente(
  p_entreprise uuid, p_prestation uuid, p_salarie uuid,
  p_nom text, p_email text, p_tel text
) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.entreprise_active(p_entreprise) then
    raise exception 'Indisponible';
  end if;
  insert into liste_attente (entreprise_id, prestation_id, salarie_id, client_nom, client_email, client_tel)
  values (p_entreprise, p_prestation, nullif(p_salarie, null),
          p_nom, nullif(btrim(p_email), ''), nullif(btrim(p_tel), ''));
end;
$$;
grant execute on function public.rejoindre_liste_attente(uuid,uuid,uuid,text,text,text) to anon, authenticated;

/* ================= SMS (Brevo) ================= */
insert into private.settings (key, value) values
  ('sms_api_key', ''), ('sms_from', 'ArtisanRDV')
on conflict (key) do nothing;

create or replace function private.send_sms(p_to text, p_texte text)
returns void language plpgsql security definer set search_path = private as $$
declare v_key text; v_from text; v_num text;
begin
  select value into v_key from settings where key = 'sms_api_key';
  select value into v_from from settings where key = 'sms_from';
  if v_key is null or v_key = '' or p_to is null or btrim(p_to) = '' then return; end if;

  v_num := regexp_replace(p_to, '[^0-9+]', '', 'g');
  if left(v_num, 1) = '0' then v_num := '+33' || substring(v_num from 2); end if;

  perform net.http_post(
    url := 'https://api.brevo.com/v3/transactionalSMS/sms',
    headers := jsonb_build_object('api-key', v_key, 'Content-Type', 'application/json', 'accept', 'application/json'),
    body := jsonb_build_object('type', 'transactional', 'sender', coalesce(v_from, 'ArtisanRDV'),
      'recipient', v_num, 'content', p_texte)
  );
end;
$$;

/* Rappels J-1 : e-mail + SMS si activé */
create or replace function public.envoyer_rappels()
returns void language plpgsql security definer set search_path = public, private as $$
declare rec record; v_site text; v_quand text;
begin
  select value into v_site from private.settings where key = 'site_url';
  v_site := coalesce(v_site, 'http://localhost:3000');

  for rec in
    select r.id, r.debut, r.token,
           c.email as cmail, c.nom as cnom, c.telephone as ctel,
           pr.nom as pnom, s.nom as snom, e.nom as enom, e.telephone as etel,
           e.sms_actif
    from rendez_vous r
    join clients c on c.id = r.client_id
    left join prestations pr on pr.id = r.prestation_id
    left join salaries s on s.id = r.salarie_id
    join entreprises e on e.id = r.entreprise_id
    where r.statut = 'confirme' and not r.rappel_envoye
      and r.debut >= now() and r.debut < now() + interval '36 hours'
  loop
    v_quand := to_char(rec.debut at time zone 'Europe/Paris', 'FMDay FMDD FMMonth')
             || ' à ' || to_char(rec.debut at time zone 'Europe/Paris', 'HH24:MI');

    if rec.cmail is not null and btrim(rec.cmail) <> '' then
      perform private.send_email(rec.cmail, 'Rappel : rendez-vous à venir — ' || rec.enom,
        private.email_layout('Rappel de rendez-vous',
          '<p>Bonjour ' || coalesce(rec.cnom, '') || ',</p><p>Rendez-vous pour <strong>'
          || coalesce(rec.pnom, 'une prestation') || '</strong> avec ' || coalesce(rec.snom, 'l''équipe')
          || ' chez <strong>' || rec.enom || '</strong>.</p><p style="font-size:18px"><strong>'
          || v_quand || '</strong></p>'
          || coalesce('<p>Empêchement ? Appelez le ' || rec.etel || ' ou gérez ci-dessous.</p>', ''),
          v_site || '/rdv/' || rec.token, 'Gérer mon rendez-vous'));
    end if;

    if rec.sms_actif and rec.ctel is not null and btrim(rec.ctel) <> '' then
      perform private.send_sms(rec.ctel,
        'Rappel ' || rec.enom || ' : RDV ' || v_quand || '. Gerer : ' || v_site || '/rdv/' || rec.token);
    end if;

    update rendez_vous set rappel_envoye = true where id = rec.id;
  end loop;
end;
$$;
revoke execute on function public.envoyer_rappels() from public, anon, authenticated;

/* Relances de récurrence (entretien annuel, etc.) */
create or replace function public.envoyer_relances()
returns void language plpgsql security definer set search_path = public, private as $$
declare rec record; v_site text;
begin
  select value into v_site from private.settings where key = 'site_url';
  v_site := coalesce(v_site, 'http://localhost:3000');

  for rec in
    select r.id, c.email as cmail, c.nom as cnom,
           pr.nom as pnom, pr.id as pid, e.nom as enom, e.slug as eslug
    from rendez_vous r
    join prestations pr on pr.id = r.prestation_id
    join entreprises e on e.id = r.entreprise_id
    join clients c on c.id = r.client_id
    where r.statut = 'honore' and not r.relance_envoyee
      and pr.relance_jours is not null
      and c.email is not null and btrim(c.email) <> ''
      and (r.debut + make_interval(days => pr.relance_jours)) <= now()
      and (r.debut + make_interval(days => pr.relance_jours)) > now() - interval '3 days'
      and not exists (
        select 1 from rendez_vous x
        where x.client_id = r.client_id and x.prestation_id = r.prestation_id
          and x.statut in ('confirme','demande') and x.debut > now()
      )
  loop
    perform private.send_email(rec.cmail, 'Il est temps de reprendre rendez-vous — ' || rec.enom,
      private.email_layout('Pensez à votre ' || lower(rec.pnom),
        '<p>Bonjour ' || coalesce(rec.cnom, '') || ',</p><p>Cela fait un moment depuis votre dernier «&nbsp;'
        || rec.pnom || '&nbsp;» chez ' || rec.enom || '. Reprenez rendez-vous quand vous voulez :</p>',
        v_site || '/e/' || rec.eslug, 'Prendre rendez-vous'));
    update rendez_vous set relance_envoyee = true where id = rec.id;
  end loop;
end;
$$;
revoke execute on function public.envoyer_relances() from public, anon, authenticated;
