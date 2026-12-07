# Operating Chalk-and-Talk Canvas

How to build, deploy, observe, back up and upgrade the application. Owner: Agent 3 (backend and infrastructure).

The binding decisions behind this document are recorded in these places:

- system architecture, "Observability" and "Single-image deployment" (2026-12-07);
- API contract §3 (registration limit) and §5 (upload limits).

## 1. What runs

The application ships as **one image** (`infrastructure/docker/app.Dockerfile`). It holds the Spring Boot backend, and the backend serves the built web app from the same origin, so cookies are first-party and no CORS is needed.

It needs:

| Component | Notes |
|---|---|
| PostgreSQL 17 | All data: users, sessions (Spring Session JDBC), boards, curriculum, AI conversations and Flyway history |
| Asset storage | `filesystem` (a volume) or `s3` (any S3-compatible bucket); ADR-007 |
| A TLS reverse proxy | Terminates HTTPS and forwards to the app. The example uses Caddy. |
| An AI provider | None yet (ADR-009). AI stays disabled (`features.ai: false`) and needs nothing. |

`infrastructure/docker-compose.prod.example.yml` wires these on one host:

- `proxy` (Caddy) is the only service that publishes ports (80 and 443).
- `app` is the application image.
- `postgres` runs on an internal network with no internet route.

**Run one instance.** Rate limits and AI stream slots are kept in memory per instance (§6), so several instances would multiply the limits. Sessions are in the database and would survive a move to several instances, but the limits would not.

## 2. Build the image

From the repository root:

```sh
docker build -f infrastructure/docker/app.Dockerfile -t chalk-and-talk:1.0.0 .
```

The build has three stages:

1. **Node 24 and pnpm** (version from `packageManager`): `pnpm install --frozen-lockfile`, then `pnpm build`, which produces `frontend/apps/web/dist`.
2. **JDK 21:** `./gradlew bootJar`, then the jar is unpacked with `-Djarmode=tools`.
3. **Runtime:** a JRE 21 image, running as the non-root user `10001`.

`app.Dockerfile.dockerignore` limits the context to `frontend/`, `backend/` and `contracts/canvas/`, without `node_modules`, build output, `.env` files or logs.

The image contains no credentials. It sets these defaults:

- `SERVER_PORT=8080`
- `SPA_ROOT=/app/web`
- `STORAGE_FILESYSTEM_ROOT=/var/lib/chalkandtalk/assets` (a volume)
- `JAVA_OPTS="-XX:MaxRAMPercentage=75 -XX:+ExitOnOutOfMemoryError"`

Give the container at least 1 GiB of memory.

## 3. Deploy (compose example)

```sh
cp infrastructure/.env.prod.example infrastructure/.env.prod      # replace every placeholder
docker compose --env-file infrastructure/.env.prod -f infrastructure/docker-compose.prod.example.yml up -d --build
docker compose --env-file infrastructure/.env.prod -f infrastructure/docker-compose.prod.example.yml ps
```

`infrastructure/.env.prod` is gitignored. Keep it readable by the operator only.

The compose file sets these for you:

- `POSTGRES_HOST`
- `APP_PUBLIC_ORIGIN=https://<APP_DOMAIN>` (share links)
- `TRUSTED_PROXIES` (the proxy's fixed address, so `X-Forwarded-For` is honoured from it only)
- `SESSION_COOKIE_SECURE=true`
- `SPA_ROOT`

The postgres container receives only the three database variables, so no other secret reaches it.

### Configuration reference

Required:

| Variable | Purpose |
|---|---|
| `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD` | Database, also used by the postgres service |
| `APP_DOMAIN` | Public host name (compose example) |
| `APP_PUBLIC_ORIGIN` | `https://<host>`. Share-link URLs are `<origin>/s/<token>`. Set by the compose example. |

Optional (defaults in brackets):

| Variable | Purpose |
|---|---|
| `STORAGE_TYPE` [`filesystem`] | `s3` with `STORAGE_S3_*` (see `backend/README.md`) |
| `TRUSTED_PROXIES` [empty] | Proxy addresses or CIDRs whose `X-Forwarded-For` is honoured |
| `SESSION_COOKIE_SECURE` [`true`] | Never `false` in production |
| `SESSION_TIMEOUT` [`12h`] | Session lifetime |
| `MANAGEMENT_PORT` [unset] | Metrics port (§5). Never publish it. |
| `AUTH_REGISTER_PER_HOUR_PER_IP` [`50`] | §6 |
| `ASSET_UPLOADS_PER_HOUR` [`60`], `ASSET_UPLOAD_BYTES_PER_DAY` [`1GB` = 1 GiB] | §6 |
| `SPA_ROOT` [`/app/web` in the image] | The web app directory. Empty: not served. |
| `SPA_CONTENT_SECURITY_POLICY` | Overrides the web app CSP (§7) |
| `ASSET_ORPHAN_SWEEP_CRON`, `BOARD_REVISION_PRUNE_CRON` | Housekeeping schedules (`-` disables) |
| `AI_*` | Leave `AI_PROVIDER` empty (ADR-009); see `backend/README.md` |
| `JAVA_OPTS` | JVM options |

## 4. Health and readiness

`GET /actuator/health` is public and returns exactly `{"status":"UP"}`, or `503` with `{"status":"DOWN"}`. It includes the database check, so it is both the **container health check** (the image's `HEALTHCHECK`, `depends_on: service_healthy`) and the **readiness signal** for a load balancer. v1 has no separate liveness or readiness endpoints, by architecture decision.

Start-up runs the Flyway migrations before the server accepts requests. Allow up to 2 minutes; the health check has a 120 s start period.

**Shutdown is graceful.** On `SIGTERM` (`java` is PID 1), the server stops accepting connections and waits up to 30 s for requests in flight. The compose example allows 40 s. An AI stream still open after that ends without its terminal event, and the client shows it as interrupted.

## 5. Logs and metrics

### Logs

The application writes **one JSON object per line** to stdout, in Logstash format:

- `@timestamp`, `level`, `logger_name`, `thread_name` and `message`;
- `requestId` for request-scoped lines. That is the `X-Request-Id` the client sent (if valid), or a generated one, and it is returned in the `X-Request-Id` response header and in every problem body.

Ship stdout with the platform's log driver, for example `docker compose logs` or a collector reading the Docker JSON logs.

The logs never contain the following:

- passwords, session IDs or CSRF tokens;
- share-link tokens: paths are redacted to `/s/***` and `/api/v1/shared/***`;
- board content or AI prompts and replies: AI logs only counts, IDs and failure reasons;
- AI provider keys.

### Metrics

Metrics are off unless `MANAGEMENT_PORT` is set. With it set (for example `9090`), the actuator moves to that port, and the port exposes only:

- `GET /actuator/health`
- `GET /actuator/prometheus`, in Prometheus text format: JVM, HTTP server requests (`http_server_requests_seconds`), the Hikari pool (`hikaricp_*`), process and system metrics.

`env`, `heapdump`, `configprops` and every other endpoint are not exposed on either port. The public `/actuator/health` stays on the main port. `/actuator/info` (build information) is public on the main port only while metrics are off. Actuator exposure applies to both ports, so with `MANAGEMENT_PORT` set `info` is not exposed at all; see §11. **Never publish the management port.** Scrape it from inside the compose network:

```yaml
# prometheus.yml (Prometheus attached to the "edge" network of the compose project)
scrape_configs:
  - job_name: chalk-and-talk
    metrics_path: /actuator/prometheus
    static_configs:
      - targets: ["app:9090"]
```

Suggested alerts:

- the health check failing for 2 minutes;
- 5xx rate in `http_server_requests_seconds_count{status=~"5.."}`;
- `hikaricp_connections_pending > 0` for 5 minutes;
- JVM heap above 90 %;
- disk space on the asset and database volumes.

## 6. Rate limits

All limits return `429 RATE_LIMITED` with the CC-2 members (`limit`, `retryAfterSeconds`, `resetsAt`) and a `Retry-After` header. The exception is the failed-login limit, whose problem body has no CC-2 members yet (gap 4 in §11). The counters are **in memory per instance**: they reset on restart and are not shared between instances.

| Limit | Default | Key | Setting |
|---|---|---|---|
| Failed logins | 10 per 15 min | email, and client IP | `chalkandtalk.auth.login-*` |
| Registrations (every attempt, including `409` and `400`) | 50 per hour | client IP | `AUTH_REGISTER_PER_HOUR_PER_IP` |
| Asset uploads (`POST /assets`) | 60 per hour | user | `ASSET_UPLOADS_PER_HOUR` |
| Uploaded bytes | 1 GiB per UTC day | user | `ASSET_UPLOAD_BYTES_PER_DAY` |
| Shared-board viewers | 120 per minute | client IP | `chalkandtalk.sharing.viewer-requests-per-minute` |
| Copy board | 10 per hour | user | `chalkandtalk.sharing.copies-per-hour` |
| AI | per minute, concurrent streams, daily tokens, conversations per hour | user | `AI_*` (API §8) |

**Client IP.** Behind the proxy, set `TRUSTED_PROXIES` to the proxy's address. Otherwise every request appears to come from the proxy, and one client can exhaust the per-IP limits for everyone. The compose example sets it.

**Uploads.** Each upload attempt counts toward the hourly limit. Bytes count, at the received file size, when the attempt is within both limits. An upload refused at the daily allowance does not use any of it. Board thumbnails have their own endpoint and are not counted.

## 7. Web app serving and security headers

When `SPA_ROOT` is set, the backend serves the built web app:

- `/assets/**` (Vite's content-hashed files): `Cache-Control: max-age=31536000, public, immutable`.
- `index.html` and the other root files: `Cache-Control: no-store`, so a deployment takes effect on the next page load.
- **App routes** (any path outside `/api`, `/actuator` and `/v3` whose last segment has no file extension, such as `/boards/<id>` or `/s/<token>`) get `index.html`.
- A missing file is `404`, never `index.html`, and so is an unknown `/api/**` path (`404` problem+json).
- Anonymous `GET` is allowed only for these web-app paths, and only while `SPA_ROOT` is set. Everything under `/api/**`, `/actuator/**` and `/v3/**` keeps the API rules.

Security headers:

- **All responses** carry `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` and `Referrer-Policy: no-referrer`. With no Referer, share-link tokens cannot leak to other sites.
- **Web-app responses** also carry this `Content-Security-Policy`:

```
default-src 'self'; script-src 'self' 'unsafe-eval'; style-src 'self' 'unsafe-inline';
img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; worker-src 'self' blob:;
media-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'
```

The directives follow what the app does:

- **Scripts** are same-origin modules. `'unsafe-eval'` is needed because the canvas renderer (PixiJS v8) compiles shader uniform code with `new Function` and stops with an error without it. That stays true until `@cat/canvas-engine` imports `pixi.js/unsafe-eval`; change request to Agent 2 in the operational-readiness PR description.
- **Checked in a browser** (2026-12-07, headless Chromium against the built image). The check signs up, opens the boards list, opens a board and draws on the canvas, then opens a not-found route.
  - With this policy: no CSP violations, no page errors, no failed requests.
  - With `'unsafe-eval'` removed: the board's canvas never appears within 30 s; the login and boards pages are unaffected.
- **Styles** need `'unsafe-inline'` because libraries set inline `style` attributes.
- **Images and media** come from the same origin, plus `data:` and `blob:` URLs (canvas exports, imported pictures and PDF page renders).
- **The PDF worker** is a same-origin module worker.

The browser check above covers this policy. `SPA_CONTENT_SECURITY_POLICY` replaces it, for example to add a reporting endpoint.

The proxy should add `Strict-Transport-Security`. Caddy serves HTTPS only and redirects HTTP; add the header in the Caddyfile once the domain is permanent.

## 8. Database migrations

Flyway runs on every start, **forward only**, with these settings in `application.yml`:

- `validate-on-migrate`: a database whose applied migrations differ from the code refuses to start;
- `validate-migration-naming`;
- no `out-of-order`;
- no `baseline-on-migrate`;
- `clean-disabled`.

`spring.jpa.hibernate.ddl-auto` is `validate`, so the entity mappings must match the migrated schema.

`MigrationFilesTest` runs in CI and checks two rules:

- **Naming.** Files are named `V<nnn>__<module>_<description>.sql` and numbered without gaps.
- **Immutability.** A released migration never changes. `src/test/resources/db/migration-checksums.txt` lists the SHA-256 of each one (line endings normalised). A changed file fails the build. A new migration must be added to that list in the PR that adds it.

**Upgrade procedure:**

1. Back up (§9).
2. Deploy the new image: `docker compose ... up -d app`.
3. Flyway applies the new migrations at start-up. Watch the log for `Successfully applied` and wait until the container is `healthy`.

**Rollback** means restoring the backup taken in step 1 and running the previous image. There are no down migrations. Migrations are written to be additive where possible, so the previous image usually still works with the new schema, but that is not guaranteed.

## 9. Backup and restore

`infrastructure/backup/backup.sh` and `restore.sh` work against the compose example. Set `COMPOSE` to point them at another project. Both run the database tools inside the postgres container, as its `POSTGRES_USER`, so no credential is passed around.

```sh
infrastructure/backup/backup.sh /srv/backups          # -> /srv/backups/<UTC stamp>/{database.dump,assets.tar,SHA256SUMS}
infrastructure/backup/restore.sh /srv/backups/20261207T020000Z
```

### Backup

- **Database.** `pg_dump --format=custom --no-owner --no-privileges` takes one consistent snapshot while the app runs.
- **Assets** (filesystem storage). A `tar` of the assets volume, taken after the dump. A file uploaded between the two has no row and is removed by the orphan sweep. A file deleted between the two can be missing after a restore. For a fully consistent copy, stop `app` for the backup.
- **Assets** (S3 storage). Not copied by the script; use bucket versioning or replication.
- **Checksums.** `SHA256SUMS` covers every file.

### Restore

1. Checks the checksums.
2. Stops `app`.
3. Recreates the database and runs `pg_restore --no-owner --no-privileges --exit-on-error --single-transaction`, with the dump on stdin.
4. Replaces the asset files.
5. Starts `app`. Flyway validates the restored history.

### Verification

- **Automated.** `BackupRestoreTest` (backend tests, run in CI) dumps a PostgreSQL 17 database holding real data with exactly these options and restores it into an empty database. It then checks that the rows, the board document and the Flyway history match, that `Flyway.validate()` passes, and that no migration is pending.
- **Manual drill** (2026-12-07, compose example built from this branch):
  1. Seeded a teacher, a board and an uploaded PNG.
  2. Ran `backup.sh`.
  3. Deleted the board and the asset file (its content then returned `500`).
  4. Ran `restore.sh`, which took 9 s.
  5. The app came back healthy and Flyway validated 9 migrations. The board returned `200`, the asset bytes matched the upload (SHA-256), and the pre-backup session still worked.
- **Container paths.** The scripts read the asset directory from the container's own `STORAGE_FILESYSTEM_ROOT` inside `sh -c`, and stream the dump through stdin. No absolute container path is passed as an argument, so Git Bash on Windows cannot rewrite one.
- **Quarterly.** Repeat the drill: restore the latest backup into a scratch project (`COMPOSE="docker compose -p restore-drill ..."`) and sign in.

### Schedule and retention

Run `backup.sh` daily, for example from cron at a quiet hour. Then:

- copy the directory off the host to encrypted storage;
- keep 7 daily, 4 weekly and 12 monthly backups;
- treat backups as sensitive, because they contain teachers' data and password hashes.

## 10. Operational checklist

- [ ] `.env.prod` has real, unique values and is not readable by others. There are no placeholders left.
- [ ] `APP_DOMAIN` resolves to the host, and ports 80 and 443 are open.
- [ ] `SESSION_COOKIE_SECURE=true` and `TRUSTED_PROXIES` are set (the compose example does both).
- [ ] The management port is not published. Prometheus scrapes it internally, if used.
- [ ] Daily backups run and are copied off the host. A restore drill has been done.
- [ ] Logs are collected and the health check is alerted on.
- [ ] Only one `app` instance runs (§1).

## 11. Known gaps

1. **In-memory limits and AI slots.** These make the deployment single-instance (§1, §6).
2. **`'unsafe-eval'` in the CSP.** It is needed until the canvas engine imports `pixi.js/unsafe-eval` (§7, change request to Agent 2).
3. **CI does not build the image.** The workflows belong to the Lead Architect. The image was built and run locally (the drill in §9 and the browser check in §7).
4. **The login `429` lacks the CC-2 members.** Its problem has no `limit`, `retryAfterSeconds` or `resetsAt` and no `Retry-After` header, unlike the other limits. It predates this work and is reported as a follow-up.
5. **`/actuator/info` disappears when metrics are on.** System architecture lists it as public. Exposing it again would also put it on the management port, which may expose only `health` and `prometheus` (ops decision Q3). Nothing in the web app uses it. The Lead Architect decides which rule wins.
6. **springdoc serves `/v3/api-docs` in production.** It requires a session (it is not on the anonymous allow-list), and springdoc logs a startup warning. Turning it off in production (`SPRINGDOC_APIDOCS_ENABLED=false`) is a deployment choice; `exportOpenApi` needs it on.
