/* Demande d'avis quand un RDV passe à "honoré" ; alerte liste d'attente sur annulation */
create or replace function public.tg_rdv_suivi()
returns trigger language plpgsql security definer set search_path = public, private as $$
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
            '<p>Bonjour ' || coalesce(v_nom, '') || ',</p><p>Votre retour aide '
            || v_ent || ' et les prochains clients. Une minute suffit.</p>',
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
          '<p>Bonjour ' || coalesce(w.client_nom, '') || ',</p><p>Un créneau s''est libéré chez '
          || v_ent || ' (autour du ' || libere || '). Réservez vite, avant quelqu''un d''autre :</p>',
          v_site || '/e/' || v_slug, 'Voir les disponibilités'));
      update liste_attente set notifie_le = now() where id = w.id;
    end loop;
  end if;

  return new;
end;
$$;
revoke execute on function public.tg_rdv_suivi() from public, anon, authenticated;

drop trigger if exists rdv_suivi on public.rendez_vous;
create trigger rdv_suivi after update on public.rendez_vous
  for each row execute function public.tg_rdv_suivi();
