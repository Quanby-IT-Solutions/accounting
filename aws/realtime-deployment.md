# Workspace realtime deployment

The browser connects to its current origin at `/socket.io/`, with namespace
`/realtime`. The backend validates the normal login cookie, origin, current
account, and company before delivering invalidation metadata. HTTP data still
comes from the authenticated API. Keep the frontend HTTPS origin in both
`CORS_ORIGINS` and `BETTER_AUTH_TRUSTED_ORIGINS`.

## Local development and Docker Compose

Docker Compose publishes the gateway at `127.0.0.1:3001` and `127.0.0.1:3000` by
default, keeping both original frontend and API host ports. Both ports route
`/socket.io` and `/socket.io/*` directly to `backend:3000`, preserving
cookies and WebSocket upgrades. All other requests, including `/api/*`, reach
`web:3001`, whose API adapters resolve their backend upstream at runtime. The web,
backend and OCR containers are not directly published on the host. Root `APP_URL`
configures the shared public origin; rebuild the web image after changing it.

Outside the Compose gateway, the Next.js rewrite provides a fallback:
The external rewrite in `apps/web/next.config.ts` forwards `/socket.io/:path*`
including WebSocket upgrades and cookies. Its default backend is
`http://localhost:3000` in development and `http://backend:3000` in production
containers. `SOCKET_IO_UPSTREAM`, then `API_BASE_URL`, overrides that destination;
only the URL origin is used. Rewrites are generated at **build time** for a
production Next.js build. Set `SOCKET_IO_UPSTREAM` in the build environment when
building for another topology. The ordinary `/api/v1` proxy continues to resolve
its upstream at runtime.

Next.js automatic trailing-slash redirects are disabled so the standard
`/socket.io/` Engine.IO path reaches the rewrite without a `308` response.

The installed Next.js Node server handles external rewrite upgrades in
`next/dist/server/lib/router-server.js` and proxies them with `ws: true` in
`router-utils/proxy-request.js`. This fallback applies to `next dev`, `next start`,
and the standalone Node server, not a static export or a serverless host that
cannot accept WebSocket upgrades.

## EC2 nginx

An existing HTTPS virtual host for `qaccounting.quanbyit.com` using frontend port
3001 and backend port 3000 can remain unchanged. Both host ports enter the same
gateway, so separate `/api` or `/socket.io` locations pointing to port 3000 still
retain Next.js API adapters and direct backend socket handling. Existing nginx
rules must preserve request paths and the public Host/scheme headers. Set
`GATEWAY_PORT` to the frontend port the proxy already uses, including in any
existing root `.env` override; the compatibility API port remains 3000.

The legacy snippets `qaccounting-gateway.conf` and `qaccounting-realtime.conf`
contain explicit port 8080 upstreams. Deployments already using those snippets
can retain `GATEWAY_PORT=8080`; the default 3001 matches the frontend port from
the original Compose deployment. Keep the existing host configuration and match
Docker's port to it.

For an external TLS load balancer, publish the gateway with
`GATEWAY_BIND=0.0.0.0`, restrict its port to that load balancer, and forward all
paths to it with the public `Host` and `X-Forwarded-Proto: https`. The gateway
preserves the forwarded scheme and handles the Socket.IO/backend split.

## ECS and an Application Load Balancer

For the Compose topology behind an ALB, use the gateway target for every path.
For separately deployed ECS services, add a higher-priority listener path rule
`/socket.io/*` forwarding to the backend target group (port 3000), and forward
other paths, including `/api/*`, to the web target group so its API adapters stay
in the request path. Apply these rules to the HTTPS listener.
Use an idle timeout greater than the Socket.IO ping interval plus ping timeout;
75 seconds accommodates the current defaults.

When HTTP polling is enabled, enable target-group cookie stickiness for the
backend group so successive Engine.IO requests reach the same task. A broadcast
bus shares update messages; it does not share Engine.IO session state. Direct
WebSocket connections do not require stickiness. Route the socket path directly
at the ALB when running multiple backend tasks; proxying polling through an
unaffined web replica adds another load-balancing hop.

## Broadcasts across backend replicas

`RealtimeBusService` delivers metadata locally and uses PostgreSQL `LISTEN` and
`pg_notify` to forward it to peer backend processes. It sends only company/module/
collection identifiers, an actor identifier, and a timestamp. Peers revalidate
their own connected sessions before delivery. Same-process echoes are discarded.
No migration, table, or external broker is needed.

Set server-only `REALTIME_DATABASE_URL` to a direct or **session-mode** connection
to the same PostgreSQL database as `DATABASE_URL`. The listener holds one dedicated
connection per backend process; budget this in the database connection limit.
If `DATABASE_URL` already supports persistent sessions, the override is optional.
The listener uses the database package's existing TLS/certificate settings.
Supply this URL with the backend environment/secrets mechanism; never expose it
as a `NEXT_PUBLIC_*` variable or commit a credential.

For ECS, add a backend container `secrets` entry named `REALTIME_DATABASE_URL`
referencing the appropriate Secrets Manager key or SSM parameter. The task
execution role must be able to read that exact secret. Keep the same reference
in every backend task definition so all replicas listen to the same database.

Supabase transaction poolers on port 6543 cannot retain `LISTEN` state. Copy the
direct or Session pooler connection string from the Supabase Connect dialog into
`REALTIME_DATABASE_URL`. The service detects known Supabase transaction endpoints
and logs a configuration error instead of silently changing the endpoint.
Local invalidation remains available, but cross-replica delivery requires this
session connection to be healthy.

The bus reconnects with bounded backoff. After listening resumes, each backend
resyncs its current clients so changes missed during the listener outage are
refetched. Browser reconnects similarly trigger a catch-up refresh. Notifications
are invalidation hints rather than a durable event log: clients always refetch
the latest authoritative data through HTTP.

The browser also reconciles visible data on focus, network restoration and once
per minute, covering an isolated missed publication while its socket remains
connected. Bursts are batched and in-flight refreshes serialized. Editing forms
defer snapshot replacement until the editor closes or the draft is pristine.

## Previously local records

Supplemental GAM collections, payroll and time sheets now use authenticated,
company-scoped server storage. Browser-local filters, drafts and tour progress
remain local. Old unscoped `quanby:<module>:<collection>` localStorage entries are
left untouched and are not automatically uploaded: those keys contain no company
identity. Review and explicitly import any historical device-only records into
the correct company during migration. This change does not delete those browser
entries or alter existing persisted accounting records.

## Checks

- A cookie-free `GET /socket.io/?EIO=4&transport=polling` reaches Engine.IO rather
  than returning the Next.js HTML page. Namespace authentication still rejects
  unauthenticated clients.
- Sign in normally on the frontend, then verify a `101` WebSocket upgrade to
  `/socket.io/` and a successful `/realtime` namespace connection. Do not copy
  session cookies into commands or logs.
- Open two sessions in the same company; change a record in one and verify the
  other updates without a document reload, lost filters, or overwritten drafts.
- Repeat with two backend replicas, with the browser attached to one replica and
  the HTTP mutation served by the other. A user in a different company receives
  no update.
- Restart one backend or interrupt its database listener, then verify reconnect
  catch-up and that listener counts do not grow after repeated reconnects.

## References

- [Socket.IO multiple nodes and stickiness](https://socket.io/docs/v4/using-multiple-nodes/)
- [Supabase connection modes](https://supabase.com/docs/guides/database/connecting-to-postgres)
- [PostgreSQL NOTIFY and payload limits](https://www.postgresql.org/docs/current/sql-notify.html)
