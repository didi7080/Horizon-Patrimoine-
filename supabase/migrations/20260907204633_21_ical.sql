alter table public.salaries
  add column if not exists ical_token uuid not null default gen_random_uuid();
create unique index if not exists idx_salaries_ical on public.salaries(ical_token);

create or replace function public.ical_salarie(p_token uuid)
returns table(
  uid text, debut timestamptz, fin timestamptz, titre text, lieu text, description text
)
language sql stable security definer set search_path = public as $$
  select
    r.id::text,
    r.debut, r.fin,
    coalesce(p.nom, 'Rendez-vous') || ' — ' || coalesce(c.nom, 'client'),
    coalesce(r.adresse_client, ''),
    trim(both e'\n' from
      coalesce('Client : ' || c.nom || e'\n', '') ||
      coalesce('Tel : ' || c.telephone || e'\n', '') ||
      coalesce('Notes : ' || r.notes, ''))
  from rendez_vous r
  join salaries s on s.id = r.salarie_id
  left join prestations p on p.id = r.prestation_id
  left join clients c on c.id = r.client_id
  left join entreprises e on e.id = r.entreprise_id
  where s.ical_token = p_token
    and r.statut in ('confirme','demande')
    and r.debut > now() - interval '7 days';
$$;
grant execute on function public.ical_salarie(uuid) to anon, authenticated;
