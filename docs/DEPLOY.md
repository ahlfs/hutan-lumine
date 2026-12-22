# Deploy Hutan Lumina

Game adalah bundle statis (Vite → `dist/`). Caddy di VPS ini yang menyajikannya di
`https://lumina.ahlulfirdaus.cv`.

## Sekali jalan

1. DNS: A record `lumina` → `49.128.189.1` (sudah aktif; cek `dig +short A lumina.ahlulfirdaus.cv`).
2. Jalankan:

   ```bash
   ./scripts/deploy.sh
   ```

   Skrip melakukan: `npm run build` → salin `dist/` ke `/srv/hutan-lumina/web`
   (world-readable karena Caddy jalan sebagai user `caddy`) → sisipkan blok
   `deploy/caddy/lumina.caddy` ke `/etc/caddy/Caddyfile` bila penanda
   `# --- hutan-lumina ---` belum ada (dengan backup `.bak-lumina-<timestamp>`)
   → `caddy validate` → `systemctl reload caddy` → cek HTTPS.

## Jebakan yang sudah pernah kena

- `caddy validate` dijalankan sebagai root dan bisa membuat `/var/log/caddy/lumina.log`
  milik `root` (mode 600). Saat reload, Caddy (user `caddy`) gagal membuka file itu dan
  **reload ditolak** (config lama tetap jalan). `deploy.sh` sekarang melakukan
  `chown caddy:caddy /var/log/caddy/lumina.log` sebelum reload.
- `/root` tidak bisa ditembus user `caddy`; karena itu hasil build disalin ke `/srv`.
- Cache: `/assets/*` di-hash Vite → `immutable` 1 tahun; `index.html` dan file lain `no-cache`.

## Cek setelah deploy

```bash
curl -sI https://lumina.ahlulfirdaus.cv | head -3          # 200
curl -s  https://lumina.ahlulfirdaus.cv | grep -o '<title>[^<]*'
curl -sI https://lumina.ahlulfirdaus.cv/assets/<file>.js | grep -i cache-control
```

Verifikasi perilaku di browser sungguhan (Playwright):

```bash
node scripts/verify-page.mjs "https://lumina.ahlulfirdaus.cv/?debug=1"
npx playwright test        # 8 tes smoke terhadap build produksi (vite preview :4321)
```

## Rollback

```bash
ls -t /etc/caddy/Caddyfile.bak-lumina-* | head -1      # backup terbaru
cp <backup> /etc/caddy/Caddyfile && systemctl reload caddy
```

Menghapus situs: kembalikan backup Caddyfile (tanpa blok `# --- hutan-lumina ---`) lalu reload.
