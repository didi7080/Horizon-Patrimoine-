create table rappels_planifies (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references entreprises(id) on delete cascade,
  client_id uuid references clients(id) on delete cascade,
  rendez_vous_id uuid references rendez_vous(id) on delete set null,
  titre text not null,
  message text,
  date_prevue date not null,
  destinataire text not null default 'client' check (destinataire in ('client', 'artisan')),
  statut text not null default 'a_envoyer' check (statut in ('a_envoyer', 'envoye', 'annule')),
  created_by uuid,
  created_at timestamptz not null default now()
);

create index rappels_planifies_entreprise_idx on rappels_planifies(entreprise_id);
create index rappels_planifies_client_idx on rappels_planifies(client_id);

alter table rappels_planifies enable row level security;

create policy "rappels visibles par les membres"
  on rappels_planifies for select
  using (is_member(entreprise_id));

create policy "rappels crees par les membres"
  on rappels_planifies for insert
  with check (is_member(entreprise_id));

create policy "rappels modifies par les membres"
  on rappels_planifies for update
  using (is_member(entreprise_id));

create or replace function public.envoyer_rappels_planifies()
 returns void
 language plpgsql
 security definer
 set search_path to 'public', 'private'
as $function$
declare
  rec record;
  v_destinataire_email text;
begin
  for rec in
    select rp.id, rp.titre, rp.message, rp.destinataire,
           c.nom as client_nom, c.email as client_email,
           e.email as entreprise_email
    from rappels_planifies rp
    join entreprises e on e.id = rp.entreprise_id
    left join clients c on c.id = rp.client_id
    where rp.statut = 'a_envoyer' and rp.date_prevue <= current_date
  loop
    v_destinataire_email := case when rec.destinataire = 'client' then rec.client_email else rec.entreprise_email end;
    if v_destinataire_email is not null and btrim(v_destinataire_email) <> '' then
      perform private.send_email(
        v_destinataire_email,
        rec.titre,
        private.email_layout(
          rec.titre,
          '<p>' || coalesce(nullif(btrim(rec.message), ''), 'Rappel programmé' || coalesce(' pour ' || rec.client_nom, '') || '.') || '</p>',
          null,
          null
        )
      );
    end if;
    update rappels_planifies set statut = 'envoye' where id = rec.id;
  end loop;
end;
$function$;

select cron.schedule('rappels-planifies', '0 8 * * *', $$select public.envoyer_rappels_planifies();$$);
