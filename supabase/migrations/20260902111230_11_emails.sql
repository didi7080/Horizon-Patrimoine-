create extension if not exists pg_net;

/* Gabarit HTML commun */
create or replace function private.email_layout(
  p_titre text, p_corps_html text, p_cta_url text, p_cta_label text
) returns text language sql immutable as $$
  select
  '<div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#0f172a">'
  || '<div style="font-weight:700;font-size:18px;margin-bottom:16px">Artisan<span style="color:#1d6f5c">RDV</span></div>'
  || '<h1 style="font-size:20px;margin:0 0 12px">' || p_titre || '</h1>'
  || p_corps_html
  || case when p_cta_url is not null then
       '<p style="margin:24px 0"><a href="' || p_cta_url ||
       '" style="background:#1d6f5c;color:#fff;text-decoration:none;padding:10px 18px;border-radius:8px;display:inline-block">'
       || coalesce(p_cta_label, 'Ouvrir') || '</a></p>'
     else '' end
  || '<p style="color:#64748b;font-size:12px;margin-top:32px">E-mail automatique — merci de ne pas répondre.</p>'
  || '</div>';
$$;

/* Envoi via Resend (no-op si la clé n'est pas configurée) */
create or replace function private.send_email(p_to text, p_subject text, p_html text)
returns void language plpgsql security definer set search_path = private, public as $$
declare v_key text; v_from text;
begin
  select value into v_key  from private.settings where key = 'resend_api_key';
  select value into v_from from private.settings where key = 'email_from';
  if v_key is null or v_key = '' or p_to is null or btrim(p_to) = '' then
    return;
  end if;
  perform net.http_post(
    url := 'https://api.resend.com/emails',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || v_key,
      'Content-Type', 'application/json'
    ),
    body := jsonb_build_object(
      'from', coalesce(v_from, 'Artisan RDV <onboarding@resend.dev>'),
      'to', p_to,
      'subject', p_subject,
      'html', p_html
    )
  );
end;
$$;

/* Trigger e-mails sur les rendez-vous */
create or replace function public.tg_rdv_email()
returns trigger language plpgsql security definer set search_path = public, private as $$
declare
  v_email text; v_nom text;
  v_prest text; v_sal text; v_ent text; v_tel text; v_slug text;
  v_site text; v_lien text; v_quand text;
begin
  select value into v_site from private.settings where key = 'site_url';
  v_site := coalesce(v_site, 'http://localhost:3000');

  select c.email, c.nom into v_email, v_nom from clients c where c.id = new.client_id;
  if v_email is null or btrim(v_email) = '' then return new; end if;

  select nom into v_prest from prestations where id = new.prestation_id;
  select nom into v_sal from salaries where id = new.salarie_id;
  select nom, telephone, slug into v_ent, v_tel, v_slug from entreprises where id = new.entreprise_id;

  v_lien := v_site || '/rdv/' || new.token;
  v_quand := to_char(new.debut at time zone 'Europe/Paris', 'FMDay FMDD FMMonth')
           || ' à ' || to_char(new.debut at time zone 'Europe/Paris', 'HH24:MI');

  if TG_OP = 'INSERT' and new.statut = 'confirme' then
    perform private.send_email(v_email, 'Rendez-vous confirmé — ' || v_ent,
      private.email_layout('Votre rendez-vous est confirmé',
        '<p>Bonjour ' || coalesce(v_nom, '') || ',</p>'
        || '<p>Votre rendez-vous pour <strong>' || coalesce(v_prest, 'une prestation')
        || '</strong> avec ' || coalesce(v_sal, 'l''équipe') || ' chez <strong>' || v_ent
        || '</strong> est confirmé :</p>'
        || '<p style="font-size:18px"><strong>' || v_quand || '</strong></p>'
        || coalesce('<p>Téléphone : ' || v_tel || '</p>', ''),
        v_lien, 'Gérer mon rendez-vous'));

  elsif TG_OP = 'UPDATE' and new.statut = 'annule' and old.statut <> 'annule' then
    perform private.send_email(v_email, 'Rendez-vous annulé — ' || v_ent,
      private.email_layout('Rendez-vous annulé',
        '<p>Bonjour ' || coalesce(v_nom, '') || ',</p>'
        || '<p>Votre rendez-vous du <strong>' || v_quand || '</strong> chez ' || v_ent
        || ' a été annulé.</p>',
        v_site || '/e/' || v_slug, 'Reprendre un rendez-vous'));

  elsif TG_OP = 'UPDATE' and new.statut = 'confirme' and new.debut <> old.debut then
    perform private.send_email(v_email, 'Rendez-vous reporté — ' || v_ent,
      private.email_layout('Nouveau créneau confirmé',
        '<p>Bonjour ' || coalesce(v_nom, '') || ',</p>'
        || '<p>Votre rendez-vous chez ' || v_ent || ' a été déplacé au :</p>'
        || '<p style="font-size:18px"><strong>' || v_quand || '</strong></p>',
        v_lien, 'Gérer mon rendez-vous'));
  end if;

  return new;
end;
$$;

drop trigger if exists rdv_email_ins on public.rendez_vous;
drop trigger if exists rdv_email_upd on public.rendez_vous;
create trigger rdv_email_ins after insert on public.rendez_vous
  for each row execute function public.tg_rdv_email();
create trigger rdv_email_upd after update on public.rendez_vous
  for each row execute function public.tg_rdv_email();

/* Rappels J-1 (déclenché par pg_cron) */
create or replace function public.envoyer_rappels()
returns void language plpgsql security definer set search_path = public, private as $$
declare rec record; v_site text; v_quand text;
begin
  select value into v_site from private.settings where key = 'site_url';
  v_site := coalesce(v_site, 'http://localhost:3000');

  for rec in
    select r.id, r.debut, r.token,
           c.email as cmail, c.nom as cnom,
           pr.nom as pnom, s.nom as snom, e.nom as enom, e.telephone as etel
    from rendez_vous r
    join clients c on c.id = r.client_id
    left join prestations pr on pr.id = r.prestation_id
    left join salaries s on s.id = r.salarie_id
    join entreprises e on e.id = r.entreprise_id
    where r.statut = 'confirme'
      and not r.rappel_envoye
      and c.email is not null and btrim(c.email) <> ''
      and r.debut >= now()
      and r.debut < now() + interval '36 hours'
  loop
    v_quand := to_char(rec.debut at time zone 'Europe/Paris', 'FMDay FMDD FMMonth')
             || ' à ' || to_char(rec.debut at time zone 'Europe/Paris', 'HH24:MI');
    perform private.send_email(rec.cmail, 'Rappel : rendez-vous à venir — ' || rec.enom,
      private.email_layout('Rappel de rendez-vous',
        '<p>Bonjour ' || coalesce(rec.cnom, '') || ',</p>'
        || '<p>Petit rappel : rendez-vous pour <strong>' || coalesce(rec.pnom, 'une prestation')
        || '</strong> avec ' || coalesce(rec.snom, 'l''équipe') || ' chez <strong>' || rec.enom
        || '</strong>.</p>'
        || '<p style="font-size:18px"><strong>' || v_quand || '</strong></p>'
        || coalesce('<p>Un empêchement ? Appelez le ' || rec.etel || ' ou gérez votre rendez-vous ci-dessous.</p>', ''),
        v_site || '/rdv/' || rec.token, 'Gérer mon rendez-vous'));
    update rendez_vous set rappel_envoye = true where id = rec.id;
  end loop;
end;
$$;
