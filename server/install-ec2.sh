#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
sudo apt-get install -y -qq node-pg
id aquatrack >/dev/null 2>&1 || sudo useradd --system --no-create-home --shell /usr/sbin/nologin aquatrack
sudo -u postgres psql -X -v ON_ERROR_STOP=1 -d postgres -c "do \$\$ begin if not exists(select from pg_roles where rolname='aquatrack') then create role aquatrack login; end if; end \$\$;"
if ! sudo -u postgres psql -XAt -d postgres -c "select 1 from pg_database where datname='aquatrack'" | grep -qx 1; then
 sudo -u postgres createdb aquatrack
fi
sudo -u postgres psql -X -v ON_ERROR_STOP=1 -d aquatrack -c 'create schema if not exists deployment; create table if not exists deployment.migrations (name text primary key);'
apply_migration(){
 local file="$1" name
 name=$(basename "$file")
 if ! sudo -u postgres psql -XAt -d aquatrack -c "select 1 from deployment.migrations where name='$name'" | grep -qx 1; then
  { cat "$file"; printf "\ninsert into deployment.migrations values ('%s');\n" "$name"; } |
   sudo -u postgres psql -X -1 -v ON_ERROR_STOP=1 -d aquatrack >/dev/null
 fi
}
apply_migration server/bootstrap.sql
for file in supabase/migrations/*.sql; do apply_migration "$file"; done
apply_migration server/usernames.sql
sudo -u postgres psql -X -v ON_ERROR_STOP=1 -d aquatrack <<'SQL'
grant authenticated to aquatrack;
grant usage on schema auth to aquatrack;
grant select,insert,update on auth.users to aquatrack;
grant select,insert,delete on auth.sessions to aquatrack;
grant select,insert,update on public.profiles to aquatrack;
drop policy if exists api_account_management on public.profiles;
create policy api_account_management on public.profiles to aquatrack using (current_user = 'aquatrack') with check (current_user = 'aquatrack');
SQL
sudo install -d -m 755 /opt/aquatrack
sudo install -m 644 server/api.cjs server/password.cjs server/create-account.cjs /opt/aquatrack/
sudo tee /etc/systemd/system/aquatrack.service >/dev/null <<'UNIT'
[Unit]
Description=AquaTrack API
After=postgresql.service
Requires=postgresql.service

[Service]
User=aquatrack
WorkingDirectory=/opt/aquatrack
Environment=PGHOST=/var/run/postgresql
Environment=PGDATABASE=aquatrack
Environment=APP_ORIGIN=https://incharaqua.netlify.app
ExecStart=/usr/bin/node /opt/aquatrack/api.cjs
Restart=on-failure
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true

[Install]
WantedBy=multi-user.target
UNIT
sudo systemctl daemon-reload
sudo systemctl enable aquatrack
sudo systemctl restart aquatrack
curl --retry 6 --retry-connrefused --retry-delay 1 -fsS http://127.0.0.1:8080/health
