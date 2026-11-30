alter table public.avis
  add column reponse_artisan text,
  add column reponse_le timestamptz;

create or replace function public.avis_entreprise(p_slug text)
returns jsonb
language sql stable security definer
set search_path to 'public'
as $function$
  select jsonb_build_object(
    'moyenne', round(avg(a.note)::numeric, 1),
    'nombre', count(*),
    'liste', coalesce(jsonb_agg(
      jsonb_build_object('note', a.note, 'commentaire', a.commentaire,
        'auteur', a.auteur_nom, 'date', a.created_at, 'reponse', a.reponse_artisan)
      order by a.created_at desc
    ) filter (where a.commentaire is not null), '[]'::jsonb)
  )
  from avis a
  join entreprises e on e.id = a.entreprise_id
  where e.slug = p_slug and a.publie;
$function$;
