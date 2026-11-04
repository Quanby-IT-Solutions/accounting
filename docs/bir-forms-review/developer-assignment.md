# Two developer assignment plan

Prepared 3 November 2026 · Proposed allocation for team lead review · Documentation only

[Form inventory](README.md) · [Shared design](shared-design.md)

## Readiness assessment

All 21 forms have individual assessment notes. This means coverage is complete for the reviewed folders, not that every statutory requirement, calculation, source integration or PDF output has been fully validated.

The notes now include a concrete engineering specification for **saved drafts and downloadable PDFs for human review**, the scope confirmed by the user. Read [implementation-spec.md](implementation-spec.md), [data-contracts.md](data-contracts.md), each form's Implementation contract v1, and [acceptance-tests.md](acceptance-tests.md) before coding. Engineering can start against these contracts; live activation requires the documented [release gates](release-gates.md). Numerical fixtures are specification examples, not application tests or tax compliance certification.

2550Q, conditional PT010 2551Q and report-linked 0605 have existing source-based paths to extend. The other 18 require new source adapters and, in many cases, additional data capture or integrations. No form is declared ready for unattended generation and filing.

## Allocation

Split by shared data dependencies, not simply by form count. Developer A owns 11 forms centered on withholding, payroll and existing transaction-tax paths. Developer B owns 10 forms centered on individual/corporate income tax and DST. Corporate returns make Developer B's smaller count substantial work; this is not an equal-duration estimate. Estimate after prerequisite discovery and rebalance if necessary.

| Owner | Family | Forms and individual notes | Main prerequisite |
|---|---|---|---|
| Developer A | VAT, percentage tax and payment | [2550Q](2550q.md), [2551Q](2551q.md), [0605](0605.md) | Resolve advanced VAT inputs, PT010 eligibility and final payable versus basic report liability |
| Developer A | Expanded withholding | [0619-E](0619-e.md), [1601-EQ](1601-eq.md), [1604-E](1604-e.md) | EWT event register, remittance allocations, payee support and applicable 1606 evidence |
| Developer A | Final withholding | [0619-F](0619-f.md), [1601-FQ](1601-fq.md), [1604-F](1604-f.md) | Category-aware FWT/treaty source, split monthly obligations and applicable 1602Q/1603Q evidence |
| Developer A | Compensation withholding | [1601-C](1601-c.md), [1604-C](1604-c.md) | Approved payroll results, annualization and employee support |
| Developer B | Individual compensation income | [1700](1700.md) | Personal taxpayer profile and complete employer/certificate evidence; consumes payroll support from A where applicable |
| Developer B | Individual business income | [1701Q](1701q.md), [1701](1701.md), [1701A](1701a.md), [1701-MS](1701-ms.md) | Tax elections, form selection, book-to-tax mapping and verified credits |
| Developer B | Corporate income | [1702Q](1702q.md), [1702-RT](1702-rt.md), [1702-EX](1702-ex.md), [1702-MX](1702-mx.md) | Corporate rates/eligibility, adjustments, loss/credit carryforwards and activity allocation |
| Developer B | Documentary stamp tax | [2000-DST](2000-dst.md) | Taxable instrument register and approved instrument-specific rules |

## Shared component ownership

One primary owner implements each shared component. The other reviews its interface and provides form-specific requirements. These are proposed responsibilities, not claims that the components already exist.

| Component | Primary owner | Required collaboration |
|---|---|---|
| Withholding events and payroll integration | A | B specifies required personal/employer income and credit evidence; employer coverage outside this company remains explicit |
| Government remittance records and allocations | A | B specifies income-tax installment, quarter-payment and amendment requirements |
| Tax certificates and credit/carryforward records | B | A supplies issued-certificate/withholding and VAT credit requirements; received credits must remain distinct from issued certificates |
| Taxpayer eligibility, elections, book-to-tax mapping and activity allocation | B | A supplies VAT/non-VAT and withholding-agent eligibility requirements |
| Recurring draft worker, idempotency, retry and snapshot orchestration | A | B specifies fiscal periods, cumulative quarters and annual amendment dependencies |
| Common PDF artifact/storage and overflow approach | B | A supplies realistic payee volumes and VAT supporting-page requirements; preserve existing form-specific renderers |
| Individual form adapter, modal, calculation mapping and PDF tests | Assigned form owner | Peer review by the other developer; tax reviewer approves expected calculations |

## Coordination before implementation

Use the shared contracts already specified for tenant/filing identity, recognition dates, source IDs, rate units, rounding, evidence, credit allocation, revisions and snapshots. Both saved drafts and server-generated review PDFs are required for this first implementation. A form task is incomplete if it only adds browser printing or a scheduler without the source adapter.

Treat shared files such as `bir-compliance.service.ts`, `bir-compliance.form-validation.ts`, the contracts, `schema.ts`, `tax-arithmetic.ts` and `bir-forms-workspace.tsx` as integration points. Use small coordinated changes with one active owner per shared edit; avoid simultaneous broad rewrites. Prefer form-specific adapters with explicit interfaces where appropriate. Reserve migration identifiers before creating migrations.

## Suggested work sequence

1. **Contract implementation:** Implement A-01 and B-01/B-03 interfaces from the specifications. In parallel with engineering, the team lead gathers actual company source samples and tax-review decisions for production activation. Use the synthetic fixtures while those external approvals are pending.
2. **Independent foundation work:** A addresses existing transaction-tax gaps and remittance/withholding sources. B builds personal/corporate tax profiles, mapping and credit/carryforward contracts. B can implement against agreed fixtures while A's integrations are pending, but must not mark live integration complete.
3. **A's form streams:** Extend 2550Q/2551Q and reconcile 0605; develop 0619-E → 1601-EQ → 1604-E, 0619-F → 1601-FQ → 1604-F, and 1601-C → 1604-C. Select the first stream by business urgency rather than attempting all simultaneously.
4. **B's form streams:** Develop 1701Q → the applicable annual individual form; 1702Q → the applicable annual corporate form. Implement 1700 once personal/employer evidence is available. DST can proceed independently after its instrument source is agreed.
5. **Integration and release review:** Connect real adapters, reconcile cross-form dependencies, execute calculation and PDF checks, then enable recurring draft generation for approved scenarios. Unsupported cases remain explicit manual workflows.

## Required handoffs

- A → B: payroll annual results and issued withholding evidence with period, identity, revisions and source links. These do not replace certificates received from other employers or customers.
- B → A: verified credit availability and claim allocations; shared artifact interfaces and taxpayer eligibility results.
- A ↔ B: remittance allocations and amendment events. Changing an earlier period must flag dependent quarterly/annual forms for review, not silently rewrite approved returns.
- Both → team lead/tax reviewer: unresolved applicability, rate, treaty, exemption and template issues. A developer should not invent a legal rule to unblock a ticket.

Forms 1606, 1602Q, 1603Q and certificates such as 2307/2316 are dependencies identified in the notes, not extra form implementations automatically added to this assignment. Agree whether they will be imported, captured manually with evidence, or separately scoped.

## Completion criteria per form

1. Applicable scenarios, supported periods, template revision and exclusions are approved.
2. Source contracts and representative data are verified; missing data blocks readiness rather than becoming zero.
3. Approved calculation examples and the note's acceptance checks pass, including credits, reversals and amendments where applicable.
4. Source-to-form reconciliation, tenant access, repeat generation and status locks pass.
5. The complete PDF and required supporting outputs are reviewed, including row overflow and long fields. Electronic submission formats are separately scoped and validated where required.
6. The note is updated with actual implemented behavior, test evidence and remaining manual steps.
7. The team lead approves the rollout. Generated, reviewed, finalized, filed and paid remain distinct states; this plan does not authorize automated filing or payment.

Each form's Implementation contract v1 now names its owner, FORM ticket, source mode, prerequisites, mappings, required changes, blockers and acceptance examples. Implement the stated scenario plus explicit failure behavior. Broader tax coverage requires a separately approved rule/source scenario; a developer must not infer it from a UI field or fixture rate.

## Foundation tickets and handoff contracts

| Ticket | Owner | Deliverable and completion evidence | Dependency |
|---|---|---|---|
| A-01 | A, reviewed by B | Obligation/revision/snapshot/attempt schemas, additive ORPC interfaces, field provenance, optimistic locking, scoped service actor; C03–C06/C09/C15 | Shared specifications; B agrees interface before either edits shared contracts |
| A-02 | A | Government remittance register, evidence verification, principal/penalty split and transactional allocations; C08/C16 | A-01; consume B-02 credit contract, without duplicating credit storage |
| A-03 | A | Period resolver, source closes, candidate scanner/backfill, durable leases/retries, readiness UI; C01/C02/C04/C10/C13 | A-01; B-03 renderer interface; enable only after actual form adapter tests |
| A-04 | A | Withholding packet capture/import, classification/routing, event reversals and annual support; event-to-AP/GL reconciliation | A-01/A-02, approved packet contract |
| A-05 | A | Payroll result capture/import and annual employee support, completeness/refunds; no implicit payroll-engine build | A-01/A-02; B supplies personal/employer evidence requirements |
| B-01 | B, reviewed by A | Entity authorization/profile, yearly elections, activity/rule/template release registry and strict field policies; fail-closed eligibility | A-01 interface; can implement concurrently once types agreed |
| B-02 | B | Certificate/credit/carryforward lots, cumulative claim lineage and amendment-safe reservations; C08/C16 | A-01; share allocation transaction contract with A-02 |
| B-03 | B | Portable shared calculation/render package, private BIR artifact jobs/download, exhaustive field manifest and overflow preflight; C11–C14 | A-01 interface; reuse existing archive pattern with separate BIR records |
| B-04 | B | Approved income workpaper capture/import, GL account-to-tax-line mapping, party/activity allocation, current/YTD chain and reconciliation | B-01/B-02; A-02 remittance interface |
| B-05 | B | DST instrument/stamp workpaper capture, approved instrument tax evidence and receipt uniqueness | B-01/B-02; A-02 remittance interface |

No ticket above silently grants a company tax election or marks a legal rule approved. Profile/rule approvals and live source-close records are input data with named external owners in release-gates.md. Developers may use explicit synthetic approvals in isolated tests only.

## Form ticket checklist

| Ticket | Developer | Primary delivery sequence |
|---|---|---|
| FORM-2550Q | A | Native base + reviewed VAT supplements → final payable reconciliation → PDF |
| FORM-2551Q | A | PT010 source/eligibility → configured-rate conversion → credit/PDF checks |
| FORM-0605 | A | Approved parent obligation → outstanding amount allocation → payment proposal |
| FORM-0619-E | A | Monthly EWT events → monthly remittances → PDF |
| FORM-1601-EQ | A | All three months → verified monthly payments → quarterly/payee support |
| FORM-1604-E | A | All quarters + 1606 evidence → annual payees/exemptions → complete support |
| FORM-0619-F | A | Category routing → separate WB/WF obligations → separate PDFs |
| FORM-1601-FQ | A | Disjoint regular/treaty events → routed monthly credits → support |
| FORM-1604-F | A | FQ + 1602Q/1603Q evidence → final/fringe/exempt support |
| FORM-1601-C | A | Approved monthly payroll → documented corrections → remittance PDF |
| FORM-1604-C | A | Twelve monthly closes → annual employee/refund support → cover PDF |
| FORM-1700 | B | Authorized personal profile → all employer evidence → annual calculation/PDF |
| FORM-1701Q | B | Annual election → quarter-only source + cumulative predecessor → PDF |
| FORM-1701 | B | Annual party/activity workpapers → book-to-tax reconciliation → credits/PDF |
| FORM-1701A | B | Business-only eligibility → elected OSD/8% branch → annual PDF |
| FORM-1701-MS | B | Correct title/eligibility → typed workpaper → multi-choice overpayment/PDF |
| FORM-1702Q | B | Corporate fiscal/election profile → cumulative schedules → normal/MCIT checks |
| FORM-1702-RT | B | Annual reconciliation → regular/MCIT and restricted carryforwards → PDF |
| FORM-1702-EX | B | Complete exemption proof → financial/relief support → PDF |
| FORM-1702-MX | B | Activity allocations and independent calculations → compatible matrix + support |
| FORM-2000-DST | B | Approved instrument taxes → receipt/carryforward validation → monthly PDF |

The corresponding form note is the ticket body, not just this summary row. Both developers review the other's shared interfaces and completed form output. Prioritize the company's registered forms; these are dependency sequences, not calendar estimates. The smaller count assigned to B includes substantial corporate complexity, so rebalance using measured estimates without splitting ownership of shared records.

## Integration order

1. A owns the first additive contract/schema migration; B adds profile/credit/artifact fields in a coordinated follow-up migration with reserved IDs. No concurrent broad edits to schema.ts or shared contract indexes.
2. B publishes shared schema/calculation/render interfaces; A implements a stub renderer only in tests while the real artifact adapter is pending.
3. Complete one native vertical path (2551Q or 2550Q) and one approved-packet path (0619-E or 1701Q) through source → snapshot → calculation → server PDF → review/download.
4. Complete remaining FORM tickets by dependency family. A delivers external annual withholding evidence; B delivers activity, credit and carryforward interfaces. Every form passes its own checks before enabling its setting.
5. Record application test/visual evidence, close applicable release gates, then enable the first approved company/period. Keep unsupported scenarios visible and blocked.
