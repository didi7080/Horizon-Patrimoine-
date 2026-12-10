alter table public.modules_calcul
  add column repetable boolean not null default false,
  add column label_ligne text;
