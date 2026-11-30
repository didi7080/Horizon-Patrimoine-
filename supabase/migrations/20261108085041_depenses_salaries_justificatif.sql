-- Permet aux salariés de soumettre une dépense avec justificatif (photo), à valider par le gérant.
create type public.statut_depense as enum ('en_attente', 'validee', 'refusee');

alter table public.depenses
  add column statut public.statut_depense not null default 'validee',
  add column justificatif_path text;

-- Bucket privé pour les photos de justificatifs (accès via URL signée, générée côté serveur).
insert into storage.buckets (id, name, public)
values ('depenses-justificatifs', 'depenses-justificatifs', false)
on conflict (id) do nothing;
