QAccounting demo evidence prepared 29 November 2026

HISTORICAL EVIDENCE — superseded for the electronic-invoicing branch.
Use ../e-invoicing-demo-evidence.md and ../e-invoicing-demo-checklist.md for
Quanby E-Invoicing — Version 1. This pack describes the earlier CAS scope and
commit 8a1fead2. Removed routes, old delivery/EIS claims and historical rollout
or migration instructions do not apply to the current invoice-only branch.
Do not execute the historical migration or setup guidance. Original screenshots,
PDFs, Word documents and validation observations are retained as captured facts.

Open QAccounting Demo Guide.docx for the editable screenshot guide.
The guide covers invoice checklist items n through 14c and the EIS certification request.
It also includes the automatic posting explanation and an example three dot action menu.

Evidence sources
staging-*.jpg are actual read-only captures from https://qcas.quanbyit.com/.
renderer-*.png and matching PDFs are actual invoice-renderer outputs using synthetic fixtures.
local-adjustment-document.jpg and local-x-reading.jpg capture unchanged source print renderers with synthetic inputs.
local-eis-status-panel.jpg captures the real EIS component with a fixed configuration-required fixture.

Local examples do not prove live posting, offline sync, buyer delivery, BIR acceptance or certification.
The guide states current limitations for each incomplete checklist item.

Staging observations
Sign in, dashboard, beneficiary controls, saved workspace and an existing 2550Q review were accessible.
Invoice records and invoice tax settings did not load.
Sales Return reported missing database application setup.
No live financial records were created, approved, posted, voided, refunded or transmitted for this guide.

Manifests
screenshots/renderer-manifest.json identifies invoice renderers, fixtures and PDF hashes.
rendered/manifest.json identifies the actual adjustment and X Reading renderer sources.
checklist.json records source-based capability scope and caveats.

Report interpretation
X and Z Reading Net Sales is summed from nonvoided invoice headers.
Voids, Refunds and Returns are separate activity totals; they are not all subtracted again from Net Sales.

Do not include passwords, keys, .env files or authentication screenshots in the demo.
