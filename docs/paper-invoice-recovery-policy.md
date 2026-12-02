# Paper invoice recovery boundary

The approved workflow retains the paper invoice as the original and links a non-posting electronic source-record copy. Financial replacement of that original and final-number offline issuance remain unavailable. A paper invoice, an offline draft reference and an issued electronic invoice are distinct facts.

The downtime paper register remains report-only. It retains the original printed serial/date, buyer and recorded tax amounts without creating an electronic number, journal, payment or inventory movement. Date-only sources remain date-only in the report; their existing timestamp storage uses Philippine midnight plus explicit source-precision metadata, not a claim that the paper was issued at midnight. New inputs do not default to today's date or an invented time.

The existing company/serial uniqueness rule and canonical saved source facts govern retries. An identical retry returns the retained record; changed facts conflict rather than overwrite it. Registering an already-recorded legacy manual invoice requires review. Existing cross-store duplicates are not silently merged or deleted; report evidence counts must not be treated as a new accounting posting.

A saved paper-register record has a stable, staff-authenticated PDF link. The copy uses only its retained source facts and identifies the paper original as authoritative. It is a generated source-record copy, not an uploaded scan or a newly issued invoice. Seller facts missing from the registration are not filled from today's directory; legacy date precision remains unknown where it was never captured. Regenerated PDF bytes are not claimed to be identical to an original scan. No invoice row, number, journal, payment, stock movement, buyer token or stored source fact is created or changed when the link is opened.

The separate legacy manual invoice entry can no longer create a cash sale, post an unposted paper draft, remove paper metadata, or mint a new electronic buyer link/email. Existing numbers, original dates, staff history, archived copies, already-posted retry behavior and existing public copies remain intact. Historical imports and ordinary free-text invoice lines are separate workflows. Ordinary offline drafts keep their OFF reference and receive electronic issuance online under the server's controls.

New official-number reservations and finalization of legacy unposted reserved-block drafts remain gated. Existing blocks and issued number facts remain visible. Previously queued paper/recovery requests remain retained for review and cannot replay automatically, including Retry failed.

Before enabling a replacement workflow, record the approved policy and its owner, including:

1. Whether the paper document remains the legal original or is replaced by a separately numbered electronic document.
2. The permanent original/replacement relationship, original date/serial evidence and duplicate/retry rules across both stores.
3. How already-recorded revenue, VAT, payments, withholding and stock are handled without recording the sale twice. A paper record does not imply a cash payment.
4. Approved numbering, issue-date and correction/cancellation treatment, including unresolved offline final-number claims.
5. Which taxpayer/buyer copies may be distributed and how the source/replacement status is shown.
6. A reviewed implementation with fixture tests before opening either gate. No environment setting grants this approval.

The link references the actual paper-register key. Legacy manual-invoice rows have distinct display keys and cannot be mistaken for paper-register copy IDs. The link requires sign-in and access to the original workspace; it is independent of public electronic-invoice buyer links and cannot use offline cached data.

No replacement invoice relationship was invented, existing source records rewritten, schema changes made, or database commands executed by QEI-012. The approved non-posting copy workflow is implemented; a different financial replacement workflow would require separate authorization.
