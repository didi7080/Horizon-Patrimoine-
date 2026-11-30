alter table entreprises
  add column if not exists recap_rdv_actif boolean not null default true,
  add column if not exists recap_devis_actif boolean not null default true,
  add column if not exists recap_factures_actif boolean not null default true,
  add column if not exists recap_avis_actif boolean not null default true,
  add column if not exists recap_depenses_actif boolean not null default true;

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
          || '<td style="padding:4px 0">' || coalesce(p.nom, 'RDV') || ' — '
          || coalesce(c.nom, 'client') || coalesce(' · ' || c.telephone, '')
          || ' <span style="color:#64748b">(' || coalesce(s.nom, '') || ')</span></td></tr>',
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
          '<li>' || coalesce(d.client_nom, 'Client') || ' — devis ' || d.numero
          || ' envoyé le ' || to_char(d.date_emission, 'DD/MM/YYYY') || '</li>', ''),
        count(*)
        into v_devis, v_n_devis
      from documents d
      where d.entreprise_id = e.id and d.type = 'devis' and d.statut = 'envoye'
        and d.date_emission < current_date - interval '5 days';
    end if;

    if e.recap_factures_actif then
      select string_agg(
          '<li>' || coalesce(d.client_nom, 'Client') || ' — facture ' || d.numero
          || coalesce(' (échéance ' || to_char(d.date_echeance, 'DD/MM/YYYY') || ')', '') || '</li>', ''),
        count(*)
        into v_factures, v_n_factures
      from documents d
      where d.entreprise_id = e.id and d.type = 'facture' and d.statut = 'envoyee'
        and d.date_echeance < current_date;
    end if;

    if e.recap_avis_actif then
      select string_agg(
          '<li>' || coalesce(a.auteur_nom, 'Un client') || ' — ' || a.note || '/5'
          || coalesce(' : « ' || left(a.commentaire, 120) || ' »', '') || '</li>', ''),
        count(*)
        into v_avis, v_n_avis
      from avis a
      where a.entreprise_id = e.id and a.created_at >= now() - interval '1 day';
    end if;

    if e.recap_depenses_actif then
      select string_agg(
          '<li>' || coalesce(dep.description, dep.categorie) || ' — '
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
