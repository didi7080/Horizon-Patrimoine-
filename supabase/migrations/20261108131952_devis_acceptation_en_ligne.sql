alter table public.documents add column token uuid not null default gen_random_uuid();
create unique index idx_documents_token on public.documents using btree (token);

create or replace function public.devis_par_token(p_token uuid)
returns jsonb
language sql
stable security definer
set search_path to 'public'
as $function$
  select jsonb_build_object(
    'id', d.id,
    'numero', d.numero,
    'statut', d.statut,
    'lignes', d.lignes,
    'client_nom', d.client_nom,
    'client_adresse', d.client_adresse,
    'client_telephone', d.client_telephone,
    'client_email', d.client_email,
    'date_emission', d.date_emission,
    'date_prestation', d.date_prestation,
    'date_validite', d.date_validite,
    'notes', d.notes,
    'entreprise_nom', e.nom,
    'entreprise_forme_juridique', e.forme_juridique,
    'entreprise_adresse', e.adresse,
    'entreprise_code_postal', e.code_postal,
    'entreprise_ville', e.ville,
    'entreprise_telephone', e.telephone,
    'entreprise_email', e.email,
    'entreprise_siret', e.siret,
    'entreprise_assujetti_tva', e.assujetti_tva,
    'entreprise_numero_tva', e.numero_tva,
    'entreprise_assurance_nom', e.assurance_nom,
    'entreprise_assurance_zone', e.assurance_zone,
    'entreprise_mentions_legales', e.mentions_legales
  )
  from documents d
  join entreprises e on e.id = d.entreprise_id
  where d.token = p_token and d.type = 'devis';
$function$;

create or replace function public.repondre_devis_public(p_token uuid, p_accepter boolean)
returns void
language plpgsql
security definer
set search_path to 'public', 'private'
as $function$
declare d public.documents; e public.entreprises; v_site text; v_statut text;
begin
  select * into d from documents where token = p_token and type = 'devis';
  if d.id is null then raise exception 'Devis introuvable'; end if;
  if d.statut not in ('brouillon', 'envoye') then
    raise exception 'Ce devis a déjà reçu une réponse.';
  end if;

  v_statut := case when p_accepter then 'accepte' else 'refuse' end;
  update documents set statut = v_statut, updated_at = now() where id = d.id;

  select * into e from entreprises where id = d.entreprise_id;
  if e.email is not null and btrim(e.email) <> '' then
    select value into v_site from private.settings where key = 'site_url';
    v_site := coalesce(v_site, 'http://localhost:3000');
    perform private.send_email(
      e.email,
      (case when p_accepter then 'Devis accepté — ' else 'Devis refusé — ' end) || d.numero,
      private.email_layout(
        case when p_accepter then 'Votre client a accepté le devis' else 'Votre client a refusé le devis' end,
        '<p>' || coalesce(d.client_nom, 'Votre client') || ' a ' || (case when p_accepter then 'accepté' else 'refusé' end)
        || ' le devis ' || d.numero || '.</p>',
        v_site || '/dashboard/documents/' || d.id,
        'Voir le devis'
      )
    );
  end if;
end;
$function$;
