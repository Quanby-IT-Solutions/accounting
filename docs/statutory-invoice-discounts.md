# Automatic statutory invoice discounts

Automatic benefits require two independently reviewed inputs: a catalogue item's
statutory classification and the customer's verified beneficiary details. An ID
number alone does not make every item eligible. Existing catalogue items remain
unclassified after migration; their names and the commercial **Discountable** flag
are not used to guess statutory eligibility.

## Set up and use

1. In Products and Services, review the item's statutory programmes and record the
   supporting reference. Select **Not eligible** when review finds no applicable
   programme. LPG and kerosene also require the unit's weight or volume. The server
   records the reviewer and review time; invoice requests cannot provide their own
   catalogue classifications or calculated discount proofs.
2. In Sales Invoice, choose the beneficiary category and enter its ID. Enable
   **Apply verified statutory benefits to eligible items**, verify identity and
   personal use, and enter the document reference and programme-specific facts.
   Select the original tax treatment explicitly; a missing tax selection cannot
   establish a VAT exemption.
3. Review each line's decision and calculated amounts. Unclassified, uncovered and
   excluded lines retain ordinary pricing and tax. Exclude companion purchases;
   split personal and companion portions into separate lines when necessary.
4. Save the invoice. The backend independently loads the company-scoped catalogue,
   verifies the context, resolves eligibility and calculates the monetary proof.
   The printed document includes the recorded rate, base, discount and applicable
   VAT exemption separately.

The commercial discount and the statutory benefit are alternatives. The greater
monetary saving wins for a line; they are not stacked. An ordinary promotion that
wins does not consume the statutory allowance. Invoice-wide approved discount
adjustments cannot be stacked onto a new invoice with statutory policy evidence.

For a verified covered SC/PWD or Solo Parent VAT-exempt purchase, a higher regular
promotion replaces the statutory percentage while the independent VAT exemption
is retained. An inclusive-price promotion is converted to its net-of-VAT amount
before comparison, and the two discounts are not added together. The proof records
`discountSource: regular_promotion`, its actual amount and a separate statutory
minimum. Its actual percentage remains unknown when only an amount was entered;
the invoice does not label that promotion as an applied 20% or 10% discount.
Previously recorded statutory choices remain unchanged until explicit review.

Regular discounts are entered on invoice lines in the selected inclusive or
exclusive price basis. The invoice distinguishes the actual line discount from
its net-of-VAT summary amount. NAAC and Solo Parent rows identify their recorded
programme, base, rate and amount; applicable VAT and VAT exemption are distinct.
Regular and statutory summary components are split only when saved line facts and
policy proofs reconcile. Historical records with insufficient evidence retain
their neutral recorded labels.

The older invoice-wide statutory Discount module does not contain the item
eligibility, programme tax or weekly-allowance facts. New create, edit and approval
requests there are rejected with guidance to the verified Sales Invoice flow.
Its history, pending rejection and reversal of applied records remain available.
This change does not introduce a new invoice-wide regular discount calculation.

## Implemented programmes

| Beneficiary and reviewed item class                                      | Discount and VAT treatment                                   | Additional verification                                                                    |
| ------------------------------------------------------------------------ | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| SC/PWD: covered personal goods or services                               | 20% of the amount net of VAT; applicable VAT exemption       | Required purchase documents                                                                |
| SC/PWD: listed basic necessities and prime commodities (BNPC)            | 5% of the eligible retail amount; no statutory VAT exemption | Booklet, purchase conditions and remaining weekly allowance                                |
| National athlete or coach: covered goods or services                     | 20% of the amount net of VAT; original VAT retained          | PNSTM booklet; endorsement for qualifying sports equipment                                 |
| Solo parent: covered child goods                                         | 10% of the amount net of VAT; applicable VAT exemption       | Marked SPIC/booklet, annual income below PHP250,000 and qualifying child aged six or below |
| Medal of Valor awardee or qualified dependent: covered goods or services | 20% of the eligible retail amount; ordinary discounted VAT   | Entitlement and, where applicable, dependent eligibility                                   |

These are category-specific rules, not a choice of any rate for any beneficiary.
SC/PWD receive the covered 5% or 20% programme; the solo-parent programme is 10%
and the athlete/coach programme is 20%.

For an original VAT-inclusive PHP1,120 item at 12%, the representative totals are
SC/PWD20 **800**, BNPC5 **1,064**, NAAC20 **920**, Solo Parent10 **900**, and MOV20
**896**. NAAC retains the original PHP120 VAT after the PHP200 discount. NON-VAT
sellers are never assigned a fabricated VAT exemption amount, and a percentage-tax
line is not reclassified as exempt from both taxes just because a benefit applies.

The MOV treatment is an explicit implementation inference from the ordinary
invoice-discount VAT rules: RA9049 grants the discount but does not itself grant a
general purchase VAT exemption or provide a programme-specific VAT formula. The
BNPC calculation likewise uses ordinary discounted VAT. Do not describe either as
the SC/PWD VAT exemption or the NAAC worked example.

## Purchase allowances

BNPC purchases are limited to PHP2,500 of eligible purchases per Sunday-to-Saturday
calendar week (maximum PHP125 discount). Household LPG is limited to 11kg within
five calendar months; kerosene is limited to two litres per calendar month.
Programme conditions, eligible product lists, merchant exclusions, household use,
required prescriptions and external booklet entries still require review. The
classification reference and verification controls record that review; the
software does not authenticate government IDs or consult an external registry.

The PHP2,500 purchase allowance and PHP125 actual discount maximum are tracked
separately. This prevents individually rounded line discounts from exceeding
PHP125 when a basket contains many small items. Once either allowance is used,
the remaining portion receives ordinary pricing; unused allowance does not carry
over to the next calendar week. When the full PHP2,500 allowance is used, the
required four kinds of covered goods must be verified from the week's purchases
and booklet, rather than assumed from the number of invoice lines.

For a verified BNPC invoice, the printed breakdown identifies **BNPC 5% SPECIAL
DISCOUNT**, the actual eligible retail base and discount. The weekly PHP2,500 and
PHP125 limits are printed as programme references, not as a claim about the
customer's remaining allowance. For VATable goods, any discount displayed in the
net-of-VAT summary can differ from the actual retail-price discount; both bases
remain explicitly labeled. There is no BNPC VAT exemption.

The remaining allowance is the smaller of the verified booklet remainder and the
statutory limit less locally recorded usage. Local usage is scoped to company,
beneficiary type and trimmed ID. Active drafts reserve capacity along with posted,
partially paid and paid invoices; cancelled invoices release their reservation.
Updates exclude the current invoice before reserving its replacement. PostgreSQL
transaction advisory locks serialize concurrent reservations. LPG checks also
consider future local reservations to prevent bypass by backdating a purchase.

Other merchants' purchases and a person's different beneficiary IDs cannot be
deduplicated automatically. Operators must verify those through the booklet and
supporting documents. Only invoices with recorded policy usage contribute to the
local counter; legacy discounts without that evidence also require booklet
review. The local counter is not a nationwide allowance register.

## Identify items on mixed VAT invoices

Mixed VAT invoices show a tax label under each item description: **VATable**,
**VAT Exempt**, or **Zero-Rated**, as applicable. The normal four-row sales/VAT
breakdown remains visible. The draft uses the selected item's effective invoice
tax treatment after any verified benefit; an unconfirmed selection is flagged
for review. Saved previews and newly generated PDFs use the saved line treatment,
including for zero-valued lines. A zero VAT amount does not establish exemption.

Older mixed records without a saved line classification show **Tax treatment not
recorded** for that item; a current product tag, tax configuration or template is
not substituted for historical evidence. These display labels do not change any
amounts. Existing immutable archived PDFs remain as issued; the labels appear in
newly generated documents from source facts that carry the classifications.

## Saved invoices and rollout

Saved financial amounts and their source evidence are preserved when reopening or
posting an invoice. Current catalogue tags and rates do not silently recalculate
historical invoices. Changing a beneficiary, transaction date or financial lines
requires explicit re-verification. Re-verification restores original source tax,
price basis and ordinary promotion from the recorded proof. Older records without
those source facts require explicit review instead of reconstructing an assumed
12% exemption. Removing a saved benefit likewise requires an explicit review of
ordinary tax and discounts.

Apply the additive migrations in order before deploying the updated backend and
web application:

- `20261128120000_invoice_beneficiary_identity.sql`
- `20261128123000_invoice_statutory_discount_breakdown.sql`
- `20261128130000_statutory_benefit_classifications.sql`

They add metadata and the line exclusion flag; they do not reprice, reclassify or
backfill existing business records. Follow the normal deployment backup and schema
review process. This implementation and its tests do not constitute BIR approval
or establish an item's legal eligibility without catalogue review.

This update verifies invoice pricing and printed discount evidence. The current
posting model credits revenue net of invoice discounts; it does not add a separate
statutory-discount expense entry or establish entitlement to an income-tax
deduction. RR7-2010 section 7 illustrates undiscounted VAT-exclusive sales with a
separate discount expense. Tax-return and ledger classification require accounting
review before claiming that deduction. Percentage-tax reporting also requires the
applicable gross-sales basis: the NON-VAT illustration in RR13-2020 section 6 uses
sales before the NAAC discount for that tax calculation. The invoice's discounted
amount payable alone does not establish the tax-return base. Historical journals
are not rewritten.

## Policy sources

Policy version: **2026-11-28**. Recheck official changes before revising these rules.

- [SC: Revenue Regulations 7-2010](https://elibrary.judiciary.gov.ph/thebookshelf/showdocs/10/55830)
- [PWD: Revenue Regulations 5-2017](https://ncda.gov.ph/disability-laws/implementing-rules-and-regulations-irr/revenue-regulations-no-5-2017-rules-and-regulations-implementing-republic-act-no-10754/)
- [BNPC: Joint Administrative Order 24-02, series of 2024](https://ncda.gov.ph/2024-revised-rules-on-granting-special-discounts-to-senior-citizens-and-persons-with-disability-on-purchase-of-basic-necessities-and-prime-commodities-joint-administrative-order-no-24-02-series-of-2/)
- [Calendar-week definition: DSWD senior-citizen booklet FAQ](https://www.dswd.gov.ph/wp-content/uploads/2025/02/srcitizenbooklet_11_07_070001.pdf) (week definition only; its older monetary cap is superseded)
- [BNPC VAT treatment: Revenue Regulations 9-2019](https://bir-cdn.bir.gov.ph/local/pdf/RR%20No%209-2019.pdf)
- [NAAC: Revenue Regulations 13-2020, including its worked VAT example](https://bir-cdn.bir.gov.ph/local/pdf/Revenue%20Regulations%20No.%2013-2020.pdf)
- [Solo parent: Revenue Regulations 1-2023](https://bir-cdn.bir.gov.ph/local/pdf/RR%20No.%201-2023.pdf)
- [Medal of Valor: Republic Act 9049](https://elibrary.judiciary.gov.ph/thebookshelf/showdocs/2/4305)
- [Ordinary invoice discounts: Tax Code amendments in Republic Act 11976](https://elibrary.judiciary.gov.ph/thebookshelf/showdocs/2/96948)
- [VAT invoice discounts: Revenue Regulations 16-2005, section 4.106-9](https://bir-cdn.bir.gov.ph/BIR/pdf/26116rr16-2005.pdf)
