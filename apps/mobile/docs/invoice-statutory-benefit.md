# Invoice statutory benefit (INV-10)

The editor's benefit section (`InvoiceBenefitSection`,
`lib/features/invoices/presentation/widgets/invoice_benefit_section.dart`)
records a verified statutory benefit for eligible items (M09, guide §6). It is
not a discount picker and there is no universal 20%: the server decides each
line's eligibility from the item's reviewed classification and the
verification, and prices the benefit. The phone works out no rate or amount
(P05).

## What the user enters (AC1)

1. **Beneficiary type:** senior citizen, PWD, national athlete or coach, solo
   parent, Medal of Valor awardee or dependent (`BENEFICIARY_ID_TYPES`), or
   "No statutory benefit".
2. **ID, name and address:** the ID label follows the type (for example
   "OSCA or SC ID No.").
3. **Verification:** always identity, personal use and an evidence
   reference; then only what the programme and the lines' reviewed codes
   need, as on the web (`StatutoryBenefitVerificationFields`):

| Beneficiary | Item codes | Extra fields |
| --- | --- | --- |
| Senior citizen or PWD | `sc_pwd_20` | SC/PWD documents verified |
| Senior citizen or PWD | `bnpc_*` | booklet, merchant conditions, remaining weekly purchases; LPG: no previous purchase or last purchase date; kerosene: remaining litres |
| Solo parent | `solo_parent_child_goods_10` | annual income, child's birth date, booklet |
| National athlete or coach | `naac_20`, `naac_sports_equipment_20` | booklet; equipment endorsement for equipment |
| Medal of Valor awardee or dependent | `mov_20` | entitlement; dependent eligibility for a dependent |

The codes come from each item's `statutoryDiscountClassification`, which is
reviewed on the web and read-only here. Each line shows its classification.

## Request body

`benefitPayload` (`lib/features/invoices/data/invoice_benefit.dart`) builds
the same shape as the web's `statutoryBenefitVerificationPayload`, and it
goes with both the preview and Create & Post:

- `beneficiaryIdType` and `beneficiaryIdNo` only as a pair;
- `discountBeneficiaryName` and `discountBeneficiaryAddress` when entered;
- `statutoryBenefitVerification` once an evidence reference is entered.
  Until then no benefit is asked for, and the section says what is missing.

## When the benefit is not applied (AC2)

The server refuses the preview with its reason, and the phone shows it:

- beneficiary or verification reasons (for example "Record the verified
  beneficiary category, ID, name and address...") in the benefit section;
- line reasons (for example "Verify beneficiary identity, personal use and
  the evidence reference.") under the line.

A refused preview shows no totals, and Create & Post stays off.

## Reverification (AC3)

A tick records the beneficiary (type, ID, name, address) and every line
(item, quantity, price, discount, tax treatment, price basis) it was given
for, and the server's business date of the next preview. When any of them
changes, every tick is cleared, "Verify again to apply the benefit." is
shown, and a new preview is asked without the ticks. What was typed (the
evidence, amounts and dates) stays.

## Tests

- `test/invoice_benefit_test.dart` (new): programme fields, the body against
  the FND-5 `statutory-benefits.json` cases (AC4, unit tests only), AC2
  refusals and AC3 reverification.
- `apps/backend/test/invoice-statutory-benefit.e2e-spec.ts` (new, not run
  here): AC2 refusal and AC5, a caller without invoice write access gets 403
  and an audit row without the body.

## Not here

- Excluding a companion portion on a separate line
  (`excludeFromStatutoryBenefit`) is not offered yet.
- Programme rules are the server's (`packages/contracts/src/statutory-benefits.ts`);
  guide §6 asks for the legally sensitive mappings to be reverified before
  release (REL-5).

## Write register

No new write. See [`write-operations.md`](write-operations.md).
