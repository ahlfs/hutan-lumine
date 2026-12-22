#!/usr/bin/env bash
# Build produksi lalu publikasikan ke /srv/hutan-lumina/web dan pasang blok Caddy.
# Aman dijalankan ulang: blok Caddy hanya disisipkan sekali (penanda marka).
set -euo pipefail

cd "$(dirname "$0")/.."

MARKER='# --- hutan-lumina ---'
CADDYFILE=/etc/caddy/Caddyfile
BLOCK_FILE=deploy/caddy/lumina.caddy
WEB_DIR=/srv/hutan-lumina/web
DOMAIN=lumina.ahlulfirdaus.cv

echo "== 1/5 build"
npm run build

echo "== 2/5 salin dist ke $WEB_DIR"
mkdir -p "$WEB_DIR"
if command -v rsync >/dev/null 2>&1; then
  rsync -a --delete dist/ "$WEB_DIR/"
else
  rm -rf "${WEB_DIR:?}/"* && cp -a dist/. "$WEB_DIR/"
fi
# Caddy berjalan sebagai user caddy -> pastikan direktori bisa ditelusuri.
chmod -R a+rX /srv/hutan-lumina

echo "== 3/5 pasang blok Caddy bila belum ada"
if ! grep -qF "$MARKER" "$CADDYFILE"; then
  backup="${CADDYFILE}.bak-lumina-$(date +%Y%m%d-%H%M%S)"
  cp "$CADDYFILE" "$backup"
  echo "backup Caddyfile: $backup"
  {
    printf '\n'
    cat "$BLOCK_FILE"
  } >> "$CADDYFILE"
else
  echo "blok hutan-lumina sudah ada, dilewati"
fi

echo "== 4/5 validasi + reload Caddy"
caddy validate --config "$CADDYFILE" --adapter caddyfile
# `caddy validate` dijalankan sebagai root dan bisa membuat file log milik root;
# Caddy service berjalan sebagai user `caddy`, jadi kembalikan kepemilikannya.
if [ -e /var/log/caddy/lumina.log ]; then
  chown caddy:caddy /var/log/caddy/lumina.log
fi
systemctl reload caddy

echo "== 5/5 cek HTTPS"
sleep 2
if curl -sfI -m 15 "https://${DOMAIN}" | head -5; then
  echo "OK: https://${DOMAIN} merespons"
else
  echo "PERINGATAN: https://${DOMAIN} belum merespons (cek DNS/TLS: dig +short A ${DOMAIN})" >&2
  exit 1
fi
