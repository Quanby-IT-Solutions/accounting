# Gated features

These features must stay **unavailable** in the app (guide §8). A contract, an old method name, a database table or a passing legacy fixture does not open a gate. Each one stays in the backlog until it has its own approved decision and acceptance criteria. REL-1 proves none of them can be reached.

| #   | Feature                                                       | State today                                                                                                                                                               | What the app does                                                                                                   |
| --- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| 1   | Direct BIR submission and the approved standalone JSON export | Gated until an approved versioned standalone schema, an authorized sandbox, measured acceptance and reviewed code activation exist. Legacy CAS v2.1 code doesn't open it. | No submit or export action anywhere.                                                                                |
| 2   | CWT-only correction credit memos                              | No workflow changes CWT or net due while keeping sales and output VAT.                                                                                                    | Credit memos offer only quantity returns and price reductions; never relabel a price reduction as a CWT correction. |
| 3   | New final official offline number reservations or issuance    | OFF references are draft references. Historical block records aren't a reservation feature.                                                                               | Offline drafts never get an official number on the device (P07). History is read-only.                              |
| 4   | Financial electronic replacement of paper downtime originals  | The paper register and source copies don't post.                                                                                                                          | Paper records are evidence only; no action posts revenue, tax or payments from them.                                |
| 5   | Unapproved commercial automation                              | No mobile subscription prices, cancellation timetable, archive retrieval entitlement or automatic termination or purge.                                                   | No billing or subscription screens; nothing is purged automatically.                                                |
| 6   | An assumed independent approver or warehouse automation       | Credit approval doesn't force a second person; restock evidence isn't a stock movement module.                                                                            | Show approval as the server reports it; never claim two-person approval or a stock movement.                        |

Also out of scope (guide §1): retired procurement, purchasing, payroll, general-ledger workspaces, tax-return filing, subscription billing and platform operations. Platform and client lifecycle controls need a separately approved administrator scope.

## Gated backlog

**Collections (M12, F4, G03, PRD D1).** The `payments` contract exists, but no controller is mounted. The FND-1 artifact marks `payments.*` as not mounted. COL-1 and COL-2 start only after product approves the scope and the backend exposes the API.

## Respect server-side switches too

P15: if a server feature flag or setting disables something (BIR integration, official offline numbers), the app hides it even when a contract or button exists.
