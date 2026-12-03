
alter table auth.users add column if not exists username text;
alter table auth.users alter column email drop not null;
create unique index if not exists auth_users_username on auth.users(lower(username));
alter table public.profiles add column if not exists username text;
create unique index if not exists profiles_username on public.profiles(lower(username));
