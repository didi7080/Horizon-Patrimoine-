alter table public.documents add column relance_envoyee boolean not null default false;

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
        '<p>Bonjour ' || coalesce(rec.client_nom, '') || ',</p><p>Nous vous rappelons que la facture '
        || rec.numero || ' (' || to_char(round(v_total_ttc, 2), 'FM999999990.00') || ' € TTC), émise par '
        || rec.enom || ', reste à ce jour impayée'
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

select cron.schedule('relances-factures', '0 10 * * *', $$ select public.envoyer_relances_factures(); $$);
