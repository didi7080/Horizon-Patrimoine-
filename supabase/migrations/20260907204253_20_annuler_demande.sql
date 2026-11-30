create or replace function public.annuler_rdv_public(p_token uuid)
returns void language plpgsql security definer set search_path = public as $$
declare r public.rendez_vous;
begin
  select * into r from rendez_vous where token = p_token;
  if r.id is null then raise exception 'Rendez-vous introuvable'; end if;
  if r.statut not in ('confirme','demande') then
    raise exception 'Ce rendez-vous ne peut plus être annulé';
  end if;
  if r.debut < now() then raise exception 'Ce rendez-vous est déjà passé'; end if;
  update rendez_vous set statut = 'annule' where id = r.id;
end;
$$;
grant execute on function public.annuler_rdv_public(uuid) to anon, authenticated;
