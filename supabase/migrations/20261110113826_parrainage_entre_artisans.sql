alter table public.entreprises
  add column if not exists parraine_par_id uuid references public.entreprises(id) on delete set null,
  add column if not exists parrainage_recompense_le timestamptz;

create or replace function public.creer_entreprise(
  p_nom text, p_slug text, p_metier text, p_ville text, p_code_postal text,
  p_adresse text, p_telephone text, p_nb_salaries integer default 1,
  p_parraine_par_id uuid default null
)
returns entreprises
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_ent public.entreprises;
  v_slug text := lower(regexp_replace(coalesce(nullif(trim(p_slug), ''), p_nom), '[^a-z0-9]+', '-', 'g'));
  v_parrain uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentification requise';
  end if;

  v_slug := trim(both '-' from v_slug);
  if v_slug = '' then v_slug := 'entreprise'; end if;
  if exists (select 1 from entreprises where slug = v_slug) then
    v_slug := v_slug || '-' || substr(gen_random_uuid()::text, 1, 6);
  end if;

  -- Un parrain doit réellement exister ; sinon on ignore silencieusement (lien copié/altéré).
  select id into v_parrain from entreprises where id = p_parraine_par_id;

  insert into profiles (id) values (auth.uid()) on conflict (id) do nothing;

  insert into entreprises (slug, nom, metier, ville, code_postal, adresse, telephone, nb_salaries, created_by, parraine_par_id)
  values (v_slug, p_nom, p_metier, p_ville, p_code_postal, p_adresse, p_telephone,
          greatest(coalesce(p_nb_salaries, 1), 0), auth.uid(), v_parrain)
  returning * into v_ent;

  insert into memberships (entreprise_id, profile_id, role)
  values (v_ent.id, auth.uid(), 'owner');

  insert into abonnements (entreprise_id) values (v_ent.id)
  on conflict (entreprise_id) do nothing;

  return v_ent;
end;
$function$;
