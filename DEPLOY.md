# Deployment Guide for Ubuntu Server (Bokhyllan)

This document is written so an operator or AI deployment agent can deploy **Bokhyllan** cleanly, safely, and idempotently onto an Ubuntu 22.04 / 24.04 server.

---

## 1. Recommended Storage Architecture

**Do NOT store the database or uploaded images inside the git repository.**
Instead, keep persistent runtime data strictly **outside** the repo at `/var/lib/library`:

| Path | Purpose | Backed up? | In Git? |
| :--- | :--- | :---: | :---: |
| `/opt/library` | Cloned git repo + built `dist/` bundle | No (rebuildable) | Yes |
| `/etc/library.env` | Runtime secrets & config (`chmod 600`) | Optional (secrets manager) | **No** |
| `/var/lib/library/library.db` | SQLite database (users, sessions, books, editions) | **Yes** | **No** |
| `/var/lib/library/uploads/` | User-uploaded & cached book cover images | **Yes** | **No** |

### Why this is better than `.gitignore`d files inside the repo
1. **Zero risk of accidental deletion** during `git clean`, re-clones, or blue/green directory swaps.
2. **Clean permissions & systemd hardening**: the `library` service user only gets write access to `/var/lib/library` (`ProtectSystem=strict`, `ReadWritePaths=/var/lib/library`).
3. **Simple backups**: backing up the entire app state means backing up one single directory (`/var/lib/library`).
4. **No native DB daemon required**: Node.js 24 includes `node:sqlite` natively (`DatabaseSync`) with WAL mode — zero `node-gyp`, zero Postgres/MySQL server overhead.

> **Important (HTTPS & Mobile Camera):** Mobile browsers (iOS Safari, Android Chrome) **block live camera access (`getUserMedia`) over plain HTTP**. Always terminate HTTPS in front of the app (Caddy or Nginx + Certbot). Photo-upload barcode scanning works regardless, and live scanning works seamlessly over HTTPS.

---

## 2. Option A: Native Ubuntu Deployment (Recommended)

### Step 1: Install Node.js 24 LTS, Git, and SQLite CLI
```bash
sudo apt update
sudo apt install -y curl git ca-certificates sqlite3

# Install Node.js 24 LTS (Node >= 22.13 is required for built-in node:sqlite)
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
sudo apt install -y nodejs

node -v   # Verify v24.x
```

### Step 2: Create dedicated system user & directories
```bash
sudo useradd --system --home /opt/library --shell /usr/sbin/nologin library || true
sudo mkdir -p /opt/library /var/lib/library/uploads
sudo chown -R library:library /var/lib/library
sudo chmod 750 /var/lib/library /var/lib/library/uploads
```

### Step 3: Clone the repo and build
```bash
sudo git clone https://github.com/daerio/library.git /opt/library
cd /opt/library
sudo npm ci
# For root hosting (https://books.example.com/):
sudo npm run build
# For subpath hosting (https://example.com/library/), pass BASE_PATH at build time too:
# sudo BASE_PATH=/library npm run build
sudo chown -R library:library /opt/library
```

*(Note: After building, the server only serves `dist/client` and runs `dist/server/index.js`.)*

### Step 4: Create `/etc/library.env`
Generate a strong random session secret and optionally set an invite code (`REGISTRATION_CODE`) so random internet visitors cannot register accounts on your private server:

```bash
SESSION_SECRET=$(openssl rand -hex 32)
sudo tee /etc/library.env > /dev/null <<EOF
NODE_ENV=production
HOST=127.0.0.1
PORT=3000
# Uncomment for subpath hosting (must match BASE_PATH used during npm run build):
# BASE_PATH=/library
DATA_DIR=/var/lib/library
SESSION_SECRET=${SESSION_SECRET}
TRUST_PROXY=true
SESSION_TTL_DAYS=30
# Uncomment to require an invite code when new users register:
# REGISTRATION_CODE=choose-a-secret-invite-code
EOF

sudo chown root:library /etc/library.env
sudo chmod 640 /etc/library.env
```

> **Note on cookies:** Because `NODE_ENV=production`, session cookies are issued with the `Secure` flag. The app **must** be accessed via HTTPS through your reverse proxy (and `TRUST_PROXY=true` must be set) so browsers store and send the cookie properly.

### Step 5: Install and start the systemd service
```bash
sudo cp /opt/library/deploy/library.service /etc/systemd/system/library.service
sudo systemctl daemon-reload
sudo systemctl enable --now library.service
sudo systemctl status library.service --no-pager
```

Check local health endpoint:
```bash
curl -fsS http://127.0.0.1:3000/api/health
# Expected: {"ok":true,"timestamp":"..."}
```

### Step 6: Configure Reverse Proxy with HTTPS

#### Choice 1: Caddy (simplest automatic HTTPS)
```bash
sudo cp /opt/library/deploy/Caddyfile /etc/caddy/Caddyfile
# Edit /etc/caddy/Caddyfile and replace books.example.com with your domain
sudo systemctl reload caddy
```

#### Choice 2: Nginx + Certbot
```bash
sudo apt install -y nginx certbot python3-certbot-nginx
sudo cp /opt/library/deploy/nginx.conf /etc/nginx/sites-available/library
# Edit /etc/nginx/sites-available/library and replace books.example.com with your domain
sudo ln -sf /etc/nginx/sites-available/library /etc/nginx/sites-enabled/library
sudo nginx -t
sudo systemctl reload nginx
sudo certbot --nginx -d books.example.com
```

---

## 3. Option B: Docker Compose Deployment

If the server already runs Docker:

```bash
sudo mkdir -p /var/lib/library/uploads
sudo chown -R 1000:1000 /var/lib/library   # UID 1000 matches 'node' user in node:24-slim

git clone https://github.com/daerio/library.git /opt/library
cd /opt/library

cat > .env <<EOF
SESSION_SECRET=$(openssl rand -hex 32)
# REGISTRATION_CODE=choose-a-secret-invite-code
EOF
chmod 600 .env

docker compose up -d --build
curl -fsS http://127.0.0.1:3000/api/health
```

Point Caddy or Nginx to `http://127.0.0.1:3000` with HTTPS enabled (using `deploy/Caddyfile` or `deploy/nginx.conf`).

---

## 4. Verification Checklist (Run After Deploy)

1. `curl -fsS http://127.0.0.1:3000/api/health` returns `{"ok":true,...}`.
2. `curl -I https://<your-domain>/` returns `200 OK` with valid TLS certificate.
3. Unauthenticated `curl -i https://<your-domain>/api/books` returns `401 Unauthorized`.
4. Open `https://<your-domain>/` in a browser, register an account (using `REGISTRATION_CODE` if configured), and add a test book with an uploaded cover image.
5. Verify files exist **outside** the repo:
   ```bash
   ls -la /var/lib/library
   ls -la /var/lib/library/uploads
   ```
6. Open the site on a phone over HTTPS, tap **Skanna ISBN**, and confirm both **Live-kamera** and **Skanna från foto** work.

---

## 5. Updating the App (Zero Data Loss)

Because all persistent data lives in `/var/lib/library`, updating is completely safe:

### Native systemd
```bash
cd /opt/library
sudo git pull --ff-only
sudo npm ci
sudo npm run build
sudo chown -R library:library /opt/library
sudo systemctl restart library.service
sudo systemctl status library.service --no-pager
```

### Docker Compose
```bash
cd /opt/library
git pull --ff-only
docker compose up -d --build
```

---

## 6. Backups (SQLite Safe Online Backup)

Because SQLite runs in WAL mode, **always** use `sqlite3 .backup` instead of raw `cp` on a live database:

```bash
BACKUP_DIR="/var/backups/library/$(date +%Y-%m-%d)"
sudo mkdir -p "$BACKUP_DIR"
sudo sqlite3 /var/lib/library/library.db ".backup '${BACKUP_DIR}/library.db'"
sudo tar -czf "${BACKUP_DIR}/uploads.tar.gz" -C /var/lib/library uploads
```

To restore:
1. `sudo systemctl stop library.service`
2. Replace `/var/lib/library/library.db` (remove stale `-wal`/`-shm` files) and extract `uploads.tar.gz` into `/var/lib/library`.
3. `sudo chown -R library:library /var/lib/library`
4. `sudo systemctl start library.service`

*(Consider adding the backup script to a daily cron job or systemd timer and syncing `/var/backups/library` off-server.)*

---

## 7. Security Notes

- Session tokens are generated with 256-bit CSPRNG entropy and stored **SHA-256 hashed** in SQLite.
- Passwords use `crypto.scrypt` with per-user random salt and constant-time verification.
- Uploaded images are validated via **magic bytes** (JPEG/PNG/WebP/GIF only), renamed to UUIDs, stored outside the web root, and served only through authenticated `GET /api/uploads/:filename` after verifying the requesting user owns the book referencing that image.
- External cover downloads (when auto-fetching from book lookups) are restricted to an HTTPS allowlist of known book metadata hosts (`covers.openlibrary.org`, `books.google.com`, `libris.kb.se`, etc.) to prevent SSRF.
- Set `REGISTRATION_CODE` in `/etc/library.env` if you want only invited friends/family to create accounts.
