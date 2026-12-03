#!/usr/bin/env bash
set -euo pipefail
role="${1:?Enter owner or staff_admin}"
username="${2:?Enter the username}"
display_name="${3:-$username}"
while true; do
 read -rsp "New password for $username (10–128 characters): " account_password
 printf '\n'
 if (( ${#account_password} < 10 || ${#account_password} > 128 )); then
  echo 'Use 10 to 128 characters. Try again.'
  continue
 fi
 read -rsp "Repeat password: " repeat_password
 printf '\n'
 if [[ "$account_password" == "$repeat_password" ]]; then break; fi
 echo 'Passwords do not match. Try again.'
done
printf '%s\n' "$account_password" |
 sudo -n -u postgres env PGHOST=/var/run/postgresql PGDATABASE=aquatrack node /opt/aquatrack/create-account.cjs activate "$role" "$username" "$display_name"
unset account_password repeat_password
