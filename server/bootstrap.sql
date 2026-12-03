
create role anon nologin;
create role authenticated nologin;
create schema auth;
create schema storage;
grant usage on schema auth,storage to authenticated;
create table auth.users(id uuid primary key,email text not null unique,password_hash text not null);
create table auth.sessions(token_hash text primary key,user_id uuid not null references auth.users on delete cascade,expires_at timestamptz not null);
create index sessions_user_id on auth.sessions(user_id);
create function auth.uid() returns uuid language sql stable as $fn$
 select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
$fn$;
create table storage.buckets(id text primary key,name text,public boolean,allowed_mime_types text[],file_size_limit bigint);
create table storage.objects(id uuid default gen_random_uuid() primary key,bucket_id text,name text);
alter table storage.objects enable row level security;
