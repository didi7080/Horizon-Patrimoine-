-- Lien d'avis Google propre à chaque entreprise, pour la demande d'avis par SMS
-- (en plus de l'e-mail existant, qui pointe vers l'avis interne ArtisanRDV).
alter table public.entreprises
  add column if not exists lien_avis_google text;

create or replace function public.tg_rdv_suivi()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public', 'private'
as $function$
declare
  v_site text; v_email text; v_nom text; v_tel text; v_ent text; v_slug text;
  v_sms_actif boolean; v_lien_google text;
  w record; libere text;
begin
  select value into v_site from private.settings where key = 'site_url';
  v_site := coalesce(v_site, 'http://localhost:3000');

  -- Avis : RDV honoré
  if TG_OP = 'UPDATE' and new.statut = 'honore' and old.statut <> 'honore'
     and not new.avis_demande then
    select nom, slug, sms_actif, lien_avis_google into v_ent, v_slug, v_sms_actif, v_lien_google
      from entreprises e where e.id = new.entreprise_id and e.avis_actif;
    if v_ent is not null then
      select c.email, c.nom, c.telephone into v_email, v_nom, v_tel from clients c where c.id = new.client_id;
      if v_email is not null and btrim(v_email) <> '' then
        perform private.send_email(v_email, 'Votre avis sur ' || v_ent,
          private.email_layout('Comment s''est passé votre rendez-vous ?',
            '<p>Bonjour ' || coalesce(private.html_escape(v_nom), '') || ',</p><p>Votre retour aide '
            || private.html_escape(v_ent) || ' et les prochains clients. Une minute suffit.</p>',
            v_site || '/rdv/' || new.token, 'Laisser un avis'));
        update rendez_vous set avis_demande = true where id = new.id;
      end if;
      -- En plus de l'e-mail (avis interne), un SMS avec le lien Google direct si configuré :
      -- davantage de poids pour le référencement local qu'un avis interne seul.
      if v_sms_actif and v_lien_google is not null and btrim(v_lien_google) <> ''
         and v_tel is not null and btrim(v_tel) <> '' then
        perform private.send_sms(v_tel,
          'Merci d''avoir fait confiance a ' || v_ent || ' ! Un avis Google nous aide beaucoup : ' || v_lien_google);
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
