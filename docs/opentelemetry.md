# OpenTelemetry (optional)

The backend can export traces and HTTP metrics to an OpenTelemetry collector over OTLP/HTTP (OBS-4). It is **off by default**: with `OTEL_ENABLED` unset, `main.ts` loads no OpenTelemetry package and the backend behaves exactly as before.

## Turn it on

| Key | Default | Meaning |
|---|---|---|
| `OTEL_ENABLED` | unset (off) | `true` turns export on. Any other value keeps it off. |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | unset | The collector's OTLP/HTTP base URL, for example `http://otel-collector:4318`. Traces go to `/v1/traces`, metrics to `/v1/metrics`. Without a valid http(s) URL, startup prints one warning and export stays off. |
| `OTEL_SERVICE_NAME` | `qeinvoicing-backend` | The `service.name` resource attribute. |

At startup the backend prints `[otel] exporting traces and metrics for <service> to <endpoint>`.

## What is exported

- One server span per API request (`GET /api/v1/...`), with Express, Nest and `pg` child spans, so you can see where invoice posting, PDF preparation and BIR calls spend their time. Health checks are not traced.
- Redis command spans when `REDIS_URL` is set (command name only, no keys or values).
- HTTP server duration metrics every 10 seconds.
- With `LOG_FORMAT=json`, each log line written inside a request carries `trace_id` and `span_id`. Logs themselves are not exported.

## What is never exported (risky flow F7)

Every span passes the same redaction rules as the logs (`@repo/observability`) before it leaves the process:

- Attributes named after a redaction class are dropped: authorization, cookies, passwords, tokens, emails, TINs and the rest of `redaction-manifest.json`.
- Buyer-link and reset-link path tokens in span names and URL attributes become `[redacted]`.
- Query strings are dropped from spans entirely (`?[redacted]`), because search text can be a TIN, an email or a buyer name.
- SQL spans carry the parameterised statement (`... where id = $1`) and never the bound values.

## When the collector is down

Export is batched in the background, so a slow or unreachable collector never holds up a request. Failed exports are dropped, and the backend logs at most one `[otel] export failed` warning per minute. On shutdown it waits at most 3 seconds for a final flush.

## Turn it off

Unset `OTEL_ENABLED` and restart. Nothing is stored in the database.
