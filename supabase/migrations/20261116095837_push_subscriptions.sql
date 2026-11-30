create table push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references profiles(id) on delete cascade,
  endpoint text not null,
  p256dh text not null,
  cle_auth text not null,
  created_at timestamptz not null default now(),
  unique (profile_id, endpoint)
);

alter table push_subscriptions enable row level security;

create policy "push_subscriptions_self_select" on push_subscriptions
  for select using (profile_id = auth.uid());

create policy "push_subscriptions_self_insert" on push_subscriptions
  for insert with check (profile_id = auth.uid());

create policy "push_subscriptions_self_delete" on push_subscriptions
  for delete using (profile_id = auth.uid());
