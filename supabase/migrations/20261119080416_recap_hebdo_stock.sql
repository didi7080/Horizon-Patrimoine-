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
        || '<td style="padding:4px 10px 4px 0">' || mc.designation || '</td>'
        || '<td style="padding:4px 10px;text-align:right"><strong>' || t.total_pris || '</strong> ' || mc.unite || '</td>'
        || '<td style="padding:4px 0;text-align:right;color:#64748b">' || coalesce(s.quantite::text, '0') || ' ' || mc.unite || ' au dépôt</td>'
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

select cron.schedule('recap-hebdo-stock', '0 7 * * 1', 'select public.envoyer_recap_hebdo_stock();');
