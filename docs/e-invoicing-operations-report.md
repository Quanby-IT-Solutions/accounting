# Operations Report

Open **Setup → Operations Report** as a platform administrator with an active
workspace. Choose a reporting period in Philippine time and download the JSON
to retain an export of the report. The report counts records from this workspace
and separately labels measurements from its shared API and database infrastructure.

| Measurement                     | Source and period                                                                                                                                                                              |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| System availability             | Independent ingress health checks. Availability requires a completed reporting period with every expected slot measured.                                                                       |
| Service performance             | Successful ingress latency from the independent monitor. On-demand probes measure PostgreSQL round-trip, connection use, API process memory, and process age.                                  |
| Transmission and acknowledgment | Retained CAS v2.1 and v2.2 certification records. The CAS v2.2 rate counts each submission prepared during the period once. Outcomes and timings use evidence recorded before the period ends. |
| Incident response               | Incidents discovered during the period. Known discovery and outcome times determine containment and resolution latency. Coverage shows the share of incidents with measured containment.       |
| Taxpayer support response       | Tickets opened during the period, their first administrator acknowledgment and first resolution audit event. Coverage shows the share with a measured first response.                          |
| Posted invoices and onboarding  | First retained invoice posting snapshots and recorded setup completions. Home-company platform administrators also see totals for directly managed active and archived client workspaces.      |

Use **Record database probe** to take a timestamped on-demand reading. A successful
probe is saved as a separate, append-only record. The report preserves the sample
count and summarizes the observed values for the date range. A zero count means the
queried records contained zero matching events. An unavailable value indicates
missing evidence for that measure.

The in-app probe measures successful readings when the application and database are
reachable. Administrators can acknowledge another user's open ticket from **Support**.
The requester can see that acknowledgment on the ticket. The Operations Report
measures from ticket creation to the first saved acknowledgment and shows how many
tickets contributed to the result. Certification and live standalone transmission
have separate reporting scopes. Live standalone transmission requires an approved
production integration and retained responses. Use the JSON export for internal
operational review.

## Prepare a Bureau filing package

As a home-company platform administrator, open **Setup → Operations Report** and
apply the Philippine reporting dates. Under **Operational report filings**,
prepare a package and enter the reference to
supporting financial-sustainability evidence when available. The package freezes
the report for the selected workspace and period, including measured values,
gaps in evidence, and separately identified managed-client totals where available.
The managed-client totals use direct registry links to the active home company.
Keep the supporting financial document under its evidence reference for handoff.

Download the saved JSON and retain the SHA-256 displayed in the filing register.
Every download uses the saved snapshot. For revised figures, generate a new
package so its report ID and checksum identify the version used for filing.

Use **Share with BIR Monitoring** on a saved package to make that version
available to officers who have an explicit grant for the workspace. In **BIR
Monitoring**, select the taxpayer and the calendar year in which the reporting
period ends, then open **Operational report packages**. Officers can download
the saved JSON and acknowledge receipt of that version. The administrator’s
filing register shows when the package was shared and when an officer first
acknowledged it. Each version has its own receipt history and SHA-256.

Use the format and channel in the Bureau’s instructions for the report. Once that
channel issues a filing receipt, open the saved package and use **Record external
receipt**. Record the channel, submission time, receipt reference, and the reference
to the retained receipt. The register shows **Receipt recorded** for that package.
An acknowledgment in Quanby records receipt in the monitoring portal. Formal
Bureau filing evidence comes from the designated receiving channel.

BIR RMC No. 110-2026 §VII.12 prescribes periodic ESP operational reporting,
including financial sustainability and client onboarding. The Quanby JSON is an
internal evidence package. The receiving office’s instructions determine the
filing format and channel. [BIR RMC No. 110-2026, §VII.12](https://bir-cdn.bir.gov.ph/BIR/pdf/RMC%20No.%20110-2026_redacted.pdf#page=9)

## Independent uptime monitor

Use an operator-managed host outside the API process and database. Give it a private
journal directory on independent persistent storage. Run exactly one sample per
interval with your scheduler, using the exact ingress origin you operate or are
authorized to monitor. The monitor queries that origin's `/api/v1/health` endpoint.
Assign a workspace ID and monitor ID when creating the journal. Begin a new monitor
ID when changing the target or cadence.

Example against a local app using one-minute slots:

```sh
node scripts/einvoice-uptime.mjs sample \
  --journal /path/to/private-uptime-journal --workspace-id company-id \
  --monitor-id web-ingress --owned-origin http://127.0.0.1:3000 --cadence-seconds 60
```

Each sample outputs JSON. Exit code `0` means the recorded check was healthy, `1`
means the recorded check requires attention, and `2` means a runner or configuration
error prevented a reliable sample. Use the scheduler's alert facility to route exit
codes `1` and `2` to the operator. The stored record contains a slot time, observation
time, elapsed time and classified outcome. Each retained observation is exclusive to
its slot.

Generate evidence for a completed reporting period. Give the start and exclusive end
in UTC, aligned to the configured cadence:

```sh
node scripts/einvoice-uptime.mjs report \
  --journal /path/to/private-uptime-journal --workspace-id company-id \
  --monitor-id web-ingress --from 2026-12-06T00:00:00Z --to 2026-12-07T00:00:00Z
```

The report includes expected slots, healthy observations, failures by outcome, and
missed slots. It reports a sampled availability percentage only for a period with
complete coverage. The ingress latency summary shows the sample count, mean, 50th
and 95th percentiles, and maximum across successful checks. An empty set of
successful checks has no latency values. Add `--summary` for a compact export that
omits the individual observations. Retain the full export to match an incident with
an observation reference and timestamp. A workspace label associates the journal
with the operator's chosen workspace. The probe measures API ingress and the
dependency health reported by that endpoint.

### Show independent measurements in the Operations Report

Publish compact summaries from the independent monitor to a read-only reports
directory on the backend. Set `OPERATIONS_UPTIME_REPORTS_DIRECTORY` to that absolute
directory. Name each file `<workspace-id>/<YYYY-MM-DD>_<YYYY-MM-DD>.json`, using
the inclusive Philippine dates selected in the portal. Generate the summary
with exclusive end at the next midnight. For example, November 3 Manila time
uses `--from 2026-11-02T16:00:00Z --to 2026-11-03T16:00:00Z --summary` and the
file `2026-11-03_2026-11-03.json` under the workspace directory. Publish the file
after generation completes. Keep the journal and its detailed report on the
monitor host.

The portal validates the workspace ID, time range, expected check count, and
observed counts before showing coverage, sampled availability, and healthy
ingress latency. Availability stays unavailable for missing summaries, dates
still in progress, or periods with missed checks.

## BIR monitoring workspace

Authorized officers sign in at `/bir-monitoring` with a dedicated account. The
company selector reflects explicit server-side grants. The workspace lists retained
invoice, adjustment, payment, archive, audit, buyer delivery, certification, and
operational records by company and Philippine calendar year. Invoice rows show the
recorded sales and tax amounts. Document archive rows show the related record IDs,
PDF digest, byte count, and readiness time. The audit view lists the actor, action,
scope, and activity for each event. Transmission evidence links retries, received
acknowledgments, and validation results to the retained submission.

From **Invoices**, use the available download links to retrieve the original
issued PDF or sales-data JSON from the saved issuance record. Company exports
include structured records or an archive with verified PDFs where available.
Each report read and download records the officer and access scope in the
company audit log. The monitoring view can retrieve retained certification
records while live BIR transmission remains gated.

Configure `BIR_MONITORING_OFFICER_GRANTS_JSON` on the backend using the approved
account and company IDs. The JSON is an array of grants.

```json
[{ "userId": "officer-account-id", "companyIds": ["authorized-company-id"] }]
```

An officer account must be active, unlocked, current on its password and separate
from taxpayer and platform administration. Use an unassigned `accountant` account
with `isAdmin` false and no company or branch assignment. Removing a company grant
removes the account's access to that company on subsequent requests.

### Provision a dedicated officer

On an authorized database operator host, supply the intended local PostgreSQL
connection as `DATABASE_URL`. Confirm the database name and verify the approved
officer identity before running this command. The command requires a database
role without PostgreSQL superuser, role creation, or database creation privileges.

```bash
read -r -s -p 'Initial officer password: ' officer_password
printf '\n' >&2
printf '%s\n' "$officer_password" | pnpm --silent --dir packages/db provision:bir-officer \
  --expected-database invoicing --email officer@example.org --name 'Authorized Officer'
unset officer_password
```

Use the printed account ID in the approved backend grant configuration and
reload that configuration on every backend instance. The officer signs in at
`/bir-monitoring` and changes the initial password before accessing records.
To revoke access, remove the account or company from the grants and reload all
backend instances. Account suspension or active-session revocation also blocks
subsequent requests.

### Continuity exercise evidence

Record completed exercises in **Operations Report** with the completion date,
test type, result, plan version, and internal evidence reference. In **BIR
monitoring**, select the assigned taxpayer, the year the exercise was completed,
and **Continuity and recovery tests**. Officers can filter for business continuity,
disaster recovery, backup, failover, or incident response. The table shows the
completion and recording dates, the result, the plan version, and the reference to
the supporting report. The portal display uses Philippine time.

Store signed drill reports and reviewed plan revisions under their evidence codes
so they can be produced for review. The portal displays the exercise records that
operators have entered and links them by reference to the supporting evidence.
