create table push_tokens_expo (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references profiles(id) on delete cascade,
  token text not null,
  created_at timestamptz not null default now(),
  unique (profile_id, token)
);

alter table push_tokens_expo enable row level security;

create policy "push_tokens_expo_self_select" on push_tokens_expo
  for select using (profile_id = auth.uid());

create policy "push_tokens_expo_self_insert" on push_tokens_expo
  for insert with check (profile_id = auth.uid());

create policy "push_tokens_expo_self_delete" on push_tokens_expo
  for delete using (profile_id = auth.uid());
