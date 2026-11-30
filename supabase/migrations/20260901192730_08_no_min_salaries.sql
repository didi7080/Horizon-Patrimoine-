-- Plus de nombre minimum de salariés
alter table public.entreprises drop constraint if exists entreprises_nb_salaries_check;
alter table public.entreprises add constraint entreprises_nb_salaries_check check (nb_salaries >= 0);
alter table public.entreprises alter column nb_salaries set default 1;

create or replace function public.creer_entreprise(
  p_nom text,
  p_slug text,
  p_metier text,
  p_ville text,
  p_code_postal text,
  p_adresse text,
  p_telephone text,
  p_nb_salaries int default 1
) returns public.entreprises
language plpgsql security definer set search_path = public as $$
declare
  v_ent public.entreprises;
  v_slug text := lower(regexp_replace(coalesce(nullif(trim(p_slug), ''), p_nom), '[^a-z0-9]+', '-', 'g'));
begin
  if auth.uid() is null then
    raise exception 'Authentification requise';
  end if;

  v_slug := trim(both '-' from v_slug);
  if v_slug = '' then v_slug := 'entreprise'; end if;
  if exists (select 1 from entreprises where slug = v_slug) then
    v_slug := v_slug || '-' || substr(gen_random_uuid()::text, 1, 6);
  end if;

  insert into profiles (id) values (auth.uid()) on conflict (id) do nothing;

  insert into entreprises (slug, nom, metier, ville, code_postal, adresse, telephone, nb_salaries, created_by)
  values (v_slug, p_nom, p_metier, p_ville, p_code_postal, p_adresse, p_telephone,
          greatest(coalesce(p_nb_salaries, 1), 0), auth.uid())
  returning * into v_ent;

  insert into memberships (entreprise_id, profile_id, role)
  values (v_ent.id, auth.uid(), 'owner');

  return v_ent;
end;
$$;
