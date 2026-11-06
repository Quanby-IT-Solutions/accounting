import { BIR_FORM_CATALOG, type BirFormSlug } from "@/features/accounting-fmis/bir-form-catalog"

import type { PageTourDefinition, PageTourStep, TourTarget } from "./tour-types"

// These guides describe the actual page controls. They never execute record actions.
const page: TourTarget = { kind: "content" }
const records: TourTarget = { kind: "records" }
const filters: TourTarget = { kind: "filters" }
const tabs: TourTarget = { kind: "tabs" }
const heading: TourTarget = { kind: "heading" }
const button = (name: string): TourTarget => ({ kind: "button", name })
const link = (name: string): TourTarget => ({ kind: "link", name })

function step(
	title: string,
	content: string,
	target: TourTarget = page,
	bullets?: string[]
): PageTourStep {
	return { id: title.toLowerCase().replace(/[^a-z0-9]+/g, "-"), title, content, target, bullets }
}

function guide(
	slug: string,
	title: string,
	description: string,
	steps: PageTourStep[]
): PageTourDefinition {
	return { id: `accounting-${slug || "home"}`, title, description, steps }
}

const staticGuides: Record<string, PageTourDefinition> = {
	"/accounting": guide(
		"",
		"Accounting workspace",
		"Find the right accounting page and follow its records through to reporting.",
		[
			step(
				"Your accounting workspace",
				"This directory groups the accounting pages available to your role. The descriptions under each page explain what you can do there; opening a page keeps your company context.",
				heading
			),
			step(
				"Prepare the company setup",
				"Start with Company Profile, Chart of Accounts, Tax Configuration, Invoice Template, and Opening Trial Balance. Their saved settings supply taxpayer details, posting accounts, tax treatments, and document presentation to later work.",
				page
			),
			step(
				"Choose a category",
				"Use View category beside a section to focus this directory on that group. When a category is selected, View All returns to the complete directory; this changes navigation, not your accounting records.",
				page
			),
			step(
				"Enter source transactions",
				"Use Sales Invoice for customer sales and Purchase Invoices for supplier documents. Receipts records collections; Payments records supplier payments. These records have different purposes even when they share an invoice reference.",
				page
			),
			step(
				"Follow the books and reports",
				"General Journal contains entries and posting controls. General Ledger, Trial Balance, and Financial Statements let you inspect the resulting balances; the looseleaf books show their source-document detail.",
				page
			),
			step(
				"Prepare tax returns",
				"Open BIR Reports to generate supported posted-source tax reports, or BIR Forms to choose a particular return. Withholding and income-tax forms still require their applicable supporting figures; opening a form does not file it with the BIR.",
				link("Open BIR Reports")
			),
			step(
				"Know your connection state",
				"The connection indicator in the header shows connectivity and local work awaiting sync. Offline support is limited to the data and draft actions prepared on this device; a tour never submits or queues a transaction.",
				{ kind: "connection" }
			),
		]
	),
	"/accounting/source-documents": guide(
		"source-documents",
		"Source Documents",
		"Choose the correct starting point for customer and supplier invoices.",
		[
			step(
				"Start with the supporting document",
				"This page is a launch point for two invoice workspaces. It does not have its own transaction register or save button; records are created on the destination page.",
				heading
			),
			step(
				"Record customer sales",
				"Open Sales Invoice to prepare an invoice for products or services. Customer details, line items, transaction tax treatment, payment terms, and the selected document type belong to that sales record.",
				link("Open Sales Invoice")
			),
			step(
				"Record supplier purchases",
				"Open Purchase Invoice to enter the supplier invoice and its line items. The purchase workspace also asks for the supporting supplier document, so prepare the actual invoice file before saving.",
				link("Open Purchase Invoice")
			),
			step(
				"Check prerequisites before entry",
				"Review the company profile, accounts, customers or supplier directory, and product/service catalog as applicable. Missing setup should be corrected at its source so future invoices use the same approved details.",
				page
			),
			step(
				"Keep settlement separate",
				"After an invoice is recorded, use Receipts for customer collections and Payments for supplier payments. Paying an existing invoice is different from entering another invoice for the same sale or purchase.",
				page
			),
			step(
				"Trace the result",
				"Use the invoice number and source reference to find the saved transaction later in its register, books, and related accounting records. Confirm that the saved invoice is visible before moving on to reporting.",
				page
			),
		]
	),
	"/accounting/company-profile": guide(
		"company-profile",
		"Company Profile",
		"Maintain the registered identity and settings reused across invoices and BIR forms.",
		[
			step(
				"Review the saved taxpayer profile",
				"The profile card shows the company identity, tax registration, issuing scope, contact details, and status. View Record opens its detail; Edit Profile opens the editable form. Initial setup may present these fields directly.",
				heading
			),
			step(
				"Use registered identity details",
				"Under BIR registration, copy the taxpayer identity and address from the certificate, keeping all five branch-code digits. In Tax & invoicing, COR taxpayer type, PSIC, activity, category, dates, and tax entries are optional reference details; incomplete reference entries can be saved. Keep Issuing Scope configured for invoices. VAT/Non-VAT registration, taxpayer size, and tax relief remain operational tax settings. Company PTU is optional; system supplier accreditation is optional, filled automatically, and locked.",
				button("Edit Profile")
			),
			step(
				"Complete address and contact information",
				"Registered Address, ZIP Code, Registered Email, and Registered Phone are reused when preparing company returns. A formatted phone number can be normalized into PDF digit boxes, but it must still be one valid contact number.",
				button("Edit Profile")
			),
			step(
				"Match the business and invoice scope",
				"Issuing Scope determines whether the company issues goods, services, or both. Set the DTI/PSIC descriptor and corresponding goods/services invoice titles consistently; this also controls which catalog item types can be active.",
				button("Edit Profile")
			),
			step(
				"Set the applicable business registration",
				"Business Tax Registration controls account and tax templates, invoice tax choices, and quarterly VAT or percentage-tax preparation. Non-VAT invoices use the selling price without adding or extracting VAT. Percentage-tax obligations depend on the applicable tax rules and any valid 8% income-tax election; taxpayer size and tax relief are separate settings.",
				button("Edit Profile")
			),
			step(
				"Check the software and supplier footer",
				"Software name/version and the accredited POS supplier identity, TIN, address, accreditation number, and validity dates support the document footer. Company branding and a logo do not replace these registered details.",
				button("Edit Profile")
			),
			step(
				"Save and verify the profile",
				"Use the form's save action and resolve any validation message. During initial setup, Save and Continue persists this step and advances to Chart of Accounts. Reopen the saved profile to verify changes before preparing new documents.",
				page
			),
		]
	),
	"/accounting/chart-of-accounts": guide(
		"chart-of-accounts",
		"Chart of Accounts",
		"Configure the accounts used for posting and document mappings.",
		[
			step(
				"Understand the posting account register",
				"The table lists each account code/name, account class, normal balance, posting use, tax mapping, and system flag. Search and status filters help distinguish active accounts from drafts or archived records.",
				heading
			),
			step(
				"Create an account with a unique code",
				"Add Account opens the account editor. Supply a unique Account Code and Account Name, then choose the Account Class and Normal Balance. These describe the account; they do not enter an opening amount.",
				button("Add Account")
			),
			step(
				"Control posting availability",
				"Posting Account indicates whether transactions can post to the account. Save a suitable active posting account before selecting it in products, tax settings, or journal entries; a draft account is not equivalent to an available posting account.",
				button("Add Account")
			),
			step(
				"Respect system dependencies",
				"The System Required flag identifies accounts used by required mappings. Archive or deactivate actions can be blocked when an account is required. Inspect Posting Use, Required Use, and Tax Mapping before changing an account used elsewhere.",
				records
			),
			step(
				"Review individual accounts",
				"Open a row to inspect Account Setup, Posting Control, and Notes. Edit the intended account instead of creating another code for an existing account, then confirm the saved row and status.",
				records
			),
			step(
				"Connect the mappings",
				"Tax Configuration uses posting accounts for tax rules. The Non-VAT template provides percentage-tax expense/payable accounts instead of an output VAT account. Products and Services maps sales and, where applicable, inventory and COGS accounts. Opening Trial Balance records starting balances separately.",
				page
			),
			step(
				"Continue initial setup",
				"During onboarding, Save and Continue saves this step before opening Tax Configuration. The required-account and normal-balance checks identify setup work still needed; reviewing the table alone does not complete the step.",
				page
			),
		]
	),
	"/accounting/tax-configuration": guide(
		"tax-configuration",
		"Tax Configuration",
		"Maintain dated tax rules and verified BIR payment mappings.",
		[
			step(
				"Review configured tax rules",
				"The table identifies each code, treatment/rate, output VAT account, 0605 tax-type/ATC mapping, effective dates, and default flag. Search and status filters help locate the rule that should apply to a transaction date.",
				heading
			),
			step(
				"Add a distinct tax code",
				"Add Tax Code opens the editor. Enter the code/name, treatment, rate, and Effective From date. The treatment distinguishes VATable, non-VAT, exempt, zero-rated, and out-of-scope rules; a zero rate alone does not describe why a transaction is untaxed.",
				button("Add Tax Code")
			),
			step(
				"Check accounting and effective dates",
				"A VAT rule needs its output VAT posting account. Set an expiry only when it is applicable and keep it on or after the start date. A saved rule must be active and effective for the relevant date before it can be used as intended.",
				button("Add Tax Code")
			),
			step(
				"Verify 0605 payment codes",
				"BIR 0605 Tax Type Code and ATC are payment mappings, separate from the transaction rate. Enter verified compatible values; linked payment forms depend on these mappings and can block preparation when required mapping information is missing.",
				button("Add Tax Code")
			),
			step(
				"Review default and discount treatment",
				"Use Default Tax Code deliberately and document the Discount VAT Rule where required. These settings support transaction preparation; the invoice's tax treatment still needs to match the actual sale.",
				button("Add Tax Code")
			),
			step(
				"Save and inspect the rule",
				"Save the editor and resolve validation before continuing. View a saved row to check the Tax Rule, Accounting and Dates, VAT Treatment, and BIR Payment Mapping sections. Use Archive or Restore only after considering dependent transactions.",
				records
			),
			step(
				"Keep registration consistent",
				"Company Profile holds the business VAT/Non-VAT registration. Non-VAT still needs sales treatments to distinguish percentage-taxable and exempt sales, with zero invoice VAT. A tax-code change does not change the registration. During initial setup, Save and Continue advances to Invoice Template.",
				page
			),
		]
	),
	"/accounting/receipt-template": guide(
		"receipt-template",
		"Invoice Template",
		"Configure document branding and inspect the invoice layout before saving.",
		[
			step(
				"Choose the document template",
				"The Template selector changes which invoice or receipt layout you are configuring. Check the selected template before editing so the changes apply to the intended document type.",
				heading
			),
			step(
				"Check the registered seller block",
				"Company Name, Registered Name, registration TIN, and Registered Address appear in the seller area. Compare these with the saved company profile; the TIN label changes for VAT, non-VAT, and payment-receipt templates.",
				page
			),
			step(
				"Set presentation deliberately",
				"Document Title, Brand Name, and Logo Upload control how this template looks. Choose a readable logo and verify the title belongs to the selected invoice type. Invoice and receipt accents use black.",
				page
			),
			step(
				"Inspect the live document preview",
				"Review the preview while changing settings. Check the seller identity, document heading, line-item layout, VAT presentation where applicable, and footer for legibility rather than relying only on the field values.",
				page
			),
			step(
				"Save the selected template",
				"Save Template persists the current template. Discard Changes restores the loaded values. Wait for the save to complete and resolve errors before opening an invoice that should use the revised layout.",
				button("Save Template")
			),
			step(
				"Continue setup when applicable",
				"During initial setup, Previous returns to Tax Configuration and Save and Continue saves before moving to Opening Trial Balance. Saving a template changes document settings; it does not create a sales invoice or payment.",
				page
			),
		]
	),
	"/accounting/opening-trial-balance": guide(
		"opening-trial-balance",
		"Opening Trial Balance",
		"Record and balance the opening account amounts before completing setup.",
		[
			step(
				"Review the opening balances",
				"The Opening Balances register holds beginning debit and credit amounts by account. These establish the accounting starting point; later transaction activity belongs in the journals.",
				heading
			),
			step(
				"Add the correct account",
				"Add Opening Balance opens an account selector and debit/credit inputs. Choose an account from the configured chart and enter the supported beginning balance, with notes identifying the basis where useful.",
				button("Add Opening Balance")
			),
			step(
				"Put the amount on the correct side",
				"Enter Debit or Credit according to the actual opening balance. Inspect the account and both amount fields before saving; a normal balance is a useful check, but it does not replace your supporting trial balance.",
				button("Add Opening Balance")
			),
			step(
				"Correct a saved opening line",
				"Use Edit for an existing account or Remove for a line that should not be included. Save Changes or Add Balance commits the line; closing an unsaved editor does not add it to the opening table.",
				records
			),
			step(
				"Reconcile the debit and credit totals",
				"Review the total debits, credits, and difference after every change. Finish Setup is disabled while the opening trial balance is out of balance; correct the source figures instead of adding an unexplained balancing amount.",
				page
			),
			step(
				"Finish and verify setup",
				"Finish Setup saves the balanced opening data and completes the setup process when required checks pass. Previous returns to Invoice Template. Verify the resulting workspace and keep the opening supporting records for review.",
				button("Finish Setup")
			),
		]
	),
	"/accounting/products-services": guide(
		"products-services",
		"Products and Services",
		"Maintain the sellable catalog and its accounting mappings.",
		[
			step(
				"Keep catalog and stock work distinct",
				"Products and Services holds item descriptions, selling prices, and posting mappings. The Inventory Listing navigation opens a separate page for physical counts, valuation, and reconciliation to accounting balances.",
				heading
			),
			step(
				"Use Products and Services categories",
				"The Products and Services category buttons change the register columns for product SKU/unit/price or service code/billing unit/fee. Search and status filters narrow saved items without changing their values.",
				records
			),
			step(
				"Choose the permitted item type",
				"Add Item opens the editor. The company issuing scope controls whether Product, Service, or both are allowed. Product-specific SKU, barcode, inventory, and COGS fields appear only for products.",
				button("Add Item")
			),
			step(
				"Describe and price the item",
				"Enter its name, description, unit price, cost, discountable setting, and optional billing unit. Product SKU must be unique; its barcode is derived from that SKU. Prices and costs cannot be negative.",
				button("Add Item")
			),
			step(
				"Complete the posting mappings",
				"Active items need a Sales Account. A product with recorded cost also needs Inventory and COGS accounts. These mappings support later postings; the actual transaction tax treatment is selected on the invoice.",
				button("Add Item")
			),
			step(
				"Save and check availability",
				"Save the item and verify its row, status, and mappings. View and Edit expose the saved details; Archive may be blocked for referenced items. Use an active compatible item when adding invoice lines.",
				records
			),
			step(
				"Record physical stock separately",
				"Open Inventory Listing for the as-of quantity and inventory cost. Editing a catalog price or cost is different from recording a physical count, and a stock-count value needs reconciliation with the accounting balance.",
				page
			),
		]
	),
	"/accounting/inventory-listing": guide(
		"inventory-listing",
		"Inventory Listing",
		"Record stock counts, inspect valuation, and reconcile inventory to the books.",
		[
			step(
				"Choose the inventory as-of date",
				"Inventory as of determines the report date. Change the date and use Apply date; Refresh reloads the report for the selected date. Use the same cutoff when comparing this listing to accounting records.",
				heading
			),
			step(
				"Read the valuation summary",
				"Products counted, Inventory listing value, Accounting balance, and Reconciliation difference show the report coverage and the gap against the books. A nonzero difference needs review; a physical count is not an automatic journal adjustment.",
				page
			),
			step(
				"Inspect product-level quantities",
				"Inventory detail shows the product identity, quantity, unit cost, valuation, mapping, count date, and location information available for each item. Services belong in the catalog and are not physical inventory quantities.",
				records
			),
			step(
				"Record a supported stock count",
				"Use a product's count action to enter Count date, Quantity on hand, Unit cost in PHP, and optional location/notes. Save inventory count persists that count. Use measured quantities and a supported valuation cost, then refresh the listing.",
				records
			),
			step(
				"Reconcile by inventory account",
				"Account reconciliation groups listing values alongside accounting balances for the report cutoff. Review unmapped products, missing counts, and account differences before treating the listing as reconciled; necessary book adjustments remain a separate accounting action.",
				tabs
			),
			step(
				"Download the detailed report",
				"Download CSV or Download Excel exports the report for the applied date, including detail and reconciliation data supported by the report. Confirm the cutoff and totals on screen before handing the download to a reviewer.",
				button("Download Excel")
			),
			step(
				"Return to catalog maintenance",
				"Use Products and Services to correct descriptions, item status, or account mappings. Reopen the listing afterward so the report reflects the saved catalog information and the chosen inventory date.",
				page
			),
		]
	),
	"/accounting/customers": guide(
		"customers",
		"Customers",
		"Maintain customer identity, contact details, and credit-sale controls.",
		[
			step(
				"Read the customer register",
				"Customers shows the number/type, name/AR status, email/phone, and credit limit. Search and status filters help find the billing customer before you create or edit a record.",
				heading
			),
			step(
				"Add a unique billing identity",
				"Add Customer opens the form for Customer No., Customer Type, and Customer Name. Use one customer record consistently across invoices and collections instead of creating duplicate identifiers.",
				button("Add Customer")
			),
			step(
				"Complete non-walk-in contact details",
				"For a non-walk-in customer, enter the actual TIN, email, phone, and billing address. These are required by this editor and support the buyer block on documents; verify them with the customer's supplied details.",
				button("Add Customer")
			),
			step(
				"Review the credit controls",
				"Credit Limit must be zero or positive. AR Status can be Cash Only, Good Standing, Watchlist, or Blocked; choose the intended control before allowing a charge sale. Customer status and credit eligibility are distinct settings.",
				button("Add Customer")
			),
			step(
				"Save and inspect the customer",
				"Save the form, then View or Edit the saved row to verify identity, contact, and receivable controls. The protected Quanby customer cannot be archived; other archive actions can also be subject to transaction dependencies.",
				records
			),
			step(
				"Use the record in transactions",
				"Select the saved customer when preparing a Sales Invoice. Accounts Receivable tracks open customer amounts and Receipts records collections against sales; changing master details does not itself record a collection.",
				page
			),
		]
	),
	"/accounting/pos-terminals": guide(
		"pos-terminals",
		"POS Terminals",
		"Maintain the company terminal registry and production registration details.",
		[
			step(
				"Inspect registered terminals",
				"The register lists the terminal/branch, MIN/serial number, assigned invoice series, training/connection state, and software version. This is the saved terminal configuration; the header connection indicator reports this browser's current connectivity separately.",
				heading
			),
			step(
				"Register a real terminal",
				"Add POS Terminal opens the editor. Select an active company branch and enter the Terminal Code, Machine Identification Number, and Serial Number. Each identifier must be unique within the registry.",
				button("Add POS Terminal")
			),
			step(
				"Keep new terminals in training initially",
				"New drafts begin with Training Mode enabled and Connection Status offline. Enter the actual model and software version; choose production operation only after the terminal registration details are complete.",
				button("Add POS Terminal")
			),
			step(
				"Supply production registration evidence",
				"An active terminal with training disabled requires its permit-to-use number, accreditation number, and software version. The form blocks incomplete production setup; a descriptive note does not replace those fields.",
				button("Add POS Terminal")
			),
			step(
				"Check assigned invoice series",
				"Assigned Invoice Series is read-only here and displays saved document-series assignments. Confirm the correct series before using the terminal in invoices rather than typing another number into registration notes.",
				records
			),
			step(
				"Save, review, and maintain the registry",
				"Save the terminal, inspect its saved status and registration details, and use Edit when configuration changes. Archive and Restore change registry availability; restore returns the record to a draft for review.",
				records
			),
		]
	),
	"/accounting/user-management": guide(
		"user-management",
		"User Management",
		"Create user accounts and grant the page access each person needs.",
		[
			step(
				"Review workspace accounts",
				"The register shows saved users and their account state. Search users and use the Active/Inactive filter to find an existing person before creating another account.",
				heading
			),
			step(
				"Create an account",
				"Create Account opens the identity editor. Enter a unique email and the requested display/full name, username, position, and temporary password information. Keep the person and their login identity consistent.",
				button("Create Account")
			),
			step(
				"Choose the account role",
				"The role selector establishes the user's base permissions. Review it together with the Page Access controls, because role and per-page access determine which modules the account can use.",
				button("Create Account")
			),
			step(
				"Grant deliberate page access",
				"Page Access lists the available workspace pages with switches or selections. Enable the pages needed for the person's responsibilities and inspect related setup, transaction, and report access instead of assuming every account sees all modules.",
				button("Create Account")
			),
			step(
				"Save and review the account",
				"Save Account persists the editor. Resolve any validation message and inspect the saved account row afterward. Edit updates the same account; setting it inactive is a separate decision from changing its name or page access.",
				records
			),
			step(
				"Handle removal carefully",
				"Delete opens the account removal confirmation. Check the selected identity and consequences before confirming; use the account's active/inactive control when temporary access suspension is the intended action.",
				records
			),
		]
	),
	"/accounting/sales-invoice": guide(
		"sales-invoice",
		"Sales Invoice",
		"Prepare customer invoices with supported items, taxes, and payment details.",
		[
			step(
				"Find the invoice and its state",
				"Search, Status, Date From, and Date To narrow the sales register. Inspect the invoice number, customer, totals, payment state, and posting state before deciding to create another record or open an existing one.",
				heading
			),
			step(
				"Start the correct invoice",
				"The Create button opens the invoice editor for the displayed document type. Choose the customer and applicable goods/service document, transaction date, branch/terminal, and cash or charge terms using the actual sale details.",
				page
			),
			step(
				"Build accurate line items",
				"Select saved products or services for each line and review description, quantity, unit, and price. The inline Create Product or Create Service action saves a missing catalog item before selecting it on the line; remove unused lines rather than leaving ambiguous amounts.",
				page
			),
			step(
				"Review the transaction tax treatment",
				"Choose the treatment appropriate to the sale and company registration. Non-VAT uses the selling price without VAT-inclusive/exclusive calculations, and still distinguishes sales subject to percentage tax from exempt sales. A valid 8% income-tax election or another exemption can affect that classification. Review discounts and withholding separately.",
				page
			),
			step(
				"Validate discounts and withholding",
				"The totals include Less: SC/PWD-Discount, Less: Withholding Tax, and Add: VAT when applicable. Enter only supported amounts and beneficiary information. These invoice adjustments do not automatically prepare all compensation or withholding returns.",
				page
			),
			step(
				"Distinguish cash and charge saving",
				"The form's save action becomes Create Paid Invoice for a cash sale or Create Invoice for a charge sale; editing shows Save Changes. Verify payment details and totals before saving, then confirm the record appears with the expected state.",
				page
			),
			step(
				"Inspect the document output",
				"Open the saved Invoice Preview and check buyer/seller identity, document number, line items, taxes, and payable amount before using its document output actions. A preview is useful verification of the saved transaction and selected template.",
				records
			),
			step(
				"Follow collections and corrections",
				"Receipts records later collections against charge invoices. Use the dedicated void, refund, and return controls for their supported correction workflows so the original source and accounting references remain traceable.",
				page
			),
		]
	),
	"/accounting/sales-invoice-official-receipt": guide(
		"sales-invoice-official-receipt",
		"Sales Invoice / Official Receipt",
		"Review the POS sales register and prepare its invoice documents.",
		[
			step(
				"Read this POS transaction register",
				"This sales workspace records branch/terminal transactions and shows their document, amount, and status details. Search and status buttons narrow the register before you inspect a transaction or add another sale.",
				heading
			),
			step(
				"Create the sale with exact references",
				"Add Sales Invoice opens the form for company, transaction date, branch, terminal, customer, and sale type. Use valid identifiers from the company registries rather than making a new branch or terminal by typing an arbitrary number.",
				button("Add Sales Invoice")
			),
			step(
				"Check the item and price",
				"Line Items asks for the Product / Service ID, description, quantity, unit price, and discount amount. Match these to the actual catalog item and sale, and check the calculated totals before creating the invoice.",
				button("Add Sales Invoice")
			),
			step(
				"Inspect the invoice preview",
				"The create editor includes a document preview and output actions. Check the seller/buyer identity, issued document title, line values, and totals. A displayed preview alone does not persist the sale.",
				button("Add Sales Invoice")
			),
			step(
				"Create and verify the transaction",
				"Create Sales Invoice saves the transaction through the sales service. Resolve validation messages and locate the newly saved row; do not repeatedly submit while a creation request is still pending.",
				button("Add Sales Invoice")
			),
			step(
				"Download the saved document",
				"Open Invoice Preview from the saved row, then use Download or Export PDF for its supported output. Use the invoice reference to trace collections and any later controlled void, refund, or return.",
				records
			),
		]
	),
	"/accounting/receipts": guide(
		"receipts",
		"Receipts",
		"Record and trace customer collections against charge sales invoices.",
		[
			step(
				"Review customer payment receipts",
				"Receipts lists customer collections, their tender details, invoice references, status, and reconciliation information. This page is for money received from customers; supplier outflows belong on Payments.",
				heading
			),
			step(
				"Choose an unpaid charge invoice",
				"Record Payment opens the collection form. The Charge Sales Invoice Reference selector lists eligible charge invoices with the remaining amount due, helping you apply the receipt to the correct source sale.",
				button("Record Payment")
			),
			step(
				"Separate tendered and applied amounts",
				"Amount Tendered records what was received; Amount Applied records what settles the selected invoice. Review the balance due and any change rather than using the full invoice value for every partial collection.",
				button("Record Payment")
			),
			step(
				"Enter the actual payment channel",
				"Choose Mode of Payment. Supply the actual reference number and bank/provider when required for that channel, plus notes if useful. These details support later bank matching and receipt traceability.",
				button("Record Payment")
			),
			step(
				"Save and check settlement",
				"Create Payment records the collection. After success, verify the payment row and remaining invoice balance; a partial collection should not be mistaken for full settlement. Search and status filters help find the saved receipt.",
				records
			),
			step(
				"Inspect the receipt and source invoice",
				"Payment Detail shows the recorded collection, while the invoice-file view provides the linked sales document and Export PDF where available. Check the invoice reference whenever investigating a customer payment.",
				records
			),
			step(
				"Use controlled payment corrections",
				"The row menu exposes available reconciliation or reversal actions based on the saved state and your access. Review the linked invoice and audit context before using them; creating a second payment is not a substitute for correcting the first.",
				records
			),
		]
	),
	"/accounting/payments": guide(
		"payments",
		"Payments",
		"Record supplier payments against saved purchase invoices.",
		[
			step(
				"Review outgoing supplier payments",
				"Payments records supplier disbursements and outstanding purchase balances. Customer collections belong on Receipts; this page opens the purchase-payment view and uses supplier invoice references.",
				heading
			),
			step(
				"Select the payable invoice",
				"Record Purchase Payment opens the payment editor. Purchase Invoice Reference lists eligible supplier invoices and their remaining amount due. Verify the supplier and invoice number before entering the payment.",
				button("Record Purchase Payment")
			),
			step(
				"Review the amount applied",
				"Amount Tendered and Amount Applied are separate inputs. Compare the applied payment with the selected invoice's balance and enter only the amount actually being settled, including a deliberate partial payment where appropriate.",
				button("Record Purchase Payment")
			),
			step(
				"Document the payment method",
				"Choose Mode of Payment and enter its reference number, bank/provider, and supporting notes as applicable. Those references connect the voucher/payment to bank evidence and later reconciliation.",
				button("Record Purchase Payment")
			),
			step(
				"Record and verify the result",
				"Record Payment saves the supplier payment through the voucher service. Wait for success, inspect the saved record, and verify the outstanding supplier invoice balance before recording another payment.",
				records
			),
			step(
				"Trace the supporting invoice",
				"Use the saved payment detail to inspect its supplier invoice and supporting document. Search and Status narrow the register; compare the invoice amount, paid amount, and remaining balance when reviewing supplier settlement.",
				records
			),
		]
	),
	"/accounting/accounts-payable": guide(
		"accounts-payable",
		"Purchase Invoices",
		"Enter supplier invoices, supporting documents, and payable settlement records.",
		[
			step(
				"Review the supplier invoice register",
				"The primary register is Purchase Invoices, with supplier, invoice, amount, and payment status details. Search accounts payable records before adding another invoice to avoid entering the same supplier charge twice.",
				heading
			),
			step(
				"Prepare the supplier and document",
				"Add Purchase Invoice opens the editor. Select a saved supplier, enter Purchase Invoice No. and Invoice Date, and have the supplier's invoice document ready for upload. The actual attachment is required by this form.",
				button("Add Purchase Invoice")
			),
			step(
				"Enter all invoice line items",
				"For each line, enter description, quantity, and unit cost. Add line item handles a multi-item invoice and the remove control deletes an unused line from the unsaved editor. Review the complete sum against the supporting supplier document.",
				button("Add Purchase Invoice")
			),
			step(
				"Upload and save the supporting invoice",
				"Use Supplier Invoice Document to attach the evidence, then Create Purchase Invoice. The form may show uploading/creating progress; wait for completion and resolve errors before submitting again.",
				button("Add Purchase Invoice")
			),
			step(
				"Inspect the saved invoice",
				"View opens the saved Purchase Invoice and its attachment where available. Confirm supplier identity, date, line amounts, and document file; the payable record and a later payment are separate accounting events.",
				records
			),
			step(
				"Use additional AP controls when available",
				"The AP workspace can expose Purchase Order and Disbursement Voucher areas. A purchase order records the intended supplier order; a voucher applies a payment to a supplier invoice. Use the visible tab and its required references for the intended action.",
				page
			),
			step(
				"Track settlement and reversal",
				"Payments is the dedicated supplier-payment page. Available voucher Reverse controls undo a recorded voucher through its controlled action; review the invoice and payment reference before applying a reversal.",
				page
			),
		]
	),
	"/accounting/accounts-receivable": guide(
		"accounts-receivable",
		"Accounts Receivable",
		"Review issued sales invoices, recorded collections, and outstanding balances.",
		[
			step(
				"Review invoice balances and aging",
				"The register reads issued sales invoices and their actual remaining balances. Use status, aging bucket, invoice-date range, and search filters to investigate a customer or invoice. Unconfirmed historical drafts are excluded.",
				heading
			),
			step(
				"Inspect the source details",
				"Details shows the original amount, posted adjustments, collections, effective amount, outstanding balance, and any customer credit. Customer information and historical provenance come from the source invoice.",
				page
			),
			step(
				"Open the existing invoice",
				"View invoice opens the Invoice register filtered to the same source transaction. Review and manage the original invoice there; Accounts Receivable does not create a second invoice or change its status.",
				records
			),
			step(
				"Follow recorded collections",
				"Collections opens Receipts filtered to the same source transaction. Review its actual payment references and saved payment documents there. Opening that link does not record a collection or assume a payment date.",
				page
			),
			step(
				"Use the source adjustment workflow",
				"Eligible paid invoices offer Sales return, which opens the existing return workflow with the source invoice selected. Posted returns and standalone refunds reduce the source balance through their controlled accounting actions.",
				page
			),
			step(
				"Review the remaining exposure",
				"Compare the filtered invoice balances and aging summary after source collections or adjustments change. Aging counts only outstanding balances; an unspecified due date remains unspecified rather than becoming an assumed overdue date.",
				records
			),
		]
	),
	"/accounting/discounts": guide(
		"discounts",
		"Discounts",
		"Document qualified discounts and follow their approval and reversal state.",
		[
			step(
				"Locate the invoice-linked discount",
				"The register shows discount type, beneficiary evidence, invoice reference, amount, and status. Search and status buttons separate pending approval, applied, rejected, or reversed records as available.",
				heading
			),
			step(
				"Create a supported discount",
				"Add Discounts opens the editor for the sales invoice ID, discount type, rate or amount, and beneficiary details. The source invoice must be the intended transaction; the discount type determines the evidence expected.",
				button("Add Discounts")
			),
			step(
				"Supply beneficiary evidence",
				"Qualified discount types require an ID or reference number. Enter the beneficiary name, applicable ID/reference, evidence, and discount basis accurately so an approver can verify the transaction's eligibility.",
				button("Add Discounts")
			),
			step(
				"Review the amount and save",
				"Enter a rate or amount without negative values, review the basis, and use Create Discount or Update Discount. Validation messages should be resolved against the source invoice and supporting documents before retrying.",
				button("Add Discounts")
			),
			step(
				"Follow available approval actions",
				"The row menu exposes the supported View, Edit, approval, rejection, or reversal controls according to state and access. Inspect the invoice and evidence first; approval and reversal have effects beyond changing the table filter.",
				records
			),
			step(
				"Verify the posted effect",
				"Discount Detail shows the saved record. Compare the applied amount and any VAT treatment with the source invoice and reports after the supported action completes; record-specific evidence matters for later BIR discount reporting.",
				records
			),
		]
	),
	"/accounting/void-transactions": guide(
		"void-transactions",
		"Void Transactions",
		"Request and trace controlled reversals of posted sales invoices.",
		[
			step(
				"Review void requests and references",
				"This register keeps the void number, original sales reference, reason, approval state, and reversal/accounting references. The original transaction remains traceable rather than being removed from the sales history.",
				heading
			),
			step(
				"Identify the exact original sale",
				"Add Void Transactions opens Request Void Transaction. Enter the original posted Sales Invoice ID and verify its reference before making the request; a void affects the specified source transaction.",
				button("Add Void Transactions")
			),
			step(
				"Explain the reversal",
				"Supply a specific void reason and supporting audit note. The reason should describe why this posted sale must be reversed so an approver can compare it with the original document.",
				button("Add Void Transactions")
			),
			step(
				"Create the void request",
				"Create Void Request saves the request, then the editor closes on success. Find the saved row and inspect its state; requesting a void and completing the approved posting workflow are separate stages.",
				records
			),
			step(
				"Use state-specific row actions",
				"Open the row menu or Void Transaction Detail to review the original sale and use only the approval/posting actions currently offered to your role. Check both approval and posting state rather than assuming one status completes every step.",
				records
			),
			step(
				"Verify the correction document",
				"After the supported workflow completes, inspect the generated adjustment-document and reversal references where shown. Trace the original invoice and correction through the books when reviewing the accounting effect.",
				records
			),
		]
	),
	"/accounting/refund-transactions": guide(
		"refund-transactions",
		"Refund Transactions",
		"Record supported customer refund requests and trace their posting.",
		[
			step(
				"Review refund approval and posting",
				"The register includes the original sale, refund method, amounts, linked return, approval, posting, and adjustment-document references. Pending, Approved, Rejected, and Posted summaries describe different parts of the workflow.",
				heading
			),
			step(
				"Reference the source invoice",
				"Add Refund Transactions opens the request editor. Enter the Original Sale ID, a concrete refund reason, and the intended method. The refund must be linked to the actual customer sale rather than a standalone unexplained amount.",
				button("Add Refund Transactions")
			),
			step(
				"Check the refund components",
				"Refund Amount must be positive; the optional output-VAT reversal cannot be negative. Review the gross, VAT, and tender effects against the original sale and any previous adjustments before requesting the refund.",
				button("Add Refund Transactions")
			),
			step(
				"Link related return evidence",
				"A linked return reference and notes can connect the refund to returned goods or supporting context. Creating the refund request records this evidence; it does not mean every approval and posting action is already complete.",
				button("Add Refund Transactions")
			),
			step(
				"Review and progress the saved request",
				"Create Refund Request persists the entry. Use Refund Transaction Detail and the state-dependent row actions to review or progress it within your permissions. Confirm approval and posting separately.",
				records
			),
			step(
				"Trace the resulting document and books",
				"Inspect the adjustment document and accounting references shown after posting. Compare refunded amounts with the source sale and linked return, and keep the original sale visible for a complete audit trail.",
				records
			),
		]
	),
	"/accounting/sales-return": guide(
		"sales-return",
		"Sales Return",
		"Record item-level returns against eligible paid sales invoices.",
		[
			step(
				"Find the original paid sale",
				"The return register links each return to its original invoice and item. Review existing returns and adjustments first so a new request does not exceed the quantity or value still returnable.",
				heading
			),
			step(
				"Choose the invoice and line",
				"Add Sales Return opens the editor. Paid Sales Invoice Reference shows eligible invoices and their returnable amount; Invoice Line identifies the exact item being returned. Select both before entering the return values.",
				button("Add Sales Return")
			),
			step(
				"Describe condition and reason",
				"Select Item Condition and enter Return Reason. These explain whether the item was damaged or otherwise returned and give the reviewer context beyond the financial amount.",
				button("Add Sales Return")
			),
			step(
				"Verify quantity and amount",
				"Quantity Returned and Return Amount must match the supported invoice line and remaining returnable amount. Use the actual returned quantity and supported amount, with a credit memo reference or notes where applicable.",
				button("Add Sales Return")
			),
			step(
				"Create and inspect the return",
				"Create Sales Return saves the request. Open Sales Return Detail and inspect its state, invoice line, quantities, and amount. State-dependent row actions handle the available review/posting process.",
				records
			),
			step(
				"Keep refunds and documents traceable",
				"A return records the goods correction; a refund records money repaid. Inspect the adjustment-document and posting references where available, and link any separate refund to the saved return when that is the actual settlement.",
				records
			),
		]
	),
	"/accounting/x-reading": guide(
		"x-reading",
		"X Reading",
		"Inspect system-generated POS snapshots and cashier accountability.",
		[
			step(
				"Understand the X snapshot",
				"X readings are generated from finalized sales and posted adjustments for a Philippine business day. This page reviews the resulting snapshots; it does not ask you to type gross sales or fabricate a reading total.",
				heading
			),
			step(
				"Find the intended terminal and day",
				"Search by report, shift, terminal, or cashier, then use Business date from/to, Terminal, and status filters. Clear filters restores the broader list. Match the snapshot scope before comparing it with cash or another report.",
				filters
			),
			step(
				"Inspect the sale and adjustment totals",
				"Open X Reading Detail from a row to review gross sales, discounts, voids/refunds/returns, VATable/exempt/zero-rated sales, output VAT, and net sales. Receipt Range identifies the underlying document sequence.",
				records
			),
			step(
				"Reconcile cashier accountability",
				"Compare Expected, Declared, and Variance together with tender breakdown and variance notes. A noncash tender should not be treated as counted physical cash; investigate the underlying sale or payment reference when the figures differ.",
				records
			),
			step(
				"Review the snapshot",
				"An eligible generated reading offers Review in its row menu. Inspect the figures and supporting notes before changing review state; reviewing an X reading is separate from closing the business day.",
				records
			),
			step(
				"Print or export the evidence",
				"Print and Export use the reading's saved data and supported print layout. Check the report number, terminal/day, receipt range, and posted adjustment-document references before sharing the output.",
				records
			),
		]
	),
	"/accounting/z-reading": guide(
		"z-reading",
		"Z Reading",
		"Review end-of-day POS closings and their traceable source totals.",
		[
			step(
				"Understand the end-of-day record",
				"Z readings close completed Philippine business days from recorded POS sales and adjustments. This register shows the generated closing records, their status, and locked transaction counts rather than a manual sales-total editor.",
				heading
			),
			step(
				"Select the correct closing scope",
				"Search Z number, terminal, or branch and use Business date from/to, Terminal, and status filters. Clear filters restores the full list. Compare closing totals only for the same branch, terminal, and business day.",
				filters
			),
			step(
				"Check document range and totals",
				"Open Z Reading Detail to inspect the receipt range, gross/net sales, void/refund/return amounts, tax-treatment breakdown, and tender breakdown. The locked-transaction count helps show the records included in the closing.",
				records
			),
			step(
				"Investigate cash variance",
				"Compare Expected, Declared, and Variance alongside the notes and cash-related tender evidence. Keep timing and payment-method differences visible instead of changing a sales total simply to make the closing agree.",
				records
			),
			step(
				"Review and file within the system",
				"Eligible rows offer Review, followed by File for a reviewed reading. These actions update the reading's saved workflow state; the File action is not an electronic submission of a tax return to the BIR.",
				records
			),
			step(
				"Preserve the closing output",
				"Use Print or Export from the row menu after checking the report identity and source references. Posted adjustment-document references keep corrections linked to the original sale in the closing evidence.",
				records
			),
		]
	),
	"/accounting/general-journal": guide(
		"general-journal",
		"General Journal",
		"Review generated entries and prepare balanced manual journals.",
		[
			step(
				"Distinguish generated and manual entries",
				"The register labels entries as generated or manual and shows Draft, For Review, Posted, or Reversed state. Status controls, search, and the generated-only filter help find the source entry you need to inspect.",
				heading
			),
			step(
				"Inspect a journal before acting",
				"Open an entry to review its source reference, accounting period/date, description, account lines, and total debits/credits. Generated entries should be traced back to the source transaction that produced them.",
				records
			),
			step(
				"Create a manual journal when permitted",
				"New Journal is restricted to Super Administrator. Choose the intended open period, date, manual journal source, and any supported source record. Manual journal source identifies the transaction context; it is not a substitute for complete supporting evidence.",
				button("New Journal")
			),
			step(
				"Build balanced posting lines",
				"Add Line adds account/debit/credit entries to the editor. Use active posting accounts, meaningful descriptions, and the correct side for each line. Total debits and credits must balance before the journal can progress.",
				button("New Journal")
			),
			step(
				"Save the draft and submit for review",
				"Create Journal or Save Changes persists an editable manual draft. In the detail view, Submit for Review moves an eligible draft into review. Inspect the saved lines and supporting reference before using the action.",
				records
			),
			step(
				"Post to make the entry affect the books",
				"Post is offered for eligible entries. Posting validates the journal and period and makes the entry part of posted accounting activity. A saved draft alone is not a posted ledger amount.",
				records
			),
			step(
				"Reverse a posted entry through its control",
				"A posted journal offers Reverse rather than editing its posted lines in place. Inspect the reversal and original references afterward so the history explains why the accounting correction was made.",
				records
			),
			step(
				"Export complete e-journal evidence",
				"E-journal TXT opens scope and validation controls for the complete multi-book export. Validate the dates and branch/terminal scope; missing original documents or unbalanced entries can block export. The layout is versioned for accountant/reviewer confirmation.",
				button("E-journal TXT")
			),
		]
	),
	"/accounting/general-ledger": guide(
		"general-ledger",
		"General Ledger",
		"Fetch posted activity for an account and inspect its running balance.",
		[
			step(
				"Select the ledger account",
				"Filter ledger includes an Account selector loaded from company accounts. Choose the exact account code/name to inspect. Reload GL accounts refreshes available account options when setup has changed.",
				heading
			),
			step(
				"Define the posting scope",
				"Period, Source module, From, and To constrain posted ledger activity. The date and accounting-period scope affect what opening and movement amounts mean, so use the same scope when comparing with a report.",
				filters
			),
			step(
				"Fetch the ledger",
				"Fetch Ledger applies the selected scope. Beginning Balance, Total Debits, Total Credits, and Ending Balance summarize the fetched result; an empty result means no matching posted activity rather than permission to invent balancing lines.",
				button("Fetch Ledger")
			),
			step(
				"Trace each movement",
				"The ledger table shows dates, source references, account movements, and balances for the chosen account. Inspect the journal/source reference behind an unexpected debit or credit before deciding that a correction is needed.",
				records
			),
			step(
				"Prepare a journal entry when needed",
				"New Journal Entry opens an editor using a posting period, manual source, optional specific source record, and account lines. Provide balanced debit/credit lines with supported descriptions; creating a journal follows its validation and posting workflow.",
				button("New Journal Entry")
			),
			step(
				"Recheck posted effects",
				"A draft journal does not become ledger activity merely because its editor was saved. Confirm the entry's posting state in General Journal, then fetch the ledger again to inspect its effect in the selected period.",
				page
			),
			step(
				"Export the inspected scope",
				"Export CSV downloads the ledger output supported by the current selection. Fetch and inspect the intended account, period, dates, and source filters before exporting so the file matches the review scope.",
				button("Export CSV")
			),
		]
	),
	"/accounting/trial-balance": guide(
		"trial-balance",
		"Trial Balance",
		"Generate and review a saved trial balance from posted journal entries.",
		[
			step(
				"Choose an accounting period",
				"Accounting period selects the period used for a new trial-balance run. Verify its label and state; the generated result uses posted General Journal entries rather than amounts typed into this report page.",
				heading
			),
			step(
				"Generate the saved run",
				"Generate Trial Balance creates a run for the selected period. Wait for success and find the run number in the register. A new generation is a report snapshot, so retain the relevant run reference during review.",
				button("Generate Trial Balance")
			),
			step(
				"Find a run for review",
				"Status filter and Search runs narrow the list of saved generations. Compare period, creation details, debit/credit totals, variance, and status before opening or reviewing a run.",
				records
			),
			step(
				"Inspect account-level amounts",
				"View opens the Trial Balance detail with the saved account balances and totals. Check unexpected balances against General Ledger and the underlying posted journal, using the same accounting period.",
				records
			),
			step(
				"Review only supported figures",
				"Eligible runs offer Review. Check the debit/credit agreement and account coverage before recording the review; a balanced total alone does not prove that each transaction was classified correctly.",
				records
			),
			step(
				"Export the selected run",
				"Use a row's CSV action or Export CSV/Export PDF in detail. The output belongs to that saved run, so confirm its run number and period before sharing it with a reviewer or using it as statement support.",
				records
			),
		]
	),
	"/accounting/financial-statements": guide(
		"financial-statements",
		"Financial Statements",
		"Generate, review, approve, and export statement runs from accounting data.",
		[
			step(
				"Select the statement and period",
				"Statement type and Period define the report to generate. Set a comparison period only when required and distinct from the current period. Confirm posted accounting data and account classifications before producing statements.",
				heading
			),
			step(
				"Generate a statement run",
				"Generate Statement opens the generation editor and Generate statement creates the saved run. Complete the required selection and resolve any validation message; generating a report does not correct the underlying books.",
				button("Generate Statement")
			),
			step(
				"Review saved runs",
				"Statement runs lists the saved generations and their workflow state. Open View on the intended run to inspect the statement layout, account-derived figures, comparative information, and its run identity.",
				records
			),
			step(
				"Investigate a surprising amount",
				"Trace the statement figure to Trial Balance, General Ledger, and posted journals for the same period. Correct the supported source or posting issue and follow the available amendment process instead of treating the statement output as a transaction editor.",
				records
			),
			step(
				"Review and approve the statement",
				"Detail offers Review or Approve only when its state allows. Inspect the report before each action; approved or exported runs are the states eligible for document export on this page.",
				records
			),
			step(
				"Export approved statement evidence",
				"CSV and PDF in detail produce the selected eligible statement run. Verify the statement type, period, comparative scope, run number, and status before sharing the file.",
				records
			),
			step(
				"Use reopen, amendment, and archive deliberately",
				"Reopen and Amend support the saved-run lifecycle when available, and Archive retains the run as archived. Review the original run and reason for change before progressing an action so later reviewers can follow the report history.",
				records
			),
		]
	),
	"/accounting/bir-reports": guide(
		"bir-reports",
		"BIR Reports",
		"Generate supported return sources and saved sales-report evidence.",
		[
			step(
				"Choose the supported return source",
				"Automated return offers 2550Q Quarterly VAT or 2551Q Percentage Tax. Select the correct form and complete Period Start and Period End for the intended quarter; company registration and source validation control what can be generated.",
				heading
			),
			step(
				"Generate from eligible posted sources",
				"Generate Return creates a supported report run from its eligible posted accounting sources. Missing classification or inconsistent source records can block generation; correct the source data rather than substituting an assumed zero.",
				button("Generate Return")
			),
			step(
				"Inspect and review the return run",
				"View and Export controls open a saved tax report and its supported output. Review the totals and source trace before Review, then Finalize when the report is ready. Finalized snapshots protect the saved source context.",
				records
			),
			step(
				"Record actual submission status",
				"Mark Submitted updates an eligible run's internal status. Use it after the actual external filing is completed; it does not send a return to the BIR. Retain the official acknowledgment with your filing records.",
				records
			),
			step(
				"Create a linked 0605 when appropriate",
				"Create payment form opens a Form 0605 linked to an eligible tax report. Its payment classification depends on verified tax-type/ATC mappings and the underlying return; inspect the payable amount and source reference before preparing the document.",
				records
			),
			step(
				"Generate the required sales report",
				"Sales reports has a separate Report type, From/To, branch, terminal, tax treatment, sales status, and beneficiary scope. Generate saved report persists that selected report with a source snapshot rather than only changing the table filter.",
				button("Generate saved report")
			),
			step(
				"Inspect source evidence and export",
				"Open / print loads a saved sales report with its summary, source-record appendix, and source snapshot hash. Use Print or Export PDF after checking its report type and period; the source trace explains which recorded transactions support the totals.",
				records
			),
		]
	),
	"/accounting/billing-collections": guide(
		"billing-collections",
		"Billing & Collections",
		"Create bills, record collections, and follow overdue amounts.",
		[
			step(
				"Use the right billing view",
				"Bills, Collections, and Overdue show different parts of this workspace. The search field follows the selected view so you can locate a bill by number, payee, fund code, payment reference, or receipt as applicable.",
				heading
			),
			step(
				"Create a bill with a clear payee",
				"+ Create Bill opens the billing editor. Enter Payee, Fund Code, Due Date, and Fiscal Year so the obligation is tied to the correct party and reporting context.",
				button("+ Create Bill")
			),
			step(
				"Describe each billed component",
				"Bill Line Items uses description and amount rows. Add Line handles separate billed items and Remove deletes an unused draft line. Review the Billing Document Preview and the summed amount before saving the bill.",
				button("+ Create Bill")
			),
			step(
				"Inspect the saved bill",
				"Use the row menu to view the bill and its current balance, reference, and state, or edit where the saved state allows. The payment reference identifies the bill during collection; preserve it when following up with the payee.",
				records
			),
			step(
				"Record an actual collection",
				"The bill's collection action opens the linked bill, payment reference, outstanding balance, collection date, amount collected, method, and optional receipt number. Save the actual receipt amount and verify the remaining balance afterward.",
				records
			),
			step(
				"Review overdue follow-up",
				"Overdue focuses on bills still requiring collection beyond their due date. Compare due dates, outstanding balances, and prior collections before contacting the payee or changing a bill.",
				tabs
			),
			step(
				"Trace billing and payment evidence",
				"Collections keeps the payment rows separate from the bill's issue details. Follow the bill and receipt references together when reconciling collections; creating a second bill does not record payment on the first.",
				records
			),
		]
	),
	"/accounting/treasury": guide(
		"treasury",
		"Treasury",
		"Maintain bank accounts and trace cash movements and statement imports.",
		[
			step(
				"Read the cash-position dashboard",
				"Dashboard summarizes current bank positions, recent movements, and release watchlist data. Bank Accounts, Transactions, and Release Utilization provide the underlying registers for the same treasury workspace.",
				heading
			),
			step(
				"Register a bank account",
				"Add Bank Account opens the account editor. Enter its code/name, bank, account number, currency, optional cash GL mapping, balances, statement date, and notes. Match the balance basis and mapping to your actual bank and accounting records.",
				button("Add Bank Account")
			),
			step(
				"Review accounts before recording movements",
				"Bank Accounts has search and Active/Inactive filters. Inspect the intended bank account and mapped cash account before recording a transaction or transfer; an inactive or incorrectly mapped account can change what later actions permit.",
				tabs
			),
			step(
				"Record a supported bank movement",
				"Record Transaction asks for bank account, type/date, debit or credit, description, reference, and source document type/number. Use the actual movement and source evidence; confirm which amount side matches the intended bank entry before saving.",
				button("Record Transaction")
			),
			step(
				"Transfer between two active accounts",
				"Record Transfer selects From Account, To Account, date, amount, and reason/reference. It creates linked movement records for the two accounts. Verify both accounts and the amount so the same transfer is not also recorded again as unrelated manual movements.",
				button("Record Transfer")
			),
			step(
				"Import a bank statement CSV",
				"Import Statement requires a registered bank account and the CSV content. Inspect the file and import errors; the import creates statement transaction rows and supported GL matches when references align, so review the result rather than assuming every line matches automatically.",
				button("Import Statement")
			),
			step(
				"Inspect movement reconciliation",
				"Transactions supports account and reconciliation filters. Compare references, dates, amounts, and matched state with the statement evidence. Use the dedicated Reconciliation workspace to resolve unmatched bank/book differences.",
				records
			),
			step(
				"Monitor release utilization separately",
				"Release Utilization has its own search and fiscal-year scope for fund-release monitoring. Review released and utilized amounts together; a release reference in a bank transaction does not by itself prove that every utilization item has been reconciled.",
				tabs
			),
		]
	),
	"/accounting/reconciliation": guide(
		"reconciliation",
		"Reconciliation",
		"Match bank statements with book items and document unresolved differences.",
		[
			step(
				"Open the intended reconciliation session",
				"Sessions lists saved bank-account/period reconciliations. Use search and status filters, then Open the correct session. Matching, Exceptions, Audit Trail, and History show the selected session's related work.",
				heading
			),
			step(
				"Create a session with an exact scope",
				"New Session requests bank account, period, opening balance, statement balance, tolerance, and notes. Set a supported tolerance and use the actual statement figures; the scope establishes what will be compared.",
				button("New Session")
			),
			step(
				"Import statement lines",
				"Import Statement accepts CSV evidence and also supports entry of manual statement rows. Check each date, amount, reference, and description before importing; duplicate or mistyped statement rows can create artificial reconciliation differences.",
				button("Import Statement")
			),
			step(
				"Run matching and inspect the result",
				"Run Auto-Match proposes or creates the supported bank/book matches for the selected session. Review Matching afterward; matching by an amount or reference still needs to be consistent with the actual payment and statement evidence.",
				button("Run Auto-Match")
			),
			step(
				"Resolve unmatched items deliberately",
				"Match selects the corresponding Book Item for an eligible statement item, and Unmatch removes an incorrect association. Use Exceptions to identify an exception type and enter resolution notes that explain the evidence and treatment.",
				records
			),
			step(
				"Validate before closing",
				"Validate & Close checks the session's reconciliation conditions. Review remaining unmatched items, balance differences, and exception resolutions before closing; a failed validation should be resolved from the records rather than hidden with a large tolerance.",
				button("Validate & Close")
			),
			step(
				"Keep changes auditable",
				"Audit Trail and History retain session activity and earlier results. Reopen Session is a deliberate workflow action for a closed session when permitted; inspect the reason for reopening before changing previous matches.",
				tabs
			),
			step(
				"Export the reviewed session",
				"Export CSV downloads the selected session's supported reconciliation output. Check the bank account, period, state, and remaining differences before sharing it as reconciliation evidence.",
				button("Export CSV")
			),
		]
	),
	"/accounting/tax-management": guide(
		"tax-management",
		"Tax Management",
		"Compute supported AP/AR taxes and track review, filing, and payment references.",
		[
			step(
				"Review tax computation records",
				"The Records view lists reference, period, tax type, amounts, and status. Search and status controls separate Draft, For Review, Filed, Paid, Amended, and Archived computations for follow-up.",
				heading
			),
			step(
				"Compute a supported period",
				"Compute Tax opens period, tax type, adjustment, due-date, and notes inputs. This computation uses applicable AP/AR source lines. Payroll tax types are excluded because payroll computation is not supported by this action.",
				button("Compute Tax")
			),
			step(
				"Inspect the computation basis",
				"Review the computed base, rate/amount, adjustment, and resulting due amount against its source period and tax type. Templates and filing-calendar views provide reference information; they do not replace the applicable source evidence.",
				page
			),
			step(
				"Submit the computation for review",
				"Submit advances an eligible draft to For Review; Return moves an eligible review item back to Draft. Confirm the source lines and adjustment basis before changing state.",
				records
			),
			step(
				"Record actual filing and payment references",
				"File and Pay open reference dialogs for the selected computation. Enter the actual filing acknowledgment or payment reference after that external action occurs. These buttons record internal evidence; they do not electronically file or transfer funds.",
				records
			),
			step(
				"Amend through the supported history",
				"Amend creates the supported amendment workflow for an eligible computation and Archive changes eligible completed records to archived. Inspect the original reference and period so an amendment can be traced back to the correct tax computation.",
				records
			),
			step(
				"Export the review register",
				"Export CSV uses the supported export action for tax-computation records. Check the intended reporting scope and retain the external filing/payment evidence alongside the computation reference.",
				button("Export CSV")
			),
		]
	),
	"/accounting/task-manager": guide(
		"task-manager",
		"Task Manager",
		"Assign accounting tasks, track deadlines, and maintain reusable workflow templates.",
		[
			step(
				"Read the task overview",
				"Tasks, In progress, Overdue, and Completed summaries show the saved workload. Tasks and Workflow Templates are separate views; selecting one changes what the register and creation controls manage.",
				heading
			),
			step(
				"Create a clear task",
				"New Task opens the editor. Enter title, category, assigned-to/assigned-by details, priority, start date, deadline, description, related module, and notes so the owner knows the expected output and due date.",
				button("New Task")
			),
			step(
				"Use a template as a starting point",
				"The task editor can apply a saved workflow template to prefill category, priority, and description. Review the resulting task and dates before saving; the template supplies defaults rather than automatically completing the task.",
				button("New Task")
			),
			step(
				"Find work needing attention",
				"Status filters include workload states and deadline-focused views such as Overdue and Due Soon. Search and pagination help narrow assignments; compare the actual deadline and saved task state before following up.",
				records
			),
			step(
				"Progress the task honestly",
				"The row menu offers the next supported status action, Cancel Task, or Mark Blocked depending on state. Edit updates task details. A completed task status is a work-tracking record, not proof that an invoice, journal, or tax filing was posted.",
				records
			),
			step(
				"Keep related records identifiable",
				"Use Related Module and Notes to identify the real accounting page and transaction/report references. View the task preview to verify the assignment and supporting context; retain external evidence for work such as filing or bank reconciliation.",
				records
			),
			step(
				"Maintain reusable templates",
				"Workflow Templates and + New Template manage a template code/name, category, priority, estimated days, and description. Edit or delete the intended template using its row actions; template changes apply when it is next used, not retroactively to existing tasks.",
				page
			),
		]
	),
	"/accounting/bi-analytics": guide(
		"bi-analytics",
		"Business Intelligence & Analytics",
		"Explore company performance and arrange a shared dashboard around the decisions you make.",
		[
			step(
				"Set the dashboard scope",
				"Choose a date preset or custom range, a company branch, and daily, weekly, or monthly grouping. Filters refresh the displayed data without changing the shared widget layout. Dates use Philippine business days.",
				heading
			),
			step(
				"Read metrics with their source",
				"Revenue, expenses, and profit use posted ledger entries, including reversals. Customer collections use receipt dates. Current net receivables and payables use ledger balances through now, independently of the selected transaction period. Missing sources show an explanation instead of a zero.",
				page
			),
			step(
				"Create a useful chart or summary",
				"Company administrators can choose Create widget, enter a title, select a dataset and compatible chart or table, and check a live preview. Add to dashboard saves the shared widget automatically. The widget menu also supports editing, duplication, and removal.",
				page
			),
			step(
				"Arrange the company canvas",
				"Administrators can enable Customize to drag a widget by its handle or resize its corner. The widget menu offers keyboard-accessible Move earlier, Move later, and size actions. Each completed change autosaves; wait for All changes saved before leaving.",
				page
			),
			step(
				"Investigate the underlying records",
				"Click a total or chart bucket to open paginated records and its signed aggregate total. Open source follows the selected reference when your account can access that page. Use Enlarge widget for a closer look and chart legends to toggle series.",
				page
			),
			step(
				"Recover a failed layout save",
				"If saving fails, your draft stays visible. Retry save sends it again, while Discard unsaved changes restores the saved layout. If another administrator has changed the dashboard, reload the latest layout before continuing so neither person's work is silently overwritten.",
				page
			),
			step(
				"Export the current analysis",
				"PDF and XLSX export the saved widgets with the selected filters and a company-scoped audit reference. Check the period and branch first. Current balances are labeled separately from period activity in the exported report.",
				button("PDF")
			),
		]
	),
	"/accounting/audit-trail": guide(
		"audit-trail",
		"Audit Trail",
		"Find company-scoped activity and export traceable audit evidence.",
		[
			step(
				"Read immutable audit activity",
				"The audit register records accounting activity with protected values masked and timestamps in Asia/Manila. It is evidence to inspect; this page does not offer editing of historical event values.",
				heading
			),
			step(
				"Search a transaction or event",
				"Search all audit evidence looks through activity, users, source numbers, or values. Source / reference targets a document reference. Combine the filters to investigate the intended transaction rather than scanning an unrelated period.",
				filters
			),
			step(
				"Narrow who, what, and where",
				"Module, Action, Role, Branch ID, Terminal ID, and From/To filters constrain the company-scoped events. The date fields explicitly use Asia/Manila, so compare them with the same timezone in source evidence.",
				filters
			),
			step(
				"Open the event detail",
				"Details shows the selected event and available evidence, including old/new values subject to masking. Compare the actor, action, timestamp, and source reference together before concluding why a record changed.",
				records
			),
			step(
				"Trace back to the source",
				"Source or Open source follows a source link when one is available. This lets you inspect the current source record alongside the historical event; the event and current record may represent different points in time.",
				records
			),
			step(
				"Export the investigated scope",
				"Print, Save PDF, and Export CSV produce audit evidence with the supported filters and generation context. Verify the filter summary and event count before sharing it, and keep protected fields masked in the resulting evidence.",
				button("Export CSV")
			),
		]
	),
	"/accounting/finance": guide(
		"finance",
		"Finance overview",
		"Choose the finance workspace for the transaction or review task.",
		[
			step(
				"Choose a finance workspace",
				"The finance overview displays only the module cards available to your account. Each Open button navigates to that workspace; this landing page does not itself record a payment or post a journal.",
				heading
			),
			step(
				"Handle supplier obligations",
				"Open Accounts Payable for purchase invoices and payable documents. Supplier invoice recording is separate from applying an outgoing payment, which is available through Payments and the supported AP voucher controls.",
				link("Open Accounts Payable")
			),
			step(
				"Handle customer amounts due",
				"Open Accounts Receivable to review issued sales invoice balances, recorded collections, and aging. Its source links open Invoice, Receipts, and the existing return workflow. Open Billing & Collections for the dedicated bill/payment-reference and overdue-bill workflow.",
				page
			),
			step(
				"Maintain bank movements",
				"Open Treasury for bank accounts, cash positions, transfers, and statement imports. Select the correct bank and source reference for each movement so it can be traced during reconciliation.",
				link("Open Treasury")
			),
			step(
				"Match statements to books",
				"Open Reconciliation for bank-account/period sessions, statement import, matching, exceptions, and validation before closing. Review the matched evidence rather than assuming every imported bank line is already reconciled.",
				link("Open Reconciliation")
			),
			step(
				"Track taxes and supporting records",
				"Open Tax Management for supported computations and filing/payment references. BIR Reports and BIR Forms remain their own accounting pages for return sources and documents; internal status updates do not submit filings externally.",
				link("Open Tax Management")
			),
		]
	),
	"/accounting/bir-forms": guide(
		"bir-forms",
		"BIR Forms directory",
		"Choose the correct form and understand how its data is prepared.",
		[
			step(
				"Choose by form number and purpose",
				"The directory lists the supported BIR forms with their purpose, category, and filing frequency. Verify the form number and applicable taxpayer/transaction type before using Open Form.",
				heading
			),
			step(
				"Find compensation and withholding forms",
				"Compensation uses 1601-C and 1604-C. Expanded withholding uses 0619-E, 1601-EQ, and 1604-E; final withholding uses 0619-F, 1601-FQ, and 1604-F. Their employee/payee and remittance figures require supporting source data.",
				records
			),
			step(
				"Choose quarterly business tax correctly",
				"2550Q prepares quarterly VAT from eligible posted Sales and Purchases Books. 2551Q prepares percentage tax only when the company has the supported Non-VAT registration. Company Profile controls that registration, not the directory category.",
				records
			),
			step(
				"Match the income-tax taxpayer",
				"Individual and non-individual income-tax forms are separate. Personal and spouse identity must be entered for the applicable individual taxpayer; company profile details are not a substitute for personal income, credits, or supporting schedules.",
				records
			),
			step(
				"Use documentary stamp and payment forms deliberately",
				"2000-DST records the applicable documentary-stamp schedule, while 0605 is a payment form. A linked 0605 can be prepared from an eligible return with verified tax-type/ATC mapping; neither action creates external filing acknowledgment.",
				records
			),
			step(
				"Open the form-specific guide",
				"Open Form navigates to that form's saved-record register. Take a tour there explains its actual creation/preparation path, identity data, schedules, validation, draft saving, and PDF output in more detail.",
				records
			),
		]
	),
	"/accounting/time-sheets": guide(
		"time-sheets",
		"Time Sheets",
		"Maintain employee-hour records and their review status.",
		[
			step(
				"Review employee-hour records",
				"The table shows the time-sheet number, employee, pay period, regular/overtime hours, and status. This page currently uses records held in the current view, rather than a persisted time-sheet service. Search and Status narrow those records.",
				heading
			),
			step(
				"Create a time sheet",
				"Create Time Sheets opens Employee, Pay Period, Regular Hours, Overtime Hours, Notes, and Status. Enter the actual reviewed attendance totals; this page does not derive them automatically from clock-in events.",
				button("Create Time Sheets")
			),
			step(
				"Check extracted attendance data",
				"When a time-sheet OCR upload is opened through the supported entry path, extracted employee, period, and hours populate an editable draft. Review them against the uploaded document; recognition output still needs confirmation before saving.",
				page
			),
			step(
				"Save and inspect the record",
				"Save Time Sheets adds or updates a record in the current view. Open View to inspect Time Sheet Details and Review, or Edit to correct the local record. Reloading can reset these changes; retain the actual attendance working paper outside this temporary register.",
				records
			),
			step(
				"Represent approval accurately",
				"Draft, Submitted, Approved, and Rejected are the available review labels for these records. Choose the status that reflects the real review; selecting Approved does not calculate payroll or generate a withholding return.",
				records
			),
			step(
				"Use the hours as payroll support",
				"Compare approved hours and overtime with the separate payroll working papers. Payroll records and BIR compensation returns require their own supported amounts and entries; retain the attendance source behind the saved time sheet.",
				page
			),
		]
	),
	"/accounting/payroll": guide(
		"payroll",
		"Payroll",
		"Record payroll-run summaries and keep approval and posting evidence clear.",
		[
			step(
				"Understand this payroll register",
				"The register displays payroll-run summaries: pay period, employee count, gross payroll, net payroll, and state. Records are held in this current view rather than a persisted payroll service, and the page does not automatically calculate employee-level statutory payroll.",
				heading
			),
			step(
				"Enter a supported payroll run",
				"Create Payroll opens Pay Period, Employees, Gross Payroll, Deductions, Net Payroll, Pay Date, Notes, and Status. Prepare the detailed payroll and deduction schedules before entering these summary figures.",
				button("Create Payroll")
			),
			step(
				"Reconcile payroll amounts",
				"Compare gross payroll, deductions, and net payroll with the approved payroll working papers. Include the basis and relevant references in Notes; the summary fields must not be mistaken for independently calculated statutory deductions.",
				button("Create Payroll")
			),
			step(
				"Save and inspect the run",
				"Save Payroll adds or updates the summary in the current view. View shows Payroll Run, Amounts, and Review, and Edit updates that local summary. Reloading can reset these changes, so retain the approved payroll and deduction working papers separately.",
				records
			),
			step(
				"Keep status and posting distinct",
				"Draft, For Review, Approved, and Posted describe the saved record's status. A Posted label in this summary register does not by itself create or prove a General Journal posting; verify the separate journal and its source evidence.",
				records
			),
			step(
				"Prepare compensation returns from detail",
				"BIR 1601-C and 1604-C require applicable employee compensation, taxes withheld, and remittance information. Their source figures are entered and validated separately; the system does not infer a complete withholding return from this payroll summary alone.",
				page
			),
		]
	),
	"/accounting/schedules": guide(
		"schedules",
		"Schedules",
		"Track supporting accounting schedules, ownership, and reporting deadlines.",
		[
			step(
				"Review saved supporting schedules",
				"The table lists schedule number, type, reporting period, due date, owner, and status. Search and Status help find the supporting schedule needed for a particular close or report.",
				heading
			),
			step(
				"Create a schedule record",
				"Create Schedules opens Schedule Type, Reporting Period, Due Date, Owner, Notes, and Status. Describe the actual supporting output, such as receivable aging or an asset rollforward, and assign a clear owner.",
				button("Create Schedules")
			),
			step(
				"Identify the scope and evidence",
				"Use a consistent period and due date, and put source references or review instructions in Notes. This page tracks the supporting schedule; creating a row does not calculate the underlying receivable, asset, or tax report automatically.",
				button("Create Schedules")
			),
			step(
				"Save and inspect the schedule",
				"Save Schedules persists the entry. View shows Schedule Details and Review, while Edit updates the existing record. Confirm the saved period and owner before assigning another row for the same output.",
				records
			),
			step(
				"Use a status that reflects actual work",
				"Draft, Scheduled, Completed, and Filed are available labels. Update them after the corresponding work is done and its evidence is retained; selecting Filed does not transmit a document to a regulator.",
				records
			),
			step(
				"Relate schedules to final reports",
				"Use the saved schedule reference when reviewing Trial Balance, Financial Statements, or compliance tasks. Confirm that the supporting calculation and the final report use the same period and cutoff.",
				page
			),
		]
	),
	"/accounting/backup-disaster-recovery": guide(
		"backup-disaster-recovery",
		"Backup and Disaster Recovery",
		"Maintain recovery objectives and evidence of backup and restore work.",
		[
			step(
				"Understand the recovery evidence register",
				"This page records backup jobs and restore/disaster-recovery evidence. The table shows job/type, storage target, recovery objectives, start/completion details, and restore result; entering a row does not run a database backup.",
				heading
			),
			step(
				"Record a real backup or drill",
				"Create Backup and DR opens Job No., Backup Type, Storage Target, RPO / RTO, Started, Completed, Restore Result, Notes, and Status. Use the real job identifier and target environment so the entry can be traced to operational evidence.",
				button("Create Backup and DR")
			),
			step(
				"Document recovery objectives precisely",
				"RPO describes the acceptable data-loss window and RTO the recovery-time objective. Record the intended objectives and actual execution times, keeping them distinct from a verified restore result.",
				button("Create Backup and DR")
			),
			step(
				"Retain actual completion and restore evidence",
				"Use Completed and Restore Result only for work that has occurred, with a reference to verification or restore-test evidence in Notes. A successful backup job is not the same as a tested successful restoration.",
				button("Create Backup and DR")
			),
			step(
				"Save and review the record",
				"Save Backup and DR persists the entry. View shows Backup Job and Execution Evidence, and Edit updates the saved details. Search and Status distinguish Scheduled, Completed, Failed, and Reviewed work.",
				records
			),
			step(
				"Follow up failures and scheduled work",
				"Use the job reference in Task Manager or operational follow-up when a backup fails or a restore test is still pending. The register is recovery evidence; it is separate from browser offline snapshots and their local sync queue.",
				page
			),
		]
	),
}

type BookGuideConfig = {
	slug: string
	title: string
	party: string
	scope: string
	detail: string
	boundary: string
}

const bookGuides: BookGuideConfig[] = [
	{
		slug: "sales-book-journal",
		title: "Sales Book Journal",
		party: "customer",
		scope:
			"This register shows the sales-book source records with customer identity, sales-invoice/reference numbers, tax treatment, gross amount, VATable amount, and output VAT.",
		detail:
			"Review customer TIN/name/address, invoice number, and transaction date against the original sales document. VATable, tax-exempt, and zero-rated amounts describe different classifications; missing classification can block a supported quarterly VAT preparation.",
		boundary:
			"Quarterly VAT preparation uses eligible posted Sales and Purchases Book sources. Collections and disbursements are excluded from that VAT source sum to avoid counting the same invoice again.",
	},
	{
		slug: "purchases-book-journal",
		title: "Purchases Book Journal",
		party: "vendor",
		scope:
			"This register shows purchase-book source records with vendor identity, invoice/reference numbers, tax treatment, gross purchases, VATable amount, and input VAT.",
		detail:
			"Review vendor TIN/name/address, invoice/reference number, and transaction date against the supplier invoice. Check the purchase's tax treatment and input VAT evidence before using it in quarterly return preparation.",
		boundary:
			"Quarterly VAT preparation uses eligible posted Purchases and Sales Book sources. A payment against a supplier invoice is a settlement event and is excluded from that VAT source sum to avoid counting the purchase twice.",
	},
	{
		slug: "cash-receipts-journal",
		title: "Cash Receipts Journal",
		party: "customer",
		scope:
			"This register reviews cash-receipts source records, including customer/source references, gross receipts, VAT-exclusive sales, and output VAT according to the looseleaf layout.",
		detail:
			"Compare the recorded receipt date, customer, invoice/reference, gross amount, and tax treatment with the actual collection evidence. A collection and its original sales invoice are separate references that should remain linked during review.",
		boundary:
			"Use Receipts to record customer collections against charge invoices. Quarterly VAT source preparation uses Sales and Purchases Books and excludes receipt/disbursement amounts to prevent double counting invoices.",
	},
	{
		slug: "cash-disbursements-journal",
		title: "Cash Disbursements Journal",
		party: "vendor",
		scope:
			"This register reviews cash-disbursement source records, including vendor/source references, gross amounts, VAT-exclusive purchases, and input VAT in the looseleaf layout.",
		detail:
			"Compare each payment date, vendor identity, reference, amount, and classification with the bank/payment evidence and the original supplier invoice. A disbursement should not be confused with a second purchase invoice.",
		boundary:
			"Use Payments for supplier settlement against an invoice. Quarterly VAT source preparation uses Purchases and Sales Books and excludes disbursement/receipt amounts so invoice VAT is not counted twice.",
	},
]

for (const book of bookGuides) {
	staticGuides[`/accounting/${book.slug}`] = guide(
		book.slug,
		book.title,
		"Review source references, classifications, and looseleaf book evidence.",
		[
			step("Understand this book's source scope", book.scope, heading),
			step(
				"Filter the book cutoff",
				"Search, Tax Treatment, Date From, and Date To narrow the source records. Check the applied dates and treatment before comparing the count, gross amount, VATable amount, and VAT summaries with another report.",
				filters
			),
			step("Inspect the original supporting document", book.detail, records),
			step(
				"Add a source document deliberately",
				`New Source Document opens the source editor for this book. Enter document date, ${book.party} identity/TIN/address, invoice/reference, description, tax treatment, and gross amount. Use an actual supporting document and avoid re-entering an already represented source.`,
				button("New Source Document")
			),
			step(
				"Save or correct the supported source",
				"Add Source Document saves a new entry; Edit and Save Changes update an editable source. Available row actions depend on whether the record is managed here or comes from a protected source workflow. Follow a validation message back to the originating record when an action is blocked.",
				records
			),
			step("Keep book and settlement relationships clear", book.boundary, records),
			step(
				"Validate a complete e-journal export",
				"E-journal TXT opens period and branch/terminal controls for the complete multi-book export. Validate sources before downloading; missing original documents or unbalanced GL entries can block it. The versioned draft layout still needs the intended accountant/reviewer confirmation.",
				button("E-journal TXT")
			),
		]
	)
}

// Redirected routes use the destination's real controls and instructions.
for (const [alias, destination] of [
	["branch-setup", "company-profile"],
	["users-roles", "user-management"],
	["accounting-engine", "general-journal"],
] as const) {
	staticGuides[`/accounting/${alias}`] = {
		...staticGuides[`/accounting/${destination}`]!,
		id: `accounting-${alias}`,
	}
}

type BirGuideDetails = {
	launch?: string
	preparation: string
	personal?: boolean
	steps: [PageTourStep, PageTourStep, PageTourStep]
}

const birDetails: Record<BirFormSlug, BirGuideDetails> = {
	"0605": {
		launch: "Manual 0605 payment",
		preparation:
			"Manual 0605 payment opens a payment draft. A linked return can also open this page from BIR Reports; check whether Source shows a return reference or Manual payment so you know how the amount and classification were prepared.",
		steps: [
			step(
				"Identify the payment obligation",
				"In the editor, confirm the filing period/year, return or payment type, ATC, tax-type code, and applicable due-date details. Form 0605 is a payment document, so determine the actual obligation before entering an amount."
			),
			step(
				"Keep linked return amounts traceable",
				"A report-linked payment uses an eligible saved return and verified payment mappings. Inspect that report's period and payable amount; missing or incompatible tax-type/ATC mapping should be corrected in Tax Configuration rather than guessed in a payment code."
			),
			step(
				"Review payment and penalty components",
				"Check the basic payment, surcharge, interest, compromise, and computed total. Use supported payment evidence and the applicable details of payment; preparing the PDF does not transfer funds or confirm that the underlying return was filed."
			),
		],
	},
	"0619-e": {
		preparation:
			"Create BIR Form 0619-E opens the monthly expanded-withholding remittance editor. Set the actual month/year and amendment details. Company identity can be prefilled, while the withholding and remittance amounts require your supporting records.",
		steps: [
			step(
				"Enter the actual expanded-withholding remittance",
				"Part II asks for Amount of Remittance and Amount Remitted from Previously Filed Form. Use the actual monthly expanded-withholding working paper and prior filing evidence; this form does not derive a complete EWT schedule automatically from all supplier payments."
			),
			step(
				"Check net remittance and penalties",
				"Net Amount of Remittance, Total Penalties, and Total Amount of Remittance are derived from the entered amounts. Verify surcharge, interest, and compromise separately and resolve an inconsistent or negative result against the source evidence."
			),
			step(
				"Keep payment references aligned",
				"Part III distinguishes cash/bank debit memo, check, tax debit memo, and other payment details. Enter the actual bank/agency, number, date, and amount for the method used, and retain that evidence for quarterly EWT reconciliation."
			),
		],
	},
	"0619-f": {
		preparation:
			"Create BIR Form 0619-F opens the monthly final-withholding remittance editor. Confirm the month/year and amendment answers. Registered company identity is a starting point, while actual FWT remittance figures remain supported manual inputs.",
		steps: [
			step(
				"Use final-withholding source amounts",
				"Enter the monthly Amount of Remittance from the final-withholding working paper. Previously remitted amounts must refer to the appropriate previously filed form; expanded withholding belongs in 0619-E instead."
			),
			step(
				"Reconcile the resulting remittance",
				"Check the net remittance, surcharge, interest, compromise, and resulting total. Read-only totals summarize the entered components; they cannot determine the correct withholding classification or source amount from an unsupported assumption."
			),
			step(
				"Document the actual payment method",
				"Complete the applicable cash/bank debit memo, check, tax debit memo, or other payment reference fields. Match the number, date, and amount to real evidence and retain it for the related quarterly final-withholding return."
			),
		],
	},
	"1601-c": {
		preparation:
			"Create BIR Form 1601-C opens the monthly compensation-withholding return. Set the actual month/year, amendment details, and withholding answers. Company identity may be prefilled; employee compensation and taxes withheld are not inferred from payroll summary records.",
		steps: [
			step(
				"Reconcile compensation components",
				"Part II uses total compensation and non-taxable components such as minimum wage, qualifying benefits, contributions, and other specified amounts. Compare them with the detailed payroll working paper so the computed taxable/net-taxable compensation is supported."
			),
			step(
				"Verify actual tax withheld and remittance",
				"Enter taxes actually withheld, applicable remittances, and penalties from the payroll/remittance evidence. The form's computed totals do not independently calculate each employee's payroll withholding liability."
			),
			step(
				"Support prior-period adjustments",
				"Part IV Schedule I identifies adjustment periods and compares tax that should be due with tax paid. Complete only applicable supported rows, review the resulting adjustment total, and keep Part III payment references aligned with actual remittance evidence."
			),
		],
	},
	"1601-eq": {
		preparation:
			"Create BIR Form 1601-EQ opens the quarterly expanded-withholding return. Check year, quarter, amendment details, and withholding-agent information. Prepare the detailed EWT working paper and first/second-month remittance references before editing the computation.",
		steps: [
			step(
				"Complete each withholding row",
				"Part II uses ATC, Tax Base, Tax Rate, and Tax Withheld rows. A populated row needs consistent classification and supported amounts; compare the declared tax withheld with the base/rate calculation and applicable rounding."
			),
			step(
				"Reconcile monthly and prior remittances",
				"First Month Remittance, Second Month Remittance, Previously Filed Return Remittance, Previous Quarter Over-remittance, and Other Payments feed Total Remittances Made. Enter each eligible credit once and compare Tax Still Due / Over-remittance with the quarterly working paper."
			),
			step(
				"Check disposition and payment details",
				"If the computation shows an over-remittance, choose the supported disposition in its section. Review surcharge, interest, compromise, final amount, and Part III payment references; selecting a disposition is not proof of an external refund or credit approval."
			),
		],
	},
	"1601-fq": {
		preparation:
			"Create BIR Form 1601-FQ opens the quarterly final-withholding return. Confirm year/quarter and the Taxes Withheld and Tax Treaty Payees answers. Actual regular-rate and treaty-rate transactions require supporting withholding records.",
		steps: [
			step(
				"Validate regular-rate rows",
				"Part II regular rows contain ATC, tax base, tax rate, and tax withheld. Enter complete supported rows; the declared withholding must agree with the base/rate result and the return's withholding answer."
			),
			step(
				"Complete treaty-rate information",
				"Part IV Schedule 1 records treaty/country, ATC, nature of income, income amount, and rate for treaty rows. Populated treaty rows require Tax Treaty Payees = Yes, and positive total regular-plus-treaty withholding requires Taxes Withheld = Yes."
			),
			step(
				"Reconcile the quarter's payments",
				"Total Taxes Withheld combines regular and treaty amounts. First/second-month and previously filed remittances reduce the amount still due, with penalties added where applicable. Verify Part III payment references against actual FWT remittance evidence."
			),
		],
	},
	"1604-c": {
		preparation:
			"Create BIR Form 1604-C opens the annual compensation information return. Confirm the reporting year and amendment details. Gather the year's detailed compensation working paper, year-end adjustments, and monthly 1601-C remittance evidence.",
		steps: [
			step(
				"Check year-end adjustment answers",
				"The Year-end Adjustment Information section contains the annual adjustment and employee-related answers. Complete them from the actual payroll reconciliation rather than assuming the summary Payroll register supplies all required annual information."
			),
			step(
				"Reconcile monthly 1601-C remittances",
				"Part II Summary of Remittances and its continuation have month-specific reference and amount rows. Match each remittance to the appropriate year and month and verify bank/payment references instead of adding the same remittance in multiple rows."
			),
			step(
				"Review annual totals against support",
				"Compare the derived annual remittance totals with the monthly returns and year-end payroll records. This editor supports the displayed return and schedules; required employee evidence or alphalist submission still needs its own complete source and filing process."
			),
		],
	},
	"1604-e": {
		preparation:
			"Create BIR Form 1604-E opens the annual expanded-withholding information return. Set the correct year and amendment answer, then prepare remittance references and the complete expanded-withholding payee records for that year.",
		steps: [
			step(
				"Reconcile annual remittance schedules",
				"The remittance schedules summarize the applicable EWT returns and remittances. Match dates, references, and amounts to the saved monthly/quarterly evidence rather than treating each payment reference as a new withholding transaction."
			),
			step(
				"Identify expanded-withholding payees",
				"Part III Schedule 3 contains expanded-withholding payee rows. Enter supported payee identity/TIN, income classification, amounts, and withholding details requested by the row so the annual information agrees with the detailed EWT working paper."
			),
			step(
				"Keep exempt payees distinguishable",
				"Schedule 4 separately records other payees exempt from withholding tax. Use the applicable exemption context and supported payee amounts; an exempt-payee row should not silently replace a taxable payee or conceal missing withholding evidence."
			),
		],
	},
	"1604-f": {
		preparation:
			"Create BIR Form 1604-F opens the annual final-withholding information return. Confirm the year and amendment details. Prepare supporting final-withholding return/remittance references, payee records, and fringe-benefit or exempt-payee evidence where applicable.",
		steps: [
			step(
				"Reconcile the applicable quarterly schedules",
				"Part II has separate summaries for BIR 1601-FQ, 1602Q, and 1603Q. Populate only the applicable schedule rows from actual return/payment evidence; the editor does not automatically create unsupported source return records."
			),
			step(
				"Complete final-withholding payee information",
				"Part III Schedule 4 records final-withholding tax payees and Schedule 5 employees given fringe benefits. Keep their identity/TIN, classification, income, and withholding information consistent with the detailed annual working paper."
			),
			step(
				"Check exempt-payee and annual totals",
				"Schedule 6 records other payees exempt from withholding tax. Keep those rows distinct from taxable payees and inspect the annual summaries against the quarterly evidence before treating the information return as complete."
			),
		],
	},
	"1700": {
		personal: true,
		preparation:
			"Create BIR Form 1700 opens the annual compensation-income return for an individual. Confirm the year, ATC, taxpayer type, amendment answer, and applicable joint/separate filing details. This return uses personal taxpayer information.",
		steps: [
			step(
				"Reconcile employer compensation evidence",
				"Part VI Schedule 1 records gross compensation income and tax withheld. Use the individual's actual employer certificates/working papers and the supported taxpayer or spouse allocation; company sales totals are not a replacement for these figures."
			),
			step(
				"Use the applicable compensation calculation",
				"Part V separates the graduated-rate and NRANETB flat-rate sections. Complete the applicable taxable/non-taxable compensation components and other income descriptions from the supporting personal records, then inspect the derived tax amounts."
			),
			step(
				"Support tax credits and payments",
				"Part V.C records tax credits/payments and Part III summarizes total payable. Enter supported withheld tax, prior payments, and other credits once, and match payment-detail references to actual evidence before preparing the final PDF."
			),
		],
	},
	"1701": {
		personal: true,
		preparation:
			"Create BIR Form 1701 opens the annual return for the applicable individual, estate, or trust. Confirm the year, taxpayer/filing details, amendment selections, and the relevant income/rate method before entering the supporting schedules.",
		steps: [
			step(
				"Separate compensation and business income",
				"Part V includes gross compensation/tax withheld, taxable compensation, and business/professional income sections for the applicable tax method. Keep taxpayer and spouse amounts in their intended fields and reconcile them to the detailed personal working papers."
			),
			step(
				"Support deductions and carryovers",
				"Ordinary and special itemized deductions and net operating loss carryover have separate schedules. Complete only applicable supported amounts and review the reconciliation of net income per books rather than assuming every book expense is automatically an allowable tax deduction."
			),
			step(
				"Review tax relief, credits, and payable",
				"Summary of Income Tax Due, Tax Credits / Payments, Tax Relief Availment, and Total Tax Payable combine the supported schedules. Check credits against certificates/prior payments and review overpayment disposition and actual payment evidence where applicable."
			),
		],
	},
	"1701-ms": {
		personal: true,
		preparation:
			"Create BIR Form 1701-MS opens the main and supplemental annual income-tax return. Confirm the return year/month, amendment/short-period answers, ATC, and joint/separate filing status. Use the displayed August 2024 template and its supported fields.",
		steps: [
			step(
				"Reconcile compensation and business sections",
				"Part IV separates Taxable Compensation Income, Graduated / Special / Preferential / Exempt Business Income, and the 8% income-tax section. Use the applicable method and keep the taxpayer/spouse or regime amounts aligned with their supporting working papers."
			),
			step(
				"Review credits and tax relief",
				"Part V Tax Credits / Payments and Part VI Tax Relief Availment require actual supporting amounts and basis. Check the applicable credit and relief details rather than assuming they follow automatically from the company profile or books."
			),
			step(
				"Confirm payable and overpayment choices",
				"Part II summarizes Total Income Tax Payable. Review the supporting schedules, penalties where applicable, and the selected refund/credit/carryover disposition. Complete the declaration and actual payment references after the amounts agree with the working paper."
			),
		],
	},
	"1701a": {
		personal: true,
		preparation:
			"Create BIR Form 1701A opens the annual business/professional-income return for the applicable individual. Confirm year/month, amendment and short-period details, taxpayer type, filing status, and the selected graduated or 8% method.",
		steps: [
			step(
				"Use the applicable income-tax method",
				"Part IV.A and IV.B separate the graduated and 8% computations. Enter the applicable sales/receipts, income, and deduction components from the individual's business working papers; selecting a rate method does not establish legal eligibility by itself."
			),
			step(
				"Keep spouse information and amounts distinct",
				"Part V holds spouse background details and the spouse's applicable rate method. Use actual personal/spouse information and the correct filing allocation, with no automatic substitution of company identity or company-wide sales totals."
			),
			step(
				"Reconcile credits and aggregate payable",
				"Part IV.C contains tax credits/payments, while Part II shows the taxpayer/spouse and aggregate payable/overpayment. Enter supported credits once and review the selected overpayment disposition and Part III payment references."
			),
		],
	},
	"1701q": {
		personal: true,
		preparation:
			"Create BIR Form 1701Q opens the quarterly return for the applicable individual, estate, or trust. Confirm reporting year/quarter, amendment details, taxpayer and spouse information, and the selected tax method before entering amounts.",
		steps: [
			step(
				"Use the supported quarterly computation",
				"Part V.A Graduated Income Tax Rate and Part V.B 8% Income Tax Rate contain different inputs. Reconcile current/cumulative income components to the relevant personal working paper and complete only the applicable method."
			),
			step(
				"Reconcile prior credits and payments",
				"Part V.C records Tax Credits / Payments, and Part V.D holds penalties. Match quarterly/prior payment and withholding evidence to the appropriate period so the same credit is not subtracted more than once."
			),
			step(
				"Review total tax payable",
				"Part III summarizes the applicable taxpayer/spouse amounts and resulting tax payable. Check it against the completed calculation and credit sections, then use Part IV for actual payment evidence and the authorized representative details where applicable."
			),
		],
	},
	"1702q": {
		preparation:
			"Create BIR Form 1702Q opens the quarterly return for a non-individual taxpayer. Set calendar/fiscal period, year-end month/year, quarter, ATC, amendment details, deduction method, and relief/treaty answers from the supported company tax working paper.",
		steps: [
			step(
				"Separate exempt, special, and regular income",
				"Part IV Schedule 1 covers exempt/special-rate information and Schedule 2 regular/normal-rate computation. Allocate income and deductions to their applicable schedule; company registration prefill does not supply complete corporate income-tax figures."
			),
			step(
				"Check minimum tax and tax credits",
				"Schedule 3 contains Minimum Corporate Income Tax and Schedule 4 Tax Credits / Payments. Use applicable supported amounts and prior-period evidence and review the resulting payable against the quarterly tax computation."
			),
			step(
				"Complete the corporate declaration",
				"Part II shows Total Tax Payable, followed by declaration, president/principal-officer and treasurer details, attachment count, and Part III payment fields. Enter actual authorized signatories and payment references rather than relying on default text."
			),
		],
	},
	"1702-ex": {
		preparation:
			"Create BIR Form 1702-EX opens the annual return for the applicable exempt non-individual taxpayer. Confirm the year-end/calendar-fiscal information, ATC, amendment/short-period answers, and actual exemption eligibility before completing the form.",
		steps: [
			step(
				"Document the exemption basis",
				"Background Information includes Legal Basis of Tax Exemption and tax-relief effectivity dates. Use the actual registration or authority and applicable dates; an exempt template selection is not evidence that every income item is exempt."
			),
			step(
				"Reconcile income, deductions, and relief",
				"Computation of Tax, Tax Relief Availment, ordinary/special deductions, and Reconciliation of Net Income are separate sections. Fill them from the supported annual tax working papers and keep relief calculations distinct from book income."
			),
			step(
				"Review credits and total payable",
				"Check credits, payments, penalties where applicable, and Part II Total Tax Payable. An exempt taxpayer return can still require complete schedules and payment information; do not assume that selecting the form proves a zero amount."
			),
		],
	},
	"1702-rt": {
		preparation:
			"Create BIR Form 1702-RT opens the annual non-individual return for the regular-rate case. Confirm the accounting year-end, period type, ATC, amendment/short-period information, and supporting annual income-tax working paper.",
		steps: [
			step(
				"Reconcile the annual tax computation",
				"Part IV Computation of Tax combines the applicable income and deduction inputs. Review the tax base/rate and computed amount against the supported corporate tax computation rather than assuming a company profile can determine them."
			),
			step(
				"Support deductions, losses, and minimum tax",
				"Part VI contains ordinary deductions, special deductions, net operating loss carryover, Minimum Corporate Income Tax, and net-income reconciliation schedules. Complete applicable rows with supporting periods and amounts and review the relationships between schedules."
			),
			step(
				"Confirm credits and payable",
				"Review tax relief where applicable, credits/payments, penalties, and Part II Total Tax Payable. Corporate declaration/signatory and payment-reference fields require actual authorized details before final document use."
			),
		],
	},
	"1702-mx": {
		preparation:
			"Create BIR Form 1702-MX opens the annual return for a non-individual taxpayer with applicable mixed tax regimes. Confirm the year-end, period type, ATC, and return answers, and prepare the regime-by-regime annual working paper.",
		steps: [
			step(
				"Keep each tax regime separate",
				"Schedule 1 records Basis of Tax Relief and Schedule 2 computes Income Tax per Tax Regime. Allocate income, deductions, and the applicable rate to the intended exempt, special/preferential, or regular regime instead of combining all activity under one assumed rate."
			),
			step(
				"Support credits and deductions",
				"Schedule 3 Tax Credits and Payments, Schedule 4 Tax Relief, and the ordinary/special deduction and loss/carryover schedules need source evidence. Verify that amounts are allocated once to the correct regime and period."
			),
			step(
				"Reconcile minimum tax and net income",
				"The Minimum Corporate Income Tax and Reconciliation of Net Income schedules support the resulting payable/overpayment. Inspect Part II totals and the full PDF across pages, including larger regime amounts, before using the final document."
			),
		],
	},
	"2000-dst": {
		preparation:
			"Create BIR Form 2000-DST opens the monthly documentary-stamp declaration/return. Confirm the month/year, amendment details, taxpayer identity, other-party information, and mode of affixture for the actual dutiable documents.",
		steps: [
			step(
				"Classify each dutiable transaction",
				"Schedule 1 Taxes Due for the Month contains ATC, tax base, tax rate, and tax due rows. Use the actual document/instrument and supported DST treatment; this form does not determine the legal classification from a generic invoice description."
			),
			step(
				"Reconcile stamp payments and purchases",
				"Schedule 2 Constructive Affixture and Schedule 3 DST Payments and Purchases use dates, receipt/reference numbers, and amounts. Enter each applicable payment once, and complete Schedule 4 Loose Documentary Stamps when supported by the transaction evidence."
			),
			step(
				"Check monthly payable and payment evidence",
				"Part II Computation of Payable summarizes taxes due, supported credits/payments, and penalties where applicable. Compare the total with the schedules and enter actual Part III payment and declaration/signatory details."
			),
		],
	},
	"2550q": {
		launch: "Generate from posted books",
		preparation:
			"Select the 2550Q Return period and review View book totals, then use Generate from posted books. A successful generation saves a Generated draft and leaves you on the register; use the row's Open action to inspect its editor. If prefilled details need correction, the editor opens for review before saving. For a locked period, View saved return opens the saved snapshot directly without overwriting it.",
		steps: [
			step(
				"Inspect eligible posted VAT sources",
				"The source calculation uses posted Sales and Purchases Book records with valid tax classification. Output VAT, Input VAT, VAT before adjustments, and source count are shown under View book totals. Receipt and disbursement settlements are excluded to avoid double counting."
			),
			step(
				"Review the return adjustments and schedules",
				"The editor separates Sales and Output Tax, Allowable Input Tax, Current Transactions, Input Tax Adjustments, and supporting capital-goods, exempt-sales, withheld-VAT, and advance-payment schedules. Supply only supported adjustments that the posted-book source does not already include."
			),
			step(
				"Respect source verification and locked returns",
				"Source verification checks the linked report, company, period, and source version before saving or downloading. Correct a failed source check rather than bypassing it. Reviewed, finalized, filed, or voided return snapshots are read-only, and live book totals can differ after later postings."
			),
		],
	},
	"2551q": {
		preparation:
			"Select the 2551Q Return period and Create BIR Form 2551Q. Creation and editing require the supported Non-VAT company registration; VAT or unconfigured companies show a registration explanation while saved returns remain available for reference.",
		steps: [
			step(
				"Check registration and posted-source scope",
				"Company Profile holds the VAT/Non-VAT setting. The supported preparation uses eligible posted business-tax sources for the selected quarter. A VAT-registered company should use its VAT return path; changing a schedule rate alone does not change registration eligibility."
			),
			step(
				"Validate the percentage-tax schedule",
				"Schedule 1 contains ATC, taxable amount, tax rate, and tax due rows. Review each populated row and the computed schedule total against the selected period and actual source classification, then inspect credits, adjustments, and penalties in Total Tax Payable."
			),
			step(
				"Refresh supported drafts deliberately",
				"Refresh from posted books is offered for an eligible selected draft/generated record. Recheck the source and adjustments after refreshing. Reviewed/finalized/filed returns and records unavailable under current registration are read-only; source verification also protects save/download."
			),
		],
	},
}

const birGuides: Record<string, PageTourDefinition> = {}

for (const form of BIR_FORM_CATALOG) {
	const details = birDetails[form.slug]
	const launch = button(details.launch ?? `Create BIR Form ${form.formNo}`)
	const identity = details.personal
		? "Enter the applicable individual's TIN, name, RDO, registered address, ZIP, contact, and other personal background fields. Complete spouse information only where applicable. These forms intentionally do not substitute the company or spouse identity from the company profile."
		: "Review the registered taxpayer/withholding-agent name, TIN, RDO, address, ZIP, phone, and email fields shown in this form. Applicable company identity can be prefilled from Company Profile; verify it before use, because prefill does not establish the correctness of the return's income, withholding, or payment figures."
	birGuides[`/accounting/bir-forms/${form.slug}`] = guide(
		`bir-${form.slug}`,
		`BIR Form ${form.formNo}`,
		`${form.shortTitle}: preparation, supporting data, draft saving, and fixed-PDF review.`,
		[
			step(
				"Confirm the form and reporting purpose",
				`${form.description} This page uses the ${form.revision} template and lists saved ${form.formNo} records. Check its ${form.frequency.toLowerCase()} reporting context and whether the taxpayer/transaction belongs in this form before preparing a draft.`,
				heading
			),
			step("Start the correct return preparation", details.preparation, launch),
			step(
				details.personal
					? "Enter the actual personal taxpayer identity"
					: "Verify the registered taxpayer identity",
				identity,
				launch
			),
			...details.steps.map(item => ({ ...item, target: launch })),
			step(
				"Complete the authorized declaration",
				"The editor includes the applicable declaration/signatory fields and, where shown, payment and attachment details. Use the actual authorized names, TINs, references, and dates. A typed name or prepared PDF does not create a signature, payment, or external filing acknowledgment.",
				launch
			),
			step(
				"Validate and inspect the fixed PDF",
				"Correct the editor's highlighted validation messages and any PDF-preview error. Use the PDF preview and Fullscreen to inspect the entered overlay on the supplied form: check taxpayer identity, period, amount placement, schedule pages, and totals before downloading.",
				launch
			),
			step(
				"Save the draft separately from downloading",
				"Save Draft persists an eligible editable return and refreshes the saved-record list. Fill & Download PDF validates the form and creates the filled document; Download Blank PDF supplies the original template. Downloading alone is not a saved draft or a BIR submission.",
				launch
			),
			step(
				"Reopen and trace the saved return",
				"Use Search and Status to find the saved form, then open the form from its row to inspect it. Confirm taxpayer, period, total, source where shown, and workflow state. A locked record remains available for review without allowing its protected snapshot to be overwritten.",
				records
			),
		]
	)
}

export const ACCOUNTING_TOURS: Record<string, PageTourDefinition> = {
	...staticGuides,
	...birGuides,
}
