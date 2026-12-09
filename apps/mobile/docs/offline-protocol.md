# Offline operation protocol

The only work allowed offline is **prepared sales drafts** (P12, PRD). Collections, credits, refunds, master-data changes, buyer delivery and archive reads never go into an automatic offline queue. Two backend operations make up the protocol. Both need a live session and the workspace headers.

Source: `apps/backend/src/modules/v1/workspace-data/offline.controller.ts`, `offline.ts`, `offline.model.ts`, `offline-receipts.ts`; reference format in `packages/contracts/src/offline-invoice.ts`. Exact request, response and error examples are in the FND-1 artifact (`mobile-families.json`, family "Offline/downtime").

## 1. Prepare: `GET /api/v1/offline/context`

Call this online, after sign-in and workspace selection, before allowing offline capture.

| Field                 | Type            | Meaning                                                                                                                             |
| --------------------- | --------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `userId`, `companyId` | string          | Who and which seller the drafts are bound to.                                                                                       |
| `branchId`            | integer or null | The issuing branch. Null means company-wide; capture needs a concrete branch (P04).                                                 |
| `name`                | string          | Display name for the prepared device.                                                                                               |
| `allowedRoutes`       | string[]        | Page grants at preparation time. Capture is offered only if the invoice page is granted.                                            |
| `expiresAt`           | ISO date-time   | **Lease end**: the earlier of the session expiry and now + 24 h. After it, capture is disabled until the app prepares again online. |
| `lastInvoiceNumber`   | integer         | Informational only. Never increment it on the device (P07).                                                                         |

Errors: 401 means sign in again; 403 means the account can't use this workspace; 409 "Set up your company before enabling offline work."

Store the result encrypted and bound to environment + user + company + branch (PRD D3; WSP-2 and OFF-1).

## 2. Capture on the device (no network)

Each draft gets:

- `mutationId`: a new UUID v4, fixed for the life of this operation.
- `createdAt`: the device's canonical UTC instant, `YYYY-MM-DDTHH:mm:ss.sssZ` (provenance only; the server decides the business date, P06).
- `offlineReference`: `formatOfflineInvoiceReference(createdAt, mutationId)`, which is `OFF-YYYYMMDD-HHmmssSSS-<mutationId hex, upper case>` in Philippine time (UTC+08). It's a **draft reference, never an official number**.
- `payload`: the same body as `salesInvoices.create` (`CreateSalesInvoiceSchema`, strict), with money as decimal strings (P05).

## 3. Sync: `POST /api/v1/offline/sync` (HTTP 200)

```json
{
	"companyId": "<the workspace company>",
	"mutationId": "<uuid>",
	"kind": "sales-draft",
	"createdAt": "2026-12-09T01:30:00.000Z",
	"offlineReference": "OFF-20261209-093000000-…",
	"payload": { "…": "CreateSalesInvoiceSchema" }
}
```

Rules the server enforces:

- The body is strict. `createdAt` and `offlineReference` are sent together or both left out, and the reference must equal the formatter's output.
- `companyId` (and `payload.companyId`) must be the session's workspace company; otherwise 403.
- The payload's canonical JSON must be ≤ 128 KiB; otherwise 400.
- The invoice page grant is rechecked at sync time; if it was removed, 403.

Success: `{ mutationId, kind: "sales-draft", recordId, referenceNo, syncedAt, offlineReference?, offlineCreatedAt? }`. `recordId` is the server's **draft** invoice id (an integer sent as a string). The draft is then reviewed and posted **online** (F3); syncing never issues an invoice.

## 4. Retries (P08, P09)

- **Lost response**: mark the draft `unconfirmed` and replay the **same** `mutationId` and the **same** payload. The server keeps a receipt and returns the original result; it doesn't create a second draft.
- **Changed payload under the same `mutationId`**: 409, because the request hash no longer matches. A user edit is a new operation with a new `mutationId`.
- 409 "could not be confirmed": treat it as unconfirmed and reconcile before trying again.
- 400 or 403: the draft goes to `failed` for review; don't retry automatically.

## 5. Who can sync what

Only the user who captured the draft, in the same company and branch, syncs it, after a fresh online session and workspace check (RF-5). Drafts captured by another user or context are never sent (PRD D3, OFF-4). Sign-out with unsynced drafts follows PRD D3: show the count and ask; never discard automatically.

## Not part of this protocol

`POST /api/v1/einvoice/offline-serial-sync` is a separate compatibility path, and official offline number reservations are gated (`gated-features.md` #3).
