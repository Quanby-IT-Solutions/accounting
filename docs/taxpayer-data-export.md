# Taxpayer data export and handoff

Company administrators can open **Setup → Taxpayer Data Export** and choose
**All branches** in the active company workspace. The download contains the
company's invoice data, supporting records, audit events, retained legacy EIS
evidence, and verified archived document bytes. The package includes record
counts and SHA-256 checksums. The app retains the operator, scope, and package
digest in the audit trail.

The browser checks the response digest before saving the JSON file. Record the
displayed digest with the transfer record and give it to the receiving reviewer
through an approved channel. The reviewer can verify the original file locally.

```sh
pnpm --silent taxpayer-export:verify \
  --file /path/to/taxpayer-export.json \
  --sha256 "$EXPECTED_EXPORT_SHA256"
```

The verifier checks the exact package bytes, each section's count and checksum,
and the checksum of each embedded PDF after decoding. Preserve the JSON file
as downloaded, including its whitespace and numeric formatting. Use a
decimal-aware reader for transferred financial data.

A database without a later update has no table for EIS dispatch events, paper
invoice records or offline adjustment notices. Those sections are then empty,
and the manifest's `exclusions` names each one.

Exports stop with a reviewable error when evidence is missing or fails an
integrity check, or when the declared download limits are exceeded. Use an
authorized transfer process for records outside the package scope or size
limits. Confirm the source and receiving inventories, record transfer approval,
and retain the receiving system's import and reconciliation results.

## Encrypted provider handoff

Start from the complete archive downloaded by the authorized company
administrator. The handoff requires the archive export with PDF evidence. The
sender and recipient use the company ID, export digest from the app's audit
record, and the approved transfer reference. Use a reference such as `CASE-123`
that fits in a file name and contains no customer information.

Use the sender's Ed25519 signing key, the recipient's RSA encryption key
(3072–4096 bits), and the recipient's separate Ed25519 signing key. Exchange
only public keys and verify their SHA-256 fingerprints through the approved
contact channel. Print the fingerprint of a PEM public key locally with
`pnpm --silent taxpayer-handoff fingerprint --public-key public-key.pem`.

The commands below share the same independently confirmed values. Set the
variables locally with the approval and key fingerprints already on record.

```sh
handoff_scope=(
  --company-id "$TRANSFER_COMPANY_ID"
  --approval-ref "$TRANSFER_APPROVAL_REF"
  --export-sha256 "$EXPECTED_EXPORT_SHA256"
  --sender-fingerprint "$SENDER_SIGNING_FINGERPRINT"
  --recipient-encryption-fingerprint "$RECIPIENT_ENCRYPTION_FINGERPRINT"
  --recipient-signing-fingerprint "$RECIPIENT_SIGNING_FINGERPRINT"
)

# Company operator creates a signed, encrypted package.
pnpm --silent taxpayer-handoff seal "${handoff_scope[@]}" \
  --export taxpayer-export.json --envelope sealed.qhandoff \
  --sender-key sender-private.pem \
  --recipient-encryption-key recipient-encryption-public.pem \
  --recipient-signing-key recipient-signing-public.pem

# Recipient opens the package and signs a receipt after verification.
pnpm --silent taxpayer-handoff open "${handoff_scope[@]}" \
  --envelope sealed.qhandoff --export received-export.json --receipt signed-receipt.json \
  --sender-key sender-public.pem \
  --recipient-encryption-key recipient-encryption-private.pem \
  --recipient-signing-key recipient-signing-private.pem

# Company operator verifies the returned receipt against the sealed package.
pnpm --silent taxpayer-handoff verify-receipt "${handoff_scope[@]}" \
  --envelope sealed.qhandoff --receipt signed-receipt.json \
  --sender-key sender-public.pem --recipient-signing-key recipient-signing-public.pem
```

Keep the private keys and decrypted export in restricted storage. Use the
approved transfer channel for the encrypted package and signed receipt. Keep
the sealed file, receipt, public key fingerprints, and verification output
with the original company export audit record. The receipt confirms possession
and byte-level verification of that package, including its recorded PDFs.
Record the receiving provider's import, reconciliation, and operational
acceptance separately.

The package includes the company's saved EIS submissions, attempt outcomes,
and dispatch preparation events. Each preparation refers to the corresponding
attempt and records whether it prepared a retransmission. The manifest
checksums cover these sections along with the invoice and audit records.
