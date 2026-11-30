alter table public.profiles            enable row level security;
alter table public.entreprises         enable row level security;
alter table public.memberships         enable row level security;
alter table public.salaries            enable row level security;
alter table public.prestations         enable row level security;
alter table public.prestation_salaries enable row level security;
alter table public.horaires            enable row level security;
alter table public.absences            enable row level security;
alter table public.clients             enable row level security;
alter table public.rendez_vous         enable row level security;

-- profiles
create policy "profil visible par le proprietaire"
  on public.profiles for select using (id = auth.uid());
create policy "profil modifiable par le proprietaire"
  on public.profiles for update using (id = auth.uid());
create policy "profil inserable par le proprietaire"
  on public.profiles for insert with check (id = auth.uid());

-- entreprises : annuaire public en lecture
create policy "entreprises visibles publiquement"
  on public.entreprises for select using (true);
create policy "entreprise creee par un utilisateur connecte"
  on public.entreprises for insert with check (created_by = auth.uid());
create policy "entreprise modifiable par un admin"
  on public.entreprises for update using (public.is_admin(id));
create policy "entreprise supprimable par un owner"
  on public.entreprises for delete using (
    exists (select 1 from public.memberships m
            where m.entreprise_id = id and m.profile_id = auth.uid() and m.role = 'owner')
  );

-- memberships
create policy "membres visibles par les membres"
  on public.memberships for select using (public.is_member(entreprise_id) or profile_id = auth.uid());
create policy "membres ajoutes par un admin"
  on public.memberships for insert with check (public.is_admin(entreprise_id));
create policy "membres modifies par un admin"
  on public.memberships for update using (public.is_admin(entreprise_id));
create policy "membres retires par un admin"
  on public.memberships for delete using (public.is_admin(entreprise_id));

-- salaries : lecture publique (page de prise de RDV)
create policy "salaries visibles publiquement"
  on public.salaries for select using (true);
create policy "salaries geres par un admin"
  on public.salaries for all
  using (public.is_admin(entreprise_id))
  with check (public.is_admin(entreprise_id));

-- prestations : lecture publique
create policy "prestations visibles publiquement"
  on public.prestations for select using (true);
create policy "prestations gerees par un admin"
  on public.prestations for all
  using (public.is_admin(entreprise_id))
  with check (public.is_admin(entreprise_id));

-- prestation_salaries : lecture publique
create policy "liaison prestation-salarie visible publiquement"
  on public.prestation_salaries for select using (true);
create policy "liaison prestation-salarie geree par un admin"
  on public.prestation_salaries for all
  using (exists (select 1 from public.prestations p
                 where p.id = prestation_id and public.is_admin(p.entreprise_id)))
  with check (exists (select 1 from public.prestations p
                      where p.id = prestation_id and public.is_admin(p.entreprise_id)));

-- horaires : lecture publique (calcul des créneaux)
create policy "horaires visibles publiquement"
  on public.horaires for select using (true);
create policy "horaires geres par un admin"
  on public.horaires for all
  using (exists (select 1 from public.salaries s
                 where s.id = salarie_id and public.is_admin(s.entreprise_id)))
  with check (exists (select 1 from public.salaries s
                      where s.id = salarie_id and public.is_admin(s.entreprise_id)));

-- absences : visibles par les membres uniquement
create policy "absences visibles par les membres"
  on public.absences for select
  using (exists (select 1 from public.salaries s
                 where s.id = salarie_id and public.is_member(s.entreprise_id)));
create policy "absences gerees par un admin"
  on public.absences for all
  using (exists (select 1 from public.salaries s
                 where s.id = salarie_id and public.is_admin(s.entreprise_id)))
  with check (exists (select 1 from public.salaries s
                      where s.id = salarie_id and public.is_admin(s.entreprise_id)));

-- clients : visibles / gérés par les membres de l'entreprise
create policy "clients visibles par les membres"
  on public.clients for select using (public.is_member(entreprise_id) or profile_id = auth.uid());
create policy "clients geres par les membres"
  on public.clients for all
  using (public.is_member(entreprise_id))
  with check (public.is_member(entreprise_id));

-- rendez_vous : visibles par les membres ou par le client concerné
create policy "rdv visibles par les membres ou le client"
  on public.rendez_vous for select
  using (
    public.is_member(entreprise_id)
    or exists (select 1 from public.clients c
               where c.id = client_id and c.profile_id = auth.uid())
  );
create policy "rdv crees par les membres"
  on public.rendez_vous for insert with check (public.is_member(entreprise_id));
create policy "rdv modifies par les membres"
  on public.rendez_vous for update using (public.is_member(entreprise_id));
create policy "rdv supprimes par un admin"
  on public.rendez_vous for delete using (public.is_admin(entreprise_id));
