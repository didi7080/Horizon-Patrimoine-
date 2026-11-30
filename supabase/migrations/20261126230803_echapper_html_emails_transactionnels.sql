-- Échappe tout texte saisi par un utilisateur (nom client, nom entreprise,
-- nom prestation/salarié, commentaire d'avis, message de rappel...) avant de
-- l'insérer dans le HTML d'un e-mail transactionnel. Jusqu'ici ce texte était
-- concaténé brut : un nom de réservation du type "<script>...</script>"
-- s'exécutait tel quel dans la messagerie du destinataire (y compris côté
-- artisan, via le formulaire de réservation public, sans compte requis).
create or replace function private.html_escape(p_texte text)
returns text
language sql
immutable
set search_path to ''
as $function$
  select case when p_texte is null then null else
    replace(replace(replace(replace(replace(p_texte, '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;'), '''', '&#39;')
  end;
$function$;

create or replace function public.envoyer_relances_factures()
 returns void
 language plpgsql
 security definer
 set search_path to 'public', 'private'
as $function$
declare rec record; v_site text; v_total_ttc numeric;
begin
  select value into v_site from private.settings where key = 'site_url';
  v_site := coalesce(v_site, 'http://localhost:3000');

  for rec in
    select d.id, d.numero, d.client_nom, d.client_email, d.date_echeance, d.lignes, e.nom as enom
    from documents d
    join entreprises e on e.id = d.entreprise_id
    where d.type = 'facture' and d.statut = 'envoyee' and not d.relance_envoyee
      and d.date_echeance is not null and d.date_echeance < current_date
      and d.client_email is not null and btrim(d.client_email) <> ''
  loop
    select coalesce(sum(round((le->>'quantite')::numeric * (le->>'prixUnitaireCents')::numeric)
                       * (1 + (le->>'tauxTva')::numeric / 100)), 0) / 100.0
      into v_total_ttc
      from jsonb_array_elements(rec.lignes) le;

    perform private.send_email(
      rec.client_email,
      'Relance : facture ' || rec.numero || ' en attente de règlement',
      private.email_layout(
        'Facture en attente de règlement',
        '<p>Bonjour ' || coalesce(private.html_escape(rec.client_nom), '') || ',</p><p>Nous vous rappelons que la facture '
        || rec.numero || ' (' || to_char(round(v_total_ttc, 2), 'FM999999990.00') || ' € TTC), émise par '
        || private.html_escape(rec.enom) || ', reste à ce jour impayée'
        || ' (échéance du ' || to_char(rec.date_echeance, 'DD/MM/YYYY') || ')'
        || '. Merci de bien vouloir procéder au règlement dans les meilleurs délais.</p>',
        null,
        null
      )
    );
    update documents set relance_envoyee = true where id = rec.id;
  end loop;
end;
$function$;

create or replace function public.repondre_devis_public(p_token uuid, p_accepter boolean)
 returns void
 language plpgsql
 security definer
 set search_path to 'public', 'private'
as $function$
declare d public.documents; e public.entreprises; v_site text; v_statut text;
begin
  select * into d from documents where token = p_token and type = 'devis';
  if d.id is null then raise exception 'Devis introuvable'; end if;
  if d.statut not in ('brouillon', 'envoye') then
    raise exception 'Ce devis a déjà reçu une réponse.';
  end if;

  v_statut := case when p_accepter then 'accepte' else 'refuse' end;
  update documents set statut = v_statut, updated_at = now() where id = d.id;

  select * into e from entreprises where id = d.entreprise_id;
  if e.email is not null and btrim(e.email) <> '' then
    select value into v_site from private.settings where key = 'site_url';
    v_site := coalesce(v_site, 'http://localhost:3000');
    perform private.send_email(
      e.email,
      (case when p_accepter then 'Devis accepté — ' else 'Devis refusé — ' end) || d.numero,
      private.email_layout(
        case when p_accepter then 'Votre client a accepté le devis' else 'Votre client a refusé le devis' end,
        '<p>' || coalesce(private.html_escape(d.client_nom), 'Votre client') || ' a ' || (case when p_accepter then 'accepté' else 'refusé' end)
        || ' le devis ' || d.numero || '.</p>',
        v_site || '/dashboard/documents/' || d.id,
        'Voir le devis'
      )
    );
  end if;
end;
$function$;

create or replace function public.envoyer_rappels()
 returns void
 language plpgsql
 security definer
 set search_path to 'public', 'private'
as $function$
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
          '<p>Bonjour ' || coalesce(private.html_escape(rec.cnom), '') || ',</p><p>Rendez-vous pour <strong>'
          || coalesce(private.html_escape(rec.pnom), 'une prestation') || '</strong> avec ' || coalesce(private.html_escape(rec.snom), 'l''équipe')
          || ' chez <strong>' || private.html_escape(rec.enom) || '</strong>.</p><p style="font-size:18px"><strong>'
          || v_quand || '</strong></p>'
          || coalesce('<p>Empêchement ? Appelez le ' || private.html_escape(rec.etel) || ' ou gérez ci-dessous.</p>', ''),
          v_site || '/rdv/' || rec.token, 'Gérer mon rendez-vous'));
    end if;

    if rec.sms_actif and rec.ctel is not null and btrim(rec.ctel) <> '' then
      perform private.send_sms(rec.ctel,
        'Rappel ' || rec.enom || ' : RDV ' || v_quand || '. Gerer : ' || v_site || '/rdv/' || rec.token);
    end if;

    update rendez_vous set rappel_envoye = true where id = rec.id;
  end loop;
end;
$function$;

create or replace function public.tg_rdv_email()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public', 'private'
as $function$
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
          '<p>Bonjour ' || coalesce(private.html_escape(v_nom), '') || ',</p><p>Rendez-vous pour <strong>'
          || coalesce(private.html_escape(v_prest), 'une prestation') || '</strong> avec ' || coalesce(private.html_escape(v_sal), 'l''équipe')
          || ' chez <strong>' || private.html_escape(v_ent) || '</strong> :</p><p style="font-size:18px"><strong>'
          || v_quand || '</strong></p>' || coalesce('<p>Téléphone : ' || private.html_escape(v_tel) || '</p>', ''),
          v_lien, 'Gérer mon rendez-vous'));

    elsif TG_OP = 'INSERT' and new.statut = 'demande' then
      perform private.send_email(v_email, 'Demande de rendez-vous reçue — ' || v_ent,
        private.email_layout('Demande bien reçue',
          '<p>Bonjour ' || coalesce(private.html_escape(v_nom), '') || ',</p><p>Votre demande pour <strong>'
          || coalesce(private.html_escape(v_prest), 'une prestation') || '</strong> le <strong>' || v_quand
          || '</strong> a été transmise à ' || private.html_escape(v_ent)
          || '. Vous recevrez un e-mail dès qu''elle est confirmée.</p>',
          v_lien, 'Suivre ma demande'));

    elsif TG_OP = 'UPDATE' and new.statut = 'confirme' and old.statut = 'demande' then
      perform private.send_email(v_email, 'Rendez-vous confirmé — ' || v_ent,
        private.email_layout('Votre rendez-vous est confirmé',
          '<p>Bonjour ' || coalesce(private.html_escape(v_nom), '') || ',</p><p>' || private.html_escape(v_ent)
          || ' a confirmé votre rendez-vous du <strong>' || v_quand || '</strong>.</p>',
          v_lien, 'Gérer mon rendez-vous'));

    elsif TG_OP = 'UPDATE' and new.statut = 'annule' and old.statut <> 'annule' then
      perform private.send_email(v_email,
        case when old.statut = 'demande' then 'Demande de rendez-vous refusée — ' else 'Rendez-vous annulé — ' end || v_ent,
        private.email_layout(
          case when old.statut = 'demande' then 'Demande non retenue' else 'Rendez-vous annulé' end,
          '<p>Bonjour ' || coalesce(private.html_escape(v_nom), '') || ',</p><p>Le rendez-vous du <strong>' || v_quand
          || '</strong> chez ' || private.html_escape(v_ent) || ' n''aura pas lieu.</p>',
          v_site || '/e/' || v_slug, 'Reprendre un rendez-vous'));

    elsif TG_OP = 'UPDATE' and new.statut = 'confirme' and new.debut <> old.debut then
      perform private.send_email(v_email, 'Rendez-vous reporté — ' || v_ent,
        private.email_layout('Nouveau créneau confirmé',
          '<p>Bonjour ' || coalesce(private.html_escape(v_nom), '') || ',</p><p>Votre rendez-vous chez ' || private.html_escape(v_ent)
          || ' est déplacé au :</p><p style="font-size:18px"><strong>' || v_quand || '</strong></p>',
          v_lien, 'Gérer mon rendez-vous'));
    end if;
  end if;

  /* --- Artisan : nouvelle réservation / nouvelle demande --- */
  if TG_OP = 'INSERT' and v_ent_email is not null and btrim(v_ent_email) <> '' then
    if new.statut = 'demande' then
      perform private.send_email(v_ent_email, 'Nouvelle demande de rendez-vous',
        private.email_layout('Une demande à valider',
          '<p><strong>' || coalesce(private.html_escape(v_prest), 'Prestation') || '</strong> — ' || v_quand
          || '<br>' || coalesce(private.html_escape(v_nom), 'Client') || coalesce(' · ' || private.html_escape(v_tel), '') || '</p>'
          || '<p>Acceptez ou refusez depuis votre agenda.</p>',
          v_dash, 'Ouvrir l''agenda'));
    elsif new.statut = 'confirme' then
      perform private.send_email(v_ent_email, 'Nouveau rendez-vous — ' || v_quand,
        private.email_layout('Nouveau rendez-vous',
          '<p><strong>' || coalesce(private.html_escape(v_prest), 'Prestation') || '</strong> avec '
          || coalesce(private.html_escape(v_sal), '') || '<br>' || v_quand
          || '<br>' || coalesce(private.html_escape(v_nom), 'Client') || coalesce(' · ' || private.html_escape(v_tel), '') || '</p>',
          v_dash, 'Voir l''agenda'));
    end if;
  end if;

  return new;
end;
$function$;

create or replace function public.envoyer_recap_quotidien()
 returns void
 language plpgsql
 security definer
 set search_path to 'public', 'private'
as $function$
declare
  e record;
  v_site text;
  v_rdv text; v_devis text; v_factures text; v_avis text; v_depenses text;
  v_n_rdv int; v_n_devis int; v_n_factures int; v_n_avis int; v_n_depenses int;
  v_corps text;
  v_sujet_parties text[];
begin
  select value into v_site from private.settings where key = 'site_url';
  v_site := coalesce(v_site, 'http://localhost:3000');

  for e in
    select ent.id, ent.nom, ent.email, ent.recap_rdv_actif, ent.recap_devis_actif,
           ent.recap_factures_actif, ent.recap_avis_actif, ent.recap_depenses_actif
    from entreprises ent
    where ent.recap_actif and ent.email is not null and btrim(ent.email) <> ''
  loop
    v_rdv := null; v_devis := null; v_factures := null; v_avis := null; v_depenses := null;
    v_n_rdv := 0; v_n_devis := 0; v_n_factures := 0; v_n_avis := 0; v_n_depenses := 0;

    if e.recap_rdv_actif then
      select string_agg(
          '<tr><td style="padding:4px 10px 4px 0"><strong>'
          || to_char(r.debut at time zone 'Europe/Paris', 'HH24:MI') || '</strong></td>'
          || '<td style="padding:4px 0">' || coalesce(private.html_escape(p.nom), 'RDV') || ' — '
          || coalesce(private.html_escape(c.nom), 'client') || coalesce(' · ' || private.html_escape(c.telephone), '')
          || ' <span style="color:#64748b">(' || coalesce(private.html_escape(s.nom), '') || ')</span></td></tr>',
          '' order by r.debut),
        count(*)
        into v_rdv, v_n_rdv
      from rendez_vous r
      left join prestations p on p.id = r.prestation_id
      left join salaries s on s.id = r.salarie_id
      left join clients c on c.id = r.client_id
      where r.entreprise_id = e.id and r.statut = 'confirme'
        and (r.debut at time zone 'Europe/Paris')::date = ((now() at time zone 'Europe/Paris')::date + 1);
    end if;

    if e.recap_devis_actif then
      select string_agg(
          '<li>' || coalesce(private.html_escape(d.client_nom), 'Client') || ' — devis ' || d.numero
          || ' envoyé le ' || to_char(d.date_emission, 'DD/MM/YYYY') || '</li>', ''),
        count(*)
        into v_devis, v_n_devis
      from documents d
      where d.entreprise_id = e.id and d.type = 'devis' and d.statut = 'envoye'
        and d.date_emission < current_date - interval '5 days';
    end if;

    if e.recap_factures_actif then
      select string_agg(
          '<li>' || coalesce(private.html_escape(d.client_nom), 'Client') || ' — facture ' || d.numero
          || coalesce(' (échéance ' || to_char(d.date_echeance, 'DD/MM/YYYY') || ')', '') || '</li>', ''),
        count(*)
        into v_factures, v_n_factures
      from documents d
      where d.entreprise_id = e.id and d.type = 'facture' and d.statut = 'envoyee'
        and d.date_echeance < current_date;
    end if;

    if e.recap_avis_actif then
      select string_agg(
          '<li>' || coalesce(private.html_escape(a.auteur_nom), 'Un client') || ' — ' || a.note || '/5'
          || coalesce(' : « ' || private.html_escape(left(a.commentaire, 120)) || ' »', '') || '</li>', ''),
        count(*)
        into v_avis, v_n_avis
      from avis a
      where a.entreprise_id = e.id and a.created_at >= now() - interval '1 day';
    end if;

    if e.recap_depenses_actif then
      select string_agg(
          '<li>' || coalesce(private.html_escape(dep.description), private.html_escape(dep.categorie)) || ' — '
          || to_char(dep.montant_cents / 100.0, 'FM999999990.00') || ' €</li>', ''),
        count(*)
        into v_depenses, v_n_depenses
      from depenses dep
      where dep.entreprise_id = e.id and dep.statut = 'en_attente';
    end if;

    if coalesce(v_n_rdv, 0) = 0 and coalesce(v_n_devis, 0) = 0 and coalesce(v_n_factures, 0) = 0
       and coalesce(v_n_avis, 0) = 0 and coalesce(v_n_depenses, 0) = 0 then
      continue;
    end if;

    v_corps := '';
    v_sujet_parties := array[]::text[];

    if coalesce(v_n_rdv, 0) > 0 then
      v_corps := v_corps || '<h3>Demain : ' || v_n_rdv || ' rendez-vous</h3><table style="border-collapse:collapse;font-size:14px">' || v_rdv || '</table>';
      v_sujet_parties := v_sujet_parties || (v_n_rdv || ' RDV demain');
    end if;
    if coalesce(v_n_devis, 0) > 0 then
      v_corps := v_corps || '<h3>Devis sans réponse depuis plus de 5 jours</h3><ul>' || v_devis || '</ul>';
      v_sujet_parties := v_sujet_parties || (v_n_devis || ' devis à relancer');
    end if;
    if coalesce(v_n_factures, 0) > 0 then
      v_corps := v_corps || '<h3>Factures en retard de paiement</h3><ul>' || v_factures || '</ul>';
      v_sujet_parties := v_sujet_parties || (v_n_factures || ' facture(s) en retard');
    end if;
    if coalesce(v_n_avis, 0) > 0 then
      v_corps := v_corps || '<h3>Nouveaux avis</h3><ul>' || v_avis || '</ul>';
      v_sujet_parties := v_sujet_parties || (v_n_avis || ' nouvel avis');
    end if;
    if coalesce(v_n_depenses, 0) > 0 then
      v_corps := v_corps || '<h3>Notes de frais à valider</h3><ul>' || v_depenses || '</ul>';
      v_sujet_parties := v_sujet_parties || (v_n_depenses || ' note(s) de frais à valider');
    end if;

    perform private.send_email(e.email,
      'Votre récap du jour : ' || array_to_string(v_sujet_parties, ', '),
      private.email_layout('Votre récap du jour', v_corps, v_site || '/dashboard', 'Ouvrir le tableau de bord'));
  end loop;
end;
$function$;

create or replace function public.envoyer_relances()
 returns void
 language plpgsql
 security definer
 set search_path to 'public', 'private'
as $function$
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
      private.email_layout('Pensez à votre ' || private.html_escape(lower(rec.pnom)),
        '<p>Bonjour ' || coalesce(private.html_escape(rec.cnom), '') || ',</p><p>Cela fait un moment depuis votre dernier «&nbsp;'
        || private.html_escape(rec.pnom) || '&nbsp;» chez ' || private.html_escape(rec.enom) || '. Reprenez rendez-vous quand vous voulez :</p>',
        v_site || '/e/' || rec.eslug, 'Prendre rendez-vous'));
    update rendez_vous set relance_envoyee = true where id = rec.id;
  end loop;
end;
$function$;

create or replace function public.tg_rdv_suivi()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public', 'private'
as $function$
declare
  v_site text; v_email text; v_nom text; v_ent text; v_slug text;
  w record; libere text;
begin
  select value into v_site from private.settings where key = 'site_url';
  v_site := coalesce(v_site, 'http://localhost:3000');

  -- Avis : RDV honoré
  if TG_OP = 'UPDATE' and new.statut = 'honore' and old.statut <> 'honore'
     and not new.avis_demande then
    select nom, slug into v_ent, v_slug from entreprises e
      where e.id = new.entreprise_id and e.avis_actif;
    if v_ent is not null then
      select c.email, c.nom into v_email, v_nom from clients c where c.id = new.client_id;
      if v_email is not null and btrim(v_email) <> '' then
        perform private.send_email(v_email, 'Votre avis sur ' || v_ent,
          private.email_layout('Comment s''est passé votre rendez-vous ?',
            '<p>Bonjour ' || coalesce(private.html_escape(v_nom), '') || ',</p><p>Votre retour aide '
            || private.html_escape(v_ent) || ' et les prochains clients. Une minute suffit.</p>',
            v_site || '/rdv/' || new.token, 'Laisser un avis'));
        update rendez_vous set avis_demande = true where id = new.id;
      end if;
    end if;
  end if;

  -- Liste d'attente : un créneau se libère
  if TG_OP = 'UPDATE' and new.statut = 'annule' and old.statut in ('confirme','demande') then
    select nom, slug into v_ent, v_slug from entreprises where id = new.entreprise_id;
    libere := to_char(old.debut at time zone 'Europe/Paris', 'FMDay FMDD FMMonth')
            || ' vers ' || to_char(old.debut at time zone 'Europe/Paris', 'HH24:MI');
    for w in
      select * from liste_attente
      where entreprise_id = new.entreprise_id
        and (prestation_id is null or prestation_id = old.prestation_id)
        and notifie_le is null
        and client_email is not null and btrim(client_email) <> ''
      order by cree_le
      limit 5
    loop
      perform private.send_email(w.client_email, 'Un créneau s''est libéré — ' || v_ent,
        private.email_layout('Une place disponible',
          '<p>Bonjour ' || coalesce(private.html_escape(w.client_nom), '') || ',</p><p>Un créneau s''est libéré chez '
          || private.html_escape(v_ent) || ' (autour du ' || libere || '). Réservez vite, avant quelqu''un d''autre :</p>',
          v_site || '/e/' || v_slug, 'Voir les disponibilités'));
      update liste_attente set notifie_le = now() where id = w.id;
    end loop;
  end if;

  return new;
end;
$function$;

create or replace function public.envoyer_rappels_planifies()
 returns void
 language plpgsql
 security definer
 set search_path to 'public', 'private'
as $function$
declare
  rec record;
  v_destinataire_email text;
begin
  for rec in
    select rp.id, rp.titre, rp.message, rp.destinataire,
           c.nom as client_nom, c.email as client_email,
           e.email as entreprise_email
    from rappels_planifies rp
    join entreprises e on e.id = rp.entreprise_id
    left join clients c on c.id = rp.client_id
    where rp.statut = 'a_envoyer' and rp.date_prevue <= current_date
  loop
    v_destinataire_email := case when rec.destinataire = 'client' then rec.client_email else rec.entreprise_email end;
    if v_destinataire_email is not null and btrim(v_destinataire_email) <> '' then
      perform private.send_email(
        v_destinataire_email,
        rec.titre,
        private.email_layout(
          private.html_escape(rec.titre),
          '<p>' || coalesce(nullif(btrim(private.html_escape(rec.message)), ''), 'Rappel programmé' || coalesce(' pour ' || private.html_escape(rec.client_nom), '') || '.') || '</p>',
          null,
          null
        )
      );
    end if;
    update rappels_planifies set statut = 'envoye' where id = rec.id;
  end loop;
end;
$function$;

create or replace function public.envoyer_recap_hebdo_stock()
 returns void
 language plpgsql
 security definer
 set search_path to 'public', 'private'
as $function$
declare
  e record;
  v_site text;
  v_lignes text;
  v_n int;
  v_corps text;
begin
  select value into v_site from private.settings where key = 'site_url';
  v_site := coalesce(v_site, 'http://localhost:3000');

  for e in
    select ent.id, ent.nom, ent.email
    from entreprises ent
    where ent.recap_stock_actif and ent.email is not null and btrim(ent.email) <> ''
  loop
    select string_agg(
        '<tr>'
        || '<td style="padding:4px 10px 4px 0">' || private.html_escape(mc.designation) || '</td>'
        || '<td style="padding:4px 10px;text-align:right"><strong>' || t.total_pris || '</strong> ' || private.html_escape(mc.unite) || '</td>'
        || '<td style="padding:4px 0;text-align:right;color:#64748b">' || coalesce(s.quantite::text, '0') || ' ' || private.html_escape(mc.unite) || ' au dépôt</td>'
        || '</tr>',
        '' order by t.total_pris desc),
      count(*)
      into v_lignes, v_n
    from (
      select ms.materiel_id, sum(ms.quantite) as total_pris
      from mouvements_stock ms
      where ms.entreprise_id = e.id and ms.type = 'prise' and ms.created_at >= now() - interval '7 days'
      group by ms.materiel_id
    ) t
    join materiel_catalogue mc on mc.id = t.materiel_id
    left join stocks s on s.materiel_id = t.materiel_id and s.salarie_id is null;

    if coalesce(v_n, 0) = 0 then
      continue;
    end if;

    v_corps := '<h3>' || v_n || ' référence(s) utilisée(s) cette semaine</h3>'
      || '<table style="border-collapse:collapse;font-size:14px;width:100%">' || v_lignes || '</table>'
      || '<p style="margin-top:16px;color:#64748b;font-size:13px">Quantité prise par vos équipes sur les 7 derniers jours, et stock dépôt restant en regard, pour savoir quoi racheter.</p>';

    perform private.send_email(e.email,
      'Récap stock de la semaine : ' || v_n || ' référence(s) utilisée(s)',
      private.email_layout('Récap stock hebdomadaire', v_corps, v_site || '/dashboard/outils/materiel', 'Voir le catalogue matériel'));
  end loop;
end;
$function$;
