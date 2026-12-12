alter table chantiers add column salarie_id uuid references salaries(id) on delete restrict;
