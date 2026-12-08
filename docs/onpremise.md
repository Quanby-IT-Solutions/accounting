# Cloud and on-premise installation

Cloud remains the default (`DEPLOYMENT_MODE=cloud`). The usual `docker compose`
commands continue using the configured cloud PostgreSQL database and AWS S3.

On-premise mode runs the same application on a local server, with PostgreSQL and
private attachment files in Docker volumes on that machine. Clients connect to
that server over the local network. Internet is not needed for password login,
accounting, local uploads/downloads, invoice PDFs or OCR once the images and OCR
models have been prepared. The server and its local network must remain available.

These are separate installations. Selecting a mode does not copy, merge or sync
cloud records, cloud S3 files, or local records. Existing browser offline snapshots
and drafts still have their existing scope; they are not a replacement for the
local database and do not provide complete accounting while disconnected from
both servers.

To save new uploaded files locally and in S3, see [hybrid storage](hybrid-storage.md).
Database replication and safe promotion require the separate operator setup in
that guide; selecting a file-storage mode does not enable database failover.

For an Ubuntu server with a separate disk mounted at `/data`, use the optional
[data-disk configuration](data-disk.md). It places database files, uploads and OCR
models under `/data/qcas` using bind mounts instead of the default named volumes.

## Prepare a local installation

Install Docker with the Compose plugin, then from the project directory:

```sh
cp .env.onprem.example .env.onprem
```

Fill every required setting in `.env.onprem`. Use different random secrets for
`POSTGRES_PASSWORD`, `ONPREM_DB_PASSWORD`, `BETTER_AUTH_SECRET` and `PADDLEOCR_TOKEN`
(for example, generate each separately with `openssl rand -hex 32`). Set the
initial administrator's email, name and a strong password. Keep this file private.
No AWS credentials or cloud database URL are needed.

For a server used by multiple computers, set `APP_URL` to that server's LAN origin,
for example `http://192.168.1.50:3001`, and `GATEWAY_BIND=0.0.0.0`. Clients must use
that same origin. Allow port 3001 only from the intended local network. The
localhost default is for one computer. A public domain requires working DNS and
HTTPS as usual; environment variables do not supply either. An existing HTTPS
proxy can keep its current 3001 frontend and 3000 API upstreams.

While internet access is available, run:

```sh
sh scripts/setup-onprem.sh
```

This builds images, prepares local OCR models, starts private PostgreSQL,
initializes an **empty local database only**, creates one administrator, and starts
the application. The application connects with a separate database role, not the
PostgreSQL administrator. It does not install demo accounts or sample business
records. Sign in and change the initial administrator password, then configure
your company and create users normally.

Rerunning setup preserves an initialized database and its existing passwords. It
refuses an unrelated or partially initialized nonempty database. If initial setup
fails, inspect the reported failure before retrying; do not delete a volume that
might contain business data. Schema upgrades for an existing installation require
an explicit, reviewed migration and backup; setup does not push new schema into
an existing database.

Every manual on-premise Compose command must use the same project and files:

```sh
docker compose -p qaccounting-onprem --env-file .env.onprem -f docker-compose.yml -f docker-compose.onprem.yml ps
docker compose -p qaccounting-onprem --env-file .env.onprem -f docker-compose.yml -f docker-compose.onprem.yml logs --tail=80 backend ocr-worker
```

The setup script creates empty `apps/backend/.env` and `apps/web/.env` files if
missing, without overwriting existing files. The overlay explicitly supplies the
local database, mode, URLs and authentication settings. Cloud configuration can
stay in its existing files. Rebuild the web image when changing `APP_URL` because
public URLs are embedded during the build.

## Install on a machine with no internet

Prepare images **for the target CPU architecture** on a connected machine first,
using the target LAN `APP_URL` during the web build. Run the connected setup above
and confirm OCR readiness. Export its images and OCR model cache:

```sh
docker image save qaccounting-onprem-backend qaccounting-onprem-web qaccounting-onprem-ocr-worker nginx:stable-alpine postgres:16-alpine -o onprem-images.tar
docker compose -p qaccounting-onprem --env-file .env.onprem -f docker-compose.yml -f docker-compose.onprem.yml run --rm --no-deps -T --entrypoint tar ocr-worker -C /models -czf - . > ocr-models.tgz
```

Transfer the project (including Docker configs and scripts), images and model
archive to the offline server. Configure its own private `.env.onprem`; do not
transfer a populated database unless deliberately performing a backed-up data
migration. Load the images, restore the model cache and start without downloads:

```sh
docker image load -i onprem-images.tar
# Compose requires these files even when all required values come from the overlay.
# Create them only if absent; preserve any existing files.
test -e apps/backend/.env || touch apps/backend/.env
test -e apps/web/.env || touch apps/web/.env
# Guard against Compose trying to build if this image was not loaded.
docker image inspect qaccounting-onprem-ocr-worker >/dev/null && cat ocr-models.tgz | docker compose -p qaccounting-onprem --env-file .env.onprem -f docker-compose.yml -f docker-compose.onprem.yml run --rm --no-deps --pull never -T --entrypoint tar ocr-worker -C /models -xzf -
sh scripts/setup-onprem.sh --no-build
```

`--no-build` uses preloaded images and models, never pulls or builds, and fails
clearly if something is missing. On-premise OCR starts only from its local cache;
it does not attempt to download models at runtime. Keep the model volume when
restarting. A basic installation check is password sign-in, creating and reading
a record, uploading and downloading a company file, exporting an invoice PDF,
and scanning an invoice with the server's internet disconnected.

## Files, backups and optional services

The on-premise project uses separate persistent volumes for PostgreSQL, private
files and OCR models. Files live under `/data/files` inside the backend container;
they are accessed through authenticated application URLs and are not exposed as
a public directory. Restarting/rebuilding containers preserves these volumes.
Never use `docker compose down -v` on an installation whose data must be retained.

Back up the database and files together during a maintenance window with
application writes stopped. Save the private environment file separately. Example
exports (prefix commands with the same Compose options shown above):

```sh
docker compose -p qaccounting-onprem --env-file .env.onprem -f docker-compose.yml -f docker-compose.onprem.yml stop gateway web backend
docker compose -p qaccounting-onprem --env-file .env.onprem -f docker-compose.yml -f docker-compose.onprem.yml exec -T postgres pg_dump -U qaccounting --format=custom qaccounting > onprem-database.dump
docker compose -p qaccounting-onprem --env-file .env.onprem -f docker-compose.yml -f docker-compose.onprem.yml run --rm --no-deps --pull never -T --entrypoint tar backend -C /data/files -czf - . > onprem-files.tgz
docker compose -p qaccounting-onprem --env-file .env.onprem -f docker-compose.yml -f docker-compose.onprem.yml up -d --no-build --pull never
```

Check exit codes, keep backups off the server, and test restoration on a separate
installation. Changing passwords in `.env.onprem` does not rotate credentials in
an already initialized PostgreSQL volume.

Google login and external PDF image downloads are disabled in on-premise mode.
Upload company logos to the local installation. Password creation/change uses the
same strength/common-password policy and password history locally; cloud mode
continues its public breached-password screening. No public breach lookup runs
on-premise.

QLegal's local `pdfUrl` points to an authenticated PDF endpoint. API clients must
send the same `x-qlegal-api-key` when downloading it; browser clients can use their
signed-in session. Each download rechecks invoice access and the saved PDF's hash.
Cloud PDF URLs keep their existing signed-link behavior.

Email verification codes, reset links and notifications need an available SMTP
server. Without one, use password login and authorized administrator password
resets. For a LAN relay, configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`,
`EMAIL_USER` (sender) and optionally `EMAIL_PASS` in `.env.onprem`; credential-free
LAN relays can omit `EMAIL_PASS`. There is no automatic Gmail fallback on-premise.
Internet integrations naturally require their corresponding service to be
reachable; they are separate from local accounting and storage.

## Enabling trusted client address

By default, sign-in rate limits and `security_events.ip_address` use the leftmost `X-Forwarded-For` value, which the caller controls (AUTH-2). To switch to the address your gateway actually saw:

1. In your gateway nginx, apply `docker/nginx/trusted-client-address.conf.example`. It overwrites `X-Forwarded-For` with `$remote_addr` instead of appending to it. Add the `set_real_ip_from` block only if another proxy sits in front of the gateway. `docker/nginx/default.conf` itself is not changed.
2. Backend: set `AUTH_CLIENT_ADDRESS_MODE=trusted` and `TRUSTED_PROXY_CIDRS` to the gateway and web container addresses (for example, the Compose network range).
3. Web: set `FORWARD_CLIENT_ADDRESS=true`. The web proxy and server-side calls then forward one address: the rightmost `X-Forwarded-For` entry, which the gateway set.
4. Restart, then fail one sign-in on purpose and check that `security_events` records your workstation's address, not a container address.

If the backend starts in `trusted` mode with `NODE_ENV=production` and an empty `TRUSTED_PROXY_CIDRS`, it logs a warning: every request would then share one sign-in limit. To switch back, unset the three keys and restore the nginx line; no code change or migration is involved.

## Optional API throttling

`THROTTLE_ENABLED=true` (API-4, off by default) adds a per-client limit to the API: 600 requests per minute by default (`THROTTLE_LIMIT`, `THROTTLE_TTL` in ms), and 10 per minute on public buyer links and their PDFs (`THROTTLE_STRICT_LIMIT`, `THROTTLE_STRICT_TTL`). Offline sync, OCR, upload and health are never throttled. It requires `AUTH_CLIENT_ADDRESS_MODE=trusted` ("Enabling trusted client address" above). Without it, the throttler stays off and startup logs a warning, because every request through the web proxy would otherwise share one limit. Throttled calls get 429 with `Retry-After`, which the web app already shows as "Too many attempts".

## Optional Redis for several backend replicas

Each backend process counts sign-in attempts in its own memory, so with two replicas a limit of 10 failed sign-ins per minute becomes 10 per replica. A single backend (the Compose default) doesn't need Redis.

To share the counts, run a Redis 6 or later that only the backends can reach, then set `REDIS_URL` (for example `redis://redis:6379`) on every backend. Keys start with `REDIS_KEY_PREFIX` (default `qeinvoicing`), are named `qeinvoicing:auth-rate-limit:<address>|<path>`, and expire with their window. No Redis service is added to the compose files; add your own.

If Redis stops answering, each counter call gives up after 250 ms and that request is counted in the backend's memory instead, exactly as without Redis. The backend then skips Redis for 30 seconds before trying again, logs one warning per minute while it is down, and logs once when it is back. Sign-in and health keep working. To turn it off, unset `REDIS_URL` and restart.

With `THROTTLE_ENABLED=true` as well ("Optional API throttling" above), the API limits are shared through the same Redis (RED-2), so 600 requests per minute is the total across replicas. Redis follows the same rule: a slow or unreachable Redis never fails or delays a request by more than 250 ms; that replica counts in memory until Redis returns.

With `REDIS_URL` set, the full health body (`HEALTH_DETAILS` unset) adds `checks.redis.status` (`up` or `down`). The health check waits at most 500 ms for Redis, and a Redis outage never changes the overall `status`, which follows the database only. `HEALTH_DETAILS=minimal` leaves the Redis entry out.
