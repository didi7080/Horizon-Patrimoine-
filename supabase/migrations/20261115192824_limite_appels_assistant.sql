create table if not exists assistant_appels (
  entreprise_id uuid primary key references entreprises(id) on delete cascade,
  fenetre_debut timestamptz not null default now(),
  compteur int not null default 0
);

alter table assistant_appels enable row level security;

create or replace function verifier_limite_assistant(p_entreprise_id uuid, p_max int default 20, p_fenetre_secondes int default 60)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_compteur int;
begin
  insert into assistant_appels (entreprise_id, fenetre_debut, compteur)
  values (p_entreprise_id, now(), 1)
  on conflict (entreprise_id) do update set
    compteur = case
      when assistant_appels.fenetre_debut < now() - make_interval(secs => p_fenetre_secondes) then 1
      else assistant_appels.compteur + 1
    end,
    fenetre_debut = case
      when assistant_appels.fenetre_debut < now() - make_interval(secs => p_fenetre_secondes) then now()
      else assistant_appels.fenetre_debut
    end
  returning compteur into v_compteur;
  return v_compteur;
end;
$$;
