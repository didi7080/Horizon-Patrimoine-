create or replace function public.tg_rdv_email()
returns trigger language plpgsql security definer set search_path = public, private as $$
declare
  v_email text; v_nom text;
  v_prest text; v_sal text; v_ent text; v_tel text; v_slug text; v_ent_email text;
  v_site text; v_lien text; v_quand text; v_dash text;
begin
  select value into v_site from private.settings where key = 'site_url';
  v_site := coalesce(v_site, 'http://localhost:3000');
  v_dash := v_site || '/dashboard';

  select c.email, c.nom into v_email, v_nom from clients c where c.id = new.client_id;

  select nom into v_prest from prestations where id = new.prestation_id;
  select nom into v_sal from salaries where id = new.salarie_id;
  select nom, telephone, slug, email into v_ent, v_tel, v_slug, v_ent_email
  from entreprises where id = new.entreprise_id;

  v_lien := v_site || '/rdv/' || new.token;
  v_quand := to_char(new.debut at time zone 'Europe/Paris', 'FMDay FMDD FMMonth')
           || ' à ' || to_char(new.debut at time zone 'Europe/Paris', 'HH24:MI');

  /* --- Client --- */
  if v_email is not null and btrim(v_email) <> '' then
    if TG_OP = 'INSERT' and new.statut = 'confirme' then
      perform private.send_email(v_email, 'Rendez-vous confirmé — ' || v_ent,
        private.email_layout('Votre rendez-vous est confirmé',
          '<p>Bonjour ' || coalesce(v_nom, '') || ',</p><p>Rendez-vous pour <strong>'
          || coalesce(v_prest, 'une prestation') || '</strong> avec ' || coalesce(v_sal, 'l''équipe')
          || ' chez <strong>' || v_ent || '</strong> :</p><p style="font-size:18px"><strong>'
          || v_quand || '</strong></p>' || coalesce('<p>Téléphone : ' || v_tel || '</p>', ''),
          v_lien, 'Gérer mon rendez-vous'));

    elsif TG_OP = 'INSERT' and new.statut = 'demande' then
      perform private.send_email(v_email, 'Demande de rendez-vous reçue — ' || v_ent,
        private.email_layout('Demande bien reçue',
          '<p>Bonjour ' || coalesce(v_nom, '') || ',</p><p>Votre demande pour <strong>'
          || coalesce(v_prest, 'une prestation') || '</strong> le <strong>' || v_quand
          || '</strong> a été transmise à ' || v_ent
          || '. Vous recevrez un e-mail dès qu''elle est confirmée.</p>',
          v_lien, 'Suivre ma demande'));

    elsif TG_OP = 'UPDATE' and new.statut = 'confirme' and old.statut = 'demande' then
      perform private.send_email(v_email, 'Rendez-vous confirmé — ' || v_ent,
        private.email_layout('Votre rendez-vous est confirmé',
          '<p>Bonjour ' || coalesce(v_nom, '') || ',</p><p>' || v_ent
          || ' a confirmé votre rendez-vous du <strong>' || v_quand || '</strong>.</p>',
          v_lien, 'Gérer mon rendez-vous'));

    elsif TG_OP = 'UPDATE' and new.statut = 'annule' and old.statut <> 'annule' then
      perform private.send_email(v_email,
        case when old.statut = 'demande' then 'Demande de rendez-vous refusée — ' else 'Rendez-vous annulé — ' end || v_ent,
        private.email_layout(
          case when old.statut = 'demande' then 'Demande non retenue' else 'Rendez-vous annulé' end,
          '<p>Bonjour ' || coalesce(v_nom, '') || ',</p><p>Le rendez-vous du <strong>' || v_quand
          || '</strong> chez ' || v_ent || ' n''aura pas lieu.</p>',
          v_site || '/e/' || v_slug, 'Reprendre un rendez-vous'));

    elsif TG_OP = 'UPDATE' and new.statut = 'confirme' and new.debut <> old.debut then
      perform private.send_email(v_email, 'Rendez-vous reporté — ' || v_ent,
        private.email_layout('Nouveau créneau confirmé',
          '<p>Bonjour ' || coalesce(v_nom, '') || ',</p><p>Votre rendez-vous chez ' || v_ent
          || ' est déplacé au :</p><p style="font-size:18px"><strong>' || v_quand || '</strong></p>',
          v_lien, 'Gérer mon rendez-vous'));
    end if;
  end if;

  /* --- Artisan : nouvelle réservation / nouvelle demande --- */
  if TG_OP = 'INSERT' and v_ent_email is not null and btrim(v_ent_email) <> '' then
    if new.statut = 'demande' then
      perform private.send_email(v_ent_email, 'Nouvelle demande de rendez-vous',
        private.email_layout('Une demande à valider',
          '<p><strong>' || coalesce(v_prest, 'Prestation') || '</strong> — ' || v_quand
          || '<br>' || coalesce(v_nom, 'Client') || coalesce(' · ' || v_tel, '') || '</p>'
          || '<p>Acceptez ou refusez depuis votre agenda.</p>',
          v_dash, 'Ouvrir l''agenda'));
    elsif new.statut = 'confirme' then
      perform private.send_email(v_ent_email, 'Nouveau rendez-vous — ' || v_quand,
        private.email_layout('Nouveau rendez-vous',
          '<p><strong>' || coalesce(v_prest, 'Prestation') || '</strong> avec '
          || coalesce(v_sal, '') || '<br>' || v_quand
          || '<br>' || coalesce(v_nom, 'Client') || coalesce(' · ' || v_tel, '') || '</p>',
          v_dash, 'Voir l''agenda'));
    end if;
  end if;

  return new;
end;
$$;
revoke execute on function public.tg_rdv_email() from public, anon, authenticated;

/* Récap quotidien du lendemain, envoyé à l'artisan à 18h UTC */
create or replace function public.envoyer_recap_quotidien()
returns void language plpgsql security definer set search_path = public, private as $$
declare e record; corps text; n int; v_site text;
begin
  select value into v_site from private.settings where key = 'site_url';
  v_site := coalesce(v_site, 'http://localhost:3000');

  for e in
    select ent.id, ent.nom, ent.email
    from entreprises ent
    where ent.recap_actif and ent.email is not null and btrim(ent.email) <> ''
  loop
    corps := '';
    n := 0;
    for corps in
      select string_agg(
        '<tr><td style="padding:4px 10px 4px 0"><strong>'
        || to_char(r.debut at time zone 'Europe/Paris', 'HH24:MI') || '</strong></td>'
        || '<td style="padding:4px 0">' || coalesce(p.nom, 'RDV') || ' — '
        || coalesce(c.nom, 'client') || coalesce(' · ' || c.telephone, '')
        || ' <span style="color:#64748b">(' || coalesce(s.nom, '') || ')</span></td></tr>',
        '' order by r.debut)
      from rendez_vous r
      left join prestations p on p.id = r.prestation_id
      left join salaries s on s.id = r.salarie_id
      left join clients c on c.id = r.client_id
      where r.entreprise_id = e.id
        and r.statut = 'confirme'
        and (r.debut at time zone 'Europe/Paris')::date
            = ((now() at time zone 'Europe/Paris')::date + 1)
    loop end loop;

    select count(*) into n from rendez_vous r
    where r.entreprise_id = e.id and r.statut = 'confirme'
      and (r.debut at time zone 'Europe/Paris')::date
          = ((now() at time zone 'Europe/Paris')::date + 1);

    if n > 0 then
      perform private.send_email(e.email,
        'Demain : ' || n || ' rendez-vous',
        private.email_layout('Vos rendez-vous de demain',
          '<table style="border-collapse:collapse;font-size:14px">' || corps || '</table>',
          v_site || '/dashboard', 'Ouvrir l''agenda'));
    end if;
  end loop;
end;
$$;
revoke execute on function public.envoyer_recap_quotidien() from public, anon, authenticated;
