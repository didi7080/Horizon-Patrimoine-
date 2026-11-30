alter table public.clients
  add column if not exists token uuid not null default gen_random_uuid(),
  add column if not exists desabonne_communications boolean not null default false;

create unique index if not exists idx_clients_token on public.clients (token);

create or replace function public.desabonner_client_public(p_token uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare c public.clients; e public.entreprises;
begin
  select * into c from clients where token = p_token;
  if c.id is null then
    raise exception 'Lien invalide.';
  end if;

  update clients set desabonne_communications = true where id = c.id;

  select * into e from entreprises where id = c.entreprise_id;
  return jsonb_build_object('client_nom', c.nom, 'entreprise_nom', e.nom);
end;
$function$;
