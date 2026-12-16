# Support and service notices (SUP-1, SUP-2)

The web's Support page (`apps/web/features/support/components/support-tickets.tsx`)
and Service Notices page (`service-notices.tsx`), over the same server routes
(`apps/backend/src/modules/v1/support/`). Support is in the Setup tab, below the
setup items, and opens Service Notices (RON-416), in any company workspace: the web opens them to every company user
(`isRouteAllowedByUser`), so there is no capability key. What an account may do
comes from the server's answer.

## Support (`/more/support`, SUP-1)

- `GET /support-tickets` (and `?beforeId=` for older pages), fresh, never
  cached. A company administrator sees the company's tickets ("Company
  tickets"); others see their own ("Your tickets").
- The form ("Open a ticket": subject at most 160, description at most 4000)
  is shown only when the server says `canSubmit` (not a viewer, company write
  authority).
- With `canResolve` (a company administrator, not a viewer): **Acknowledge
  ticket** on another user's open ticket nobody acknowledged yet, and
  **Resolve ticket** on every open ticket. The web's rules, unchanged.
- The support contacts are shown read-only. Editing them is platform
  administration and stays on the web.

## Service notices (`/more/service-notices`, SUP-2)

- `GET /service-notices` (and `?beforeId=`), fresh. Each notice shows its kind
  (Service disruption, suspension or transition), "Withdrawn" when inactive,
  when it was acknowledged, and the acknowledgment count when the server sends
  one.
- **Acknowledge** on an active notice not yet acknowledged:
  `POST /service-notices/{id}/acknowledge`. "Acknowledgment recorded."
- Publishing and withdrawing are platform administration and stay on the web.
- "Contact support" opens the Support screen.

## Writes

Every write is registered (`docs/write-operations.md`): `support.open`,
`support.acknowledge`, `support.resolve`, `notice.acknowledge`. The
`operation_record` (UUID and payload) is saved first and the UUID is the
`Idempotency-Key`. None is replay-safe (no harness spec), so a lost answer is
**unknown**: writes stay locked, the list is read again, a list that shows the
change settles it, and only **Try again** resends the same UUID and payload. An
unknown write from an earlier visit is shown again on opening. While access is
being checked after a resume (WSP-4) the actions wait.

Refusals show fixed words (400, 403, 404), never server text (P14).

## Server

No change. The support and notice routes declare no page requirement, so the
guard has no page refusal to audit and no `@AuditPageDenial` marker is added;
the service's own 403s are unchanged.

## Tests

`test/support_test.dart`.
