create or replace function public.rdv_par_token(p_token uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'statut', r.statut,
    'debut', r.debut,
    'fin', r.fin,
    'notes', r.notes,
    'champs_perso', r.champs_perso,
    'adresse_client', r.adresse_client,
    'prestation_id', r.prestation_id,
    'salarie_id', r.salarie_id,
    'entreprise_id', r.entreprise_id,
    'prestation_nom', pr.nom,
    'prestation_duree', pr.duree_min,
    'acompte_cents', pr.acompte_cents,
    'acompte_paye', r.acompte_paye,
    'salarie_nom', s.nom,
    'entreprise_nom', e.nom,
    'entreprise_slug', e.slug,
    'entreprise_tel', e.telephone,
    'entreprise_logo', e.logo_url,
    'entreprise_couleur', e.couleur,
    'avis_actif', e.avis_actif,
    'a_un_avis', exists (select 1 from avis av where av.rdv_id = r.id),
    'client_nom', c.nom
  )
  from rendez_vous r
  join entreprises e on e.id = r.entreprise_id
  left join prestations pr on pr.id = r.prestation_id
  left join salaries s on s.id = r.salarie_id
  left join clients c on c.id = r.client_id
  where r.token = p_token;
$$;
grant execute on function public.rdv_par_token(uuid) to anon, authenticated;

create or replace function public.marquer_acompte_paye(p_secret text, p_token uuid)
returns void language plpgsql security definer set search_path = public, private as $$
begin
  if p_secret is null
     or p_secret <> coalesce((select value from private.settings where key = 'sync_secret'), '\x00') then
    raise exception 'Non autorisé';
  end if;
  update rendez_vous set acompte_paye = true where token = p_token;
end;
$$;
grant execute on function public.marquer_acompte_paye(text, uuid) to anon, authenticated;
