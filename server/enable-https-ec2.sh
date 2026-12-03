#!/usr/bin/env bash
set -euo pipefail
ip="${1:?Pass the confirmed EC2 public IPv4 address}"
if [[ ! "$ip" =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]]; then echo "Expected an IPv4 address" >&2; exit 1; fi
sudo install -d -m 755 /var/www/aquatrack-acme
sudo tee /etc/nginx/sites-available/aquatrack-http >/dev/null <<NGINX
server {
 listen 80;
 server_name $ip;
 location ^~ /.well-known/acme-challenge/ {
  root /var/www/aquatrack-acme;
  try_files \$uri =404;
 }
 location / { return 308 https://$ip\$request_uri; }
}
NGINX
sudo ln -sfn /etc/nginx/sites-available/aquatrack-http /etc/nginx/sites-enabled/aquatrack-http
if [[ $(readlink /etc/nginx/sites-enabled/default || true) == /etc/nginx/sites-available/default ]]; then
 sudo unlink /etc/nginx/sites-enabled/default
fi
sudo nginx -t
sudo systemctl reload nginx
sudo /opt/aquatrack-certbot/bin/certbot certonly --non-interactive --agree-tos --register-unsafely-without-email --preferred-profile shortlived --webroot -w /var/www/aquatrack-acme --ip-address "$ip"
sudo tee /etc/nginx/sites-available/aquatrack-https >/dev/null <<NGINX
server {
 listen 443 ssl;
 server_name $ip;
 ssl_certificate /etc/letsencrypt/live/$ip/fullchain.pem;
 ssl_certificate_key /etc/letsencrypt/live/$ip/privkey.pem;
 ssl_protocols TLSv1.2 TLSv1.3;
 client_max_body_size 8m;
 location /api/ {
  proxy_pass http://127.0.0.1:8080;
  proxy_set_header Host \$host;
  proxy_set_header X-Real-IP \$remote_addr;
  proxy_set_header X-Forwarded-Proto https;
 }
 location / { return 404; }
}
NGINX
sudo ln -sfn /etc/nginx/sites-available/aquatrack-https /etc/nginx/sites-enabled/aquatrack-https
sudo nginx -t
sudo systemctl reload nginx
sudo tee /etc/systemd/system/aquatrack-certificate.service >/dev/null <<'UNIT'
[Unit]
Description=Renew AquaTrack HTTPS certificate

[Service]
Type=oneshot
ExecStart=/opt/aquatrack-certbot/bin/certbot renew --quiet --deploy-hook "systemctl reload nginx"
UNIT
sudo tee /etc/systemd/system/aquatrack-certificate.timer >/dev/null <<'UNIT'
[Unit]
Description=Check AquaTrack certificate renewal twice daily

[Timer]
OnCalendar=*-*-* 03,15:00:00
Persistent=true

[Install]
WantedBy=timers.target
UNIT
sudo systemctl daemon-reload
sudo systemctl enable --now aquatrack-certificate.timer
curl --resolve "$ip:443:127.0.0.1" -fsS "https://$ip/api/health"
