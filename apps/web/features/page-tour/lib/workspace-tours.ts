import { newReportConfigs } from "@/features/gam/config/new-report-config"

import type { PageTourDefinition, TourTarget } from "./tour-types"

type GuideStep = [title: string, content: string, target?: TourTarget, bullets?: string[]]

const heading: TourTarget = { kind: "heading" }
const content: TourTarget = { kind: "content" }
const records: TourTarget = { kind: "records" }
const filters: TourTarget = { kind: "filters" }
const tabs: TourTarget = { kind: "tabs" }
const button = (name: string): TourTarget => ({ kind: "button", name })
const section = (name: string): TourTarget => ({ kind: "heading", name })
const field = (name: string): TourTarget => ({ kind: "field", name })

function guide(
	path: string,
	title: string,
	description: string,
	steps: GuideStep[]
): PageTourDefinition {
	return {
		id: path.slice(1).replaceAll("/", "-"),
		title,
		description,
		steps: steps.map(([stepTitle, stepContent, target = content, bullets], index) => ({
			id: `${path.slice(1).replaceAll("/", "-")}-${index + 1}`,
			title: stepTitle,
			content: stepContent,
			target,
			...(bullets ? { bullets } : {}),
		})),
	}
}

// Each route describes its actual screen, including reference-only and unfinished pages.
// These definitions never open forms, submit records, or change approval states.
export const WORKSPACE_TOURS: Record<string, PageTourDefinition> = {}

function add(path: string, title: string, description: string, steps: GuideStep[]) {
	WORKSPACE_TOURS[path] = guide(path, title, description, steps)
}

const reportSpecifics: Record<string, { before: string; inspect: string; verify: string }> = {
	"pr": {
		before:
			"Only End User accounts can create a Purchase Request. Prepare the released APP budget reference, requesting office, fund cluster, source, and type. The released and remaining budget figures help you check that the request has funding.",
		inspect:
			"In Basic Info, select Released APP Budget and complete Project Title, Purpose, Entity Name, and Office/Section. Add catalog or manual items with description, quantity, and unit cost.",
		verify:
			"Check the live PURCHASE REQUEST preview, item totals, and remaining released budget. Requested By comes from your identity; Approved By is supplied when Supply approves the request.",
	},
	"ris": {
		before:
			"Have the originating purchase request, requesting office, and required items ready. Check available inventory batches before requesting or issuing stock.",
		inspect:
			"The request editor captures document details, requesting and approving signatories, and stock lines. Compare requisitioned quantities with available stock and the issue quantities.",
		verify:
			"Review the Automated Picking Plan: FIFO selects older batches, LIFO newer batches, and FEFO earlier expiry dates. Supply sets actual issued quantities in Approve RIS before Confirm Approve.",
	},
	"stock-card": {
		before:
			"Choose an existing inventory item and gather the receipt or issue source document, transaction date, warehouse, and quantity evidence.",
		inspect:
			"Linked Inventory Item fills the item name. Complete Warehouse, Receipt Qty, Issue Qty, Balance Qty, Reference Doc, and Transaction Date from the underlying movement.",
		verify:
			"Compare receipt and issue quantities with the stated balance and source record. This editor records your entered ledger figures; verify them against inventory before submitting.",
	},
	"property-card": {
		before:
			"Have the PPE inventory item, entity, fund cluster, and PAR or other movement reference ready. Keep the accountable office or officer for each movement.",
		inspect:
			"Choose Linked Inventory Item to populate Description and the PPE classification. Add dated lines for Reference / PAR No., receipt quantity, issue/transfer/disposal quantity, office/officer, balance, and amount.",
		verify:
			"Read the property-card preview chronologically. Verify movement quantities, remaining balances, responsible office/officer, and the corresponding source references before saving.",
	},
	"iar": {
		before:
			"Have the originating PR, PO, supplier, delivered quantities, and receiving dates ready. Separate rejected items and document their condition.",
		inspect:
			"Select Purchase Request Reference and check PO Number, Supplier, Delivery Date, and Date Received. Review Received Qty, Rejected Qty, cost, batch, and expiry information for each delivered line.",
		verify:
			"Approval and posting to inventory are separate actions. For an approved IAR, review categories and quantities in Post to Inventory; the confirmation identifies existing inventory that will be increased.",
	},
	"rsmi": {
		before:
			"Gather the RIS issuances for the reporting period, entity, fund cluster, responsibility center, and stock codes. Reconcile quantities and costs with the issue records.",
		inspect:
			"Create RSMI opens the report editor. Complete the report header and supply/property custodian and accounting signatories, then add issuance and recapitulation details.",
		verify:
			"Check Quantity Issued, Unit Cost, Amount, recapitulation totals, and UACS Object Code in the preview. Keep RIS and responsibility-center references aligned with the underlying issues.",
	},
	"wmr": {
		before:
			"Identify the waste material and supporting disposal or end-user request. Use the Pending End User Requests For WMR queue when an issued-item request is already waiting.",
		inspect:
			"Enter Name of School Storage, report date, item, quantity, description, and any Record of Sales or Official Receipt details. Create Report in the pending queue starts a report for that request.",
		verify:
			"Compare the waste description, quantities, sale date, receipt reference, and amount with the physical material and supporting documents. Review the report preview and signatory details.",
	},
	"spc": {
		before:
			"Identify the semi-expendable inventory item and source receipt, transfer, issue, or disposal. Keep the accountable office/officer and fund cluster available.",
		inspect:
			"In Report Info, select Linked Inventory Item and confirm Entity Name, Fund Cluster, and property description. Entry Details captures dates, references, receipt costs, movements, balances, and remarks.",
		verify:
			"Verify the selected property's number, receipt quantity and value, movement quantity, responsible office/officer, and balance in the SEMI-EXPENDABLE PROPERTY CARD preview.",
	},
	"splc": {
		before:
			"Have the semi-expendable stock item, UACS Object Code, source transactions, impairment evidence, and repair history ready.",
		inspect:
			"Select Linked Inventory Item, then confirm Entity Name, Fund Cluster, Description, UACS Object Code, and Repair History. Add dated receipt, issue/transfer/adjustment, impairment, adjusted-cost, and repair entries.",
		verify:
			"Check each reference, quantity, unit and total cost, accumulated impairment, adjusted cost, and repair amount in the ledger preview. Keep supporting impairment and repair records with the source documentation.",
	},
	"ppelc": {
		before:
			"Have the PPE inventory item, useful life, depreciation rate, source movements, accumulated depreciation/impairment, and repair evidence ready.",
		inspect:
			"Select Linked Inventory Item and verify the PPE description and ledger header. Add dated references, quantities and receipt costs, accumulated depreciation and impairment, adjustments, adjusted cost, and repairs.",
		verify:
			"Check useful life and rate against the approved asset policy. Compare entered accumulated depreciation and adjusted cost with the asset schedule; the ledger editor is not a substitute for that reconciliation.",
	},
	"regspi": {
		before:
			"Prepare the semi-expendable property identity, entity, fund cluster, sheet number, and issue/return references for the registry period.",
		inspect:
			"Use Basic Info for the registry header and Entries for dated references, IIC / RRSP No., property number, useful life, and issued, returned, reissued, and disposed quantities with office/officer details.",
		verify:
			"Review the movement sequence and balance. Match returned quantities to RRSP and issued/reissued quantities to their custodial documents, then confirm amounts and remarks.",
	},
	"itr": {
		before:
			"Confirm both accountable parties and the supporting transfer authority. Identify each inventory item and its ICS reference and current condition.",
		inspect:
			"Complete Entity Name, Fund Cluster, From and To Accountable Officer / Agency / Fund Cluster, date, and Transfer Type. Add acquisition date, item number, ICS number/date, description, amount, and condition.",
		verify:
			"Check from/to accountability, transfer type, item identities, costs, and condition in the ITR preview. A saved report should describe the authorized physical transfer accurately.",
	},
	"rrsp": {
		before:
			"Verify that the semi-expendable property has actually been returned. Have the original ICS, end user, returning and receiving officials, and receipt dates available.",
		inspect:
			"Use Basic Info for Entity Name, Report Date, Returned By, Date Returned, Received By, and Date Received. Items records description, quantity, ICS No., End User, and Remarks.",
		verify:
			"Check the actual item count and condition, both parties, and dates in the RRSP preview. Leave RRSP No. blank if you want the form to generate its number on save.",
	},
	"rspi": {
		before:
			"Gather the semi-expendable issuances, ICS references, responsibility centers, property numbers, quantities, and unit costs for the report.",
		inspect:
			"Basic Info captures Entity Name, Fund Cluster, Serial No., report date, and Certified by / Posted by signatories. Line Items includes ICS No., RC Code, property number, description, unit, quantity, and cost.",
		verify:
			"Amount is calculated for each issuance line from quantity and unit cost. Compare the preview with the original ICS documents and confirm the certification date before saving.",
	},
	"rpcsp": {
		before:
			"Select the semi-expendable items requiring physical count. The Pending from Issued Items queue links existing inspection work to the report.",
		inspect:
			"Complete Basic Info and the accountable-officer/signatory details. Line Items compares Balance per Card Qty with On Hand per Card Qty, including unit value and shortage/overage quantity and value.",
		verify:
			"Use actual physical counts and explain differences in Remarks. When an Inspection Decision is required, choose Still Active or For Disposal according to the inspection finding.",
	},
	"rpcppe": {
		before:
			"Identify the PPE property numbers and the accountable officer, property-card quantities, unit values, and physical-count evidence. Review Pending from Issued Items for linked inspections.",
		inspect:
			"Complete Entity Name, Fund Cluster, Type of PPE, accountable officer, designation, and date of assumption. Add Qty per Property Card, Qty per Physical Count, unit value, and shortage/overage figures.",
		verify:
			"Check inventory committee, agency, and COA signatories and explain count differences. A linked inspection may require a Still Active or For Disposal decision before its workflow can progress.",
	},
	"rpci": {
		before:
			"Have the inventory stock codes, book quantities, physical counts, unit values, count date, and accountable-officer details ready.",
		inspect:
			"In Basic Info set Type of Inventory, As at Date, officer and signatories. Inventory Lines captures Stock No., unit, Unit Value, Balance Per Card, On Hand Per Count, Shortage/Overage, and Remarks.",
		verify:
			"Compare each counted quantity with the card balance and document the shortage or overage. Keep the same count date and inventory category throughout the report.",
	},
	"rlsddsp": {
		before:
			"Gather the semi-expendable property's ICS, number, acquisition cost, incident facts, accountable-officer details, and police information when applicable.",
		inspect:
			"General Info captures identification and police reporting. Property captures Lost, Stolen, Damaged, or Destroyed status, description, cost, and circumstances; Certification captures officer, supervisor, ID, and notarial details.",
		verify:
			"Check property identity, incident and police dates, circumstances, sworn date, and notarial references against evidence. Do not replace legal certification or missing incident facts with assumed values.",
	},
	"iirusp": {
		before:
			"Identify unserviceable semi-expendable property and the accountable officer. The Pending Disposal from Issued Items queue contains items already directed to disposal after inspection.",
		inspect:
			"Complete Basic Info, inspection/disposal details, appraised value, and sales receipt information. Inventory Items includes acquisition date, property number, quantity, cost, accumulated depreciation and impairment, and remarks.",
		verify:
			"Total Cost and Carrying Amount are displayed automatically from the item figures. Check the underlying quantities, cost, depreciation, impairment, selected disposal method, and proceeds before saving.",
	},
}

const referenceReportCodes = ["par", "ics", "ptr", "iirup", "rlsddp"] as const
for (const code of referenceReportCodes) {
	const config = newReportConfigs[code]
	const visibleFields = config.fields.slice(0, 4).map(item => item.label)
	add(
		`/reports/${code}`,
		config.title,
		"Understand this report reference screen and its displayed sample records.",
		[
			["Purpose of this report", config.description, heading],
			[
				"Recognize the current screen",
				"This page is a report reference view. Its Sample Records come from the configured examples; it does not offer a Create, Save, approval, or filing action.",
				content,
			],
			[
				"Find an example",
				`Use Search ${config.reportCode} records to match a reference or a displayed value. The search filters examples on this page.`,
				filters,
			],
			[
				"Review the visible fields",
				`The register shows Reference, ${visibleFields.join(", ")}, Status, and Updated. Use these to understand the report's identifying information.`,
				records,
			],
			[
				"Understand status filtering",
				"All, Draft, Submitted, Approved, Closed, Returned, and Cancelled limit the displayed examples. Selecting a status does not approve or change a document.",
				button("All"),
			],
			[
				"Read the report context",
				`User Story explains the intended responsibility. Regulatory Basis identifies the prescribed form: ${config.regulatoryBasis}`,
				section("Regulatory Basis"),
			],
			[
				"Use the relevant operational record",
				"Use the permitted inventory, property, or issued-item workspace for actual operational changes. This reference screen does not create custody movements or replace a signed source document.",
				{ kind: "navigation" },
			],
		]
	)
}

const configurableReportCodes = [
	"stock-card",
	"property-card",
	"splc",
	"ppelc",
	"spc",
	"wmr",
	"iar",
] as const
for (const code of configurableReportCodes) {
	const config = newReportConfigs[code]
	const specifics = reportSpecifics[code]!
	add(
		`/reports/${code}`,
		config.title,
		"Prepare, review, and maintain this report using its actual document fields.",
		[
			["What this record controls", config.description, heading],
			["Prepare the source information", specifics.before, content],
			[
				"Find an existing document",
				"Use Search records and the status selector to locate a document before adding another. Review its reference, identifying fields, and status in the register.",
				filters,
			],
			["Complete the document", specifics.inspect, content],
			["Reconcile the preview", specifics.verify, content],
			[
				"Choose the correct save action",
				"Save Draft retains work for completion. The main Create and Submit or Save and Submit action saves the document as submitted after required-field checks; submission is separate from approval.",
				content,
			],
			[
				"Review saved work",
				"Use the row Actions menu to View the saved document or Edit it when allowed. Check the returned reference and status, and use only the review actions available for your role and document state.",
				records,
			],
		]
	)
}

for (const code of [
	"pr",
	"ris",
	"rsmi",
	"regspi",
	"itr",
	"rrsp",
	"rspi",
	"rpcsp",
	"rpcppe",
	"rpci",
	"rlsddsp",
	"iirusp",
] as const) {
	const config = newReportConfigs[code]
	const specifics = reportSpecifics[code]!
	add(
		`/reports/${code}`,
		config.title,
		"A guided explanation of the source requirements, editor, preview, and saved document.",
		[
			["What this report is for", config.description, heading],
			["Before starting", specifics.before, content],
			[
				"Check existing records",
				"Use the page's search and status controls to find the document, check its reference and current state, and avoid preparing a duplicate.",
				filters,
			],
			["Enter the report details", specifics.inspect, content],
			["Verify the figures and evidence", specifics.verify, content],
			[
				"Save deliberately",
				code === "pr"
					? "Review all editor tabs and the live PURCHASE REQUEST preview. Create Purchase Request saves a Draft; it does not submit that PR for approval. Only the End User can edit a Draft and use its row Submit action."
					: "Review all editor tabs and the live document preview. Use the available draft or submit action only when its details are ready; correct validation messages and wait for the save confirmation.",
				content,
			],
			[
				"Follow the saved document",
				code === "pr"
					? "Locate the saved PR and review its Draft status. End User uses Submit from that row's Actions menu; Supply can Approve a Submitted PR after its confirmation step. View is available to recheck the saved document before review."
					: "Locate the saved reference in the register. Row Actions provide the operations allowed for its current state; View lets you recheck the document before any later edit or approval.",
				records,
			],
			...(code === "pr"
				? [
						[
							"Check linked financial effects",
							"Creating a PR also creates a linked expenditure against the selected fund release and automatically advances that expenditure through For Review, Approved, and Released. Inspect the linked finance and budget records after saving; those expenditure states are separate from the PR's own Draft and approval state.",
							records,
						] satisfies GuideStep,
					]
				: []),
			...(code === "ris" || code === "rsmi"
				? [
						[
							"Keep the report output",
							`Use the available Download PDF${code === "rsmi" ? " or Excel export" : ""} for the selected saved report. Recheck dates, items, amounts, and signatories in the output.`,
							records,
						] satisfies GuideStep,
					]
				: []),
		]
	)
}

add(
	"/reports/compile-reports",
	"Compile Reports",
	"Check required-report completeness and manage a versioned report package.",
	[
		[
			"Choose a reporting package",
			"Compile Reports assembles the report package for a period and fund cluster; it is separate from creating each source report.",
			heading,
		],
		[
			"Check period and fund cluster",
			"Select the package period and the appropriate Regular Agency Fund, Trust Fund, or Special Account. The completeness matrix must describe the same reporting scope.",
			filters,
		],
		[
			"Read the completeness matrix",
			"For each required report, compare Required, Status, and Last Updated. Missing, Draft, or Submitted is different from Approved; review Missing approvals before advancing.",
			section("Report Completeness Matrix"),
		],
		[
			"Create the package draft",
			"Create Package opens a package-name and scope form. Check the compiled preview and required-report approval count, then use Create Package Draft to save the package version.",
			button("Create Package"),
		],
		[
			"Review package versions",
			"Compiled Packages lists the saved package, version/checksum, trail, and available actions. Preserve the version and checksum when reconciling an exported or reviewed package.",
			records,
		],
		[
			"Progress through review",
			"Send Review, Approve, and Submit are distinct package actions. Use the action allowed for the package state and resolve missing source-report approvals before final submission.",
			section("Compiled Packages"),
		],
		[
			"Verify completeness after changes",
			"After a source report changes, recheck the matrix and package version. A package name or successful draft save alone does not establish that all required reports are approved.",
			content,
		],
	]
)

add(
	"/account",
	"Your account",
	"Maintain your photo, signature, password, and sign-in protection.",
	[
		[
			"Check your account identity",
			"Profile Overview shows your name, role, and address. Core profile details are read-only here; confirm you are using the intended account before updating security or signature settings.",
			section("Profile Overview"),
		],
		[
			"Update the profile photo",
			"Tap the photo or use the Avatar uploader to choose, replace, or remove the image. Save Avatar applies the selected change; inspect the profile overview afterwards.",
			button("Save Avatar"),
		],
		[
			"Prepare your signature",
			"E-Signature supports drawing or uploading a clean signature. Preview the result and use Save Signature so forms and approvals can use the intended saved signature.",
			button("Save Signature"),
		],
		[
			"Understand two-factor sign-in",
			"The Two-Factor Authentication section shows Enabled or Disabled. Enable 2FA sends an email verification code; enter the six-digit code and choose Verify & Enable to complete setup.",
			section("Two-Factor Authentication"),
		],
		[
			"Change a password",
			"Enter Current Password, New Password, and Confirm Password, then use Update Password. Resolve validation feedback and use a matching new password and confirmation.",
			button("Update Password"),
		],
		[
			"Confirm sensitive changes",
			"Disabling 2FA asks for your current password. A required password-update notice should be resolved here; wait for the successful update message before leaving the page.",
			content,
		],
		[
			"Keep personal changes separate",
			"Account settings apply to your user identity. Company registration, tax settings, and role assignments are maintained in their own permitted modules.",
			{ kind: "navigation" },
		],
	]
)

for (const path of ["/dashboard"]) {
	add(
		path,
		"Your workspace dashboard",
		"Understand the summary and work queues available to your signed-in role.",
		[
			[
				"A dashboard for your role",
				"The dashboard adapts to your account role. Accounting, supply, end-user, inspection, and administrator accounts can see different summaries and available pages.",
				heading,
			],
			[
				"Read the visible summaries",
				"Check the labels and period on each summary before comparing values. Accounting sales summaries use posted company transactions; operational views summarize their own queues and inventory signals.",
				content,
			],
			[
				"Review trends in context",
				"Charts describe the time window printed beside them, such as the last six months of posted sales and collections. Empty charts can mean there are no qualifying records in that window.",
				content,
			],
			[
				"Identify the next record to inspect",
				"Review the visible Recent Sales, Outstanding, queue, reminder, or action sections. Match a reference and current state before opening the relevant module.",
				content,
			],
			[
				"Open a permitted module",
				"Use an available action card, Quick Open, or sidebar entry to continue in the underlying workspace. Dashboard totals do not by themselves submit, reconcile, or approve documents.",
				{ kind: "navigation" },
			],
			[
				"Distinguish summaries from source records",
				"For a discrepancy, review the original transaction, stock movement, or approval queue. Dates, status, role, and company scope can affect what appears here.",
				content,
			],
			[
				"Tour the next page",
				"Take a tour is available again on each destination page. Its steps explain that page's actual fields, document requirements, and save or review controls.",
				content,
			],
		]
	)
}

add(
	"/settings",
	"Settings",
	"Maintain system configuration, reference entries, and integration connectors.",
	[
		[
			"Choose the permitted settings area",
			"Settings shows System Configuration and Integration Capabilities according to your capabilities. Review the relevant tab before changing shared setup.",
			tabs,
		],
		[
			"Maintain system configuration",
			"Enter Config key, Config group, Label, Config value, and Description. Find an existing key with Search config entries before creating a duplicate; use its row Edit action for corrections.",
			tabs,
		],
		[
			"Maintain reference entries",
			"Reference data uses Table name, Entry code, Entry label, Sort order, and an active flag. Filter by table and search existing entries so codes stay consistent for downstream forms.",
			field("Search reference entries"),
		],
		[
			"Configure a connector",
			"Integration Capabilities captures System name, endpoint, authentication type, and whether the connector is active. Use an approved endpoint and review the saved connector before a connection test.",
			tabs,
		],
		[
			"Test and inspect integration results",
			"Test Connection is available from a connector's row actions. Review the log's direction, status code, latency, called-at time, and summary to understand the result.",
			records,
		],
		[
			"Save and verify",
			"Use the form's save action and wait for confirmation. Reset clears the current editor; Deactivate changes an existing active reference or connector and should reflect an intentional setup decision.",
			content,
		],
		[
			"Trace a setup issue",
			"Use Search logs and the integration filter to locate the relevant request. Keep the connector identity and timestamp when investigating a failed call.",
			field("Search logs"),
		],
	]
)

add("/help", "Help", "Find the guidance currently available in the workspace.", [
	[
		"Help workspace",
		"This page is the entry for support resources and operational guidance.",
		heading,
	],
	[
		"Current page content",
		"The Help page currently contains its heading and description. It does not yet include a support ticket form, knowledge-base search, or downloadable manual.",
		content,
	],
	[
		"Learn the page you are using",
		"Open an allowed module and use Take a tour there for contextual instructions about its controls and records.",
		{ kind: "navigation" },
	],
	[
		"Describe a record issue clearly",
		"When requesting help, retain the page name, record reference, selected period or filters, and exact validation message. This helps distinguish missing data from a blocked action.",
		content,
	],
	[
		"Check your working context",
		"Confirm the signed-in account and selected company before reporting unexpected records or access. Available pages and actions depend on your role.",
		content,
	],
	[
		"Check connectivity",
		"Use the header connection indicator to inspect online status and any available offline information. A cached view can differ from newly loaded server data.",
		{ kind: "connection" },
	],
])

for (const path of ["/privacy", "/compliance"]) {
	const name = path === "/privacy" ? "Privacy" : "Compliance"
	add(path, name, "Understand the current availability of this section.", [
		[
			`${name} section`,
			"This screen currently displays Coming Soon and Under Development. It has no completed policy document or compliance submission form.",
			heading,
		],
		[
			"Recognize the current state",
			"The message describes a section still being built. It does not establish privacy terms, regulatory approval, or completion of your organization's compliance requirements.",
			content,
		],
		[
			"Keep authoritative records",
			"Use the organization's approved policies and source records for current requirements. This placeholder is not a signed policy acknowledgement or filing receipt.",
			content,
		],
		[
			"Continue operational work",
			"Use a permitted sidebar module for existing accounting, records, inventory, or approval functions, then use that page's tour for instructions.",
			{ kind: "navigation" },
		],
		[
			"Understand the visible links",
			"Back to Home opens the site's home page. Sign In opens the login page; neither link submits a policy response or changes a record.",
			{ kind: "link", name: "Back to Home" },
		],
		[
			"Return when the section is available",
			"There is currently nothing to save or complete on this screen. Continue in the workspace that holds the records relevant to your task.",
			content,
		],
	])
}

type RecordGuide = {
	path: string
	title: string
	purpose: string
	before: string
	find: string
	start: string
	entry: string
	check: string
	finish: string
	follow: string
}
function recordGuide(config: RecordGuide) {
	add(config.path, config.title, config.purpose, [
		["What this page controls", config.purpose, heading],
		["Prepare supporting information", config.before, content],
		["Find the right record", config.find, filters],
		["Start or inspect the document", config.entry, button(config.start)],
		["Check the details", config.check, content],
		["Save or confirm intentionally", config.finish, content],
		["Follow the record afterwards", config.follow, records],
	])
}

const operationalGuides: RecordGuide[] = [
	{
		path: "/enduser/request-item",
		title: "Requisition",
		purpose: "Request items and monitor supply approval and issuance.",
		before:
			"Prepare your department, requester name, item description, required quantity, required date, and purpose.",
		find: "Use Search requests and the status tabs. Requested Qty and Issued Qty are different; a submitted request has not necessarily been issued.",
		start: "Create Requisition",
		entry:
			"Create Requisition opens a form for Department, Requested by, Item description, Quantity, required date, and Purpose, with the requisition preview alongside.",
		check:
			"Compare the item, quantity, dates, and department with your actual requirement. Make sure Purpose explains why the supplies are needed.",
		finish:
			"Submit Requisition saves the request as Submitted. Wait for the request to appear; Supply performs the later approval and issuance steps.",
		follow:
			"Track Draft, Submitted, Approved, Issued, or Cancelled in the register. A Locked entry is not editable through this page's actions.",
	},
	{
		path: "/supply/inventory-item",
		title: "Inventory Item",
		purpose:
			"Manage serialized stock, batches, available/issued units, and physical counts in this browser's local storage. This screen does not save these collections to a central inventory database.",
		before:
			"Prepare the item identity, UOM, category, fund cluster, warehouse, costs, initial quantity, and batch/lot details. Semi-Expendable and PPE also need accountability details.",
		find: "Choose Available or Issued, then search code, description, or office and use category, stock, and lifecycle filters. Rows represent individual serialized units and their barcode, batch, and status.",
		start: "Register Item",
		entry:
			"Register Item can import an IAR item or accept manual details. Add at least one batch, with quantities matching Initial Quantity; review manufacture/expiry dates and the picking criterion.",
		check:
			"Verify warehouse, fund, unit cost, category, accountable officer, office assignment, and ICS/PAR reference when applicable. Inspect batch totals and the preview before registration.",
		finish:
			"Register Item and Update Item save this browser's local item and unit collections. Record Physical Count saves a local counted quantity; Reconcile separately applies its local stock difference. These changes do not establish a central database stock balance.",
		follow:
			"Use unit and batch views to check locally saved barcodes and quantities. Audit Trails and Issued Items Tracker read related browser-local collections. This data is not guaranteed across devices or browser-data clearing.",
	},
	{
		path: "/supply/batch-expiry-monitoring",
		title: "Batch & Expiry Monitoring",
		purpose: "Track batch quantities and expiry and inspect issuance lot allocation.",
		before:
			"Prepare item code/name, category, batch number, warehouse, manufacturing date, expiry date when applicable, and on-hand quantity.",
		find: "Search by lot, item, or warehouse and inspect Total Lots, Near Expiry, Expired Lots, and Total On-Hand. Compare the batch-level dates rather than relying only on a product description.",
		start: "Create Batch Record",
		entry:
			"Create Batch Record opens item, batch, date, and quantity fields with a BATCH RECEIPT preview. Select the correct Supplies, Semi-Expendable, or PPE category and warehouse.",
		check:
			"The preview's status is derived from the expiry date. Check the actual dates and on-hand quantity; near-expiry and expired stock require different handling.",
		finish:
			"Use Create Batch after checking the preview. Recording a batch is different from an issue transaction; normal issuance must follow its expiry and allocation controls.",
		follow:
			"Review Batch Registry and Issuance Audit Trail for picked lots, requested/issued/short quantities, and any blocked expired lots.",
	},
]
for (const config of operationalGuides) recordGuide(config)

add(
	"/enduser/my-items",
	"My Issued Items",
	"Inspect your issued inventory and submit supported Supply requests.",
	[
		[
			"Understand your assigned items",
			"This page shows the issued items associated with your signed-in department-user identity, including their RIS, barcodes, batches, and workflow status.",
			heading,
		],
		[
			"Find the issued unit",
			"Use search and the status and expiry filters to identify the correct item. Match the RIS and barcode when several units have the same description.",
			filters,
		],
		[
			"Review full details",
			"View opens Issued Item Details with quantity, issuer, issue time, status, barcode, and batch allocations. Check Action Guidance for what is allowed next.",
			records,
		],
		[
			"Choose an available request",
			"The available row actions depend on the item category, assignment, and workflow stage. Choose the request that reflects the physical return, loss, damage, or other supported action you need.",
			records,
		],
		[
			"Provide an accurate reason",
			"The request dialog requires Reason / Note and a confirmation that it is accurate. Describe the actual condition or event and check the affected item before submitting.",
			content,
		],
		[
			"Submit for Supply processing",
			"Submit Request sends the request for the next Supply action. It does not itself confirm physical receiving or complete the inspection/disposal process.",
			content,
		],
		[
			"Follow a return in transit",
			"Use Delivery Tracking for a return's In Transit and Received details. Supply records physical receipt separately.",
			{ kind: "navigation" },
		],
	]
)

for (const role of ["supply"] as const) {
	const isSupply = role === "supply"
	add(
		`/${role}/delivery-tracking`,
		isSupply ? "Return Delivery Tracking" : "Delivery Tracking",
		"Track an issued-item return from request to physical receipt.",
		[
			[
				"Understand the return queue",
				isSupply
					? "Supply uses this register to inspect end-user returns in transit and record physical receiving."
					: "This register shows your item returns while in transit and after Supply records receipt.",
				heading,
			],
			[
				"Find a return",
				"Search the return reference, RIS, stock number, description, or requester/barcode as available. Use the status filter to compare In Transit and Received work.",
				filters,
			],
			[
				"Match the returned item",
				"Check Return Ref, item, quantity, request time, and current status. Use the RIS and batch references to distinguish similar items.",
				records,
			],
			[
				"Inspect return details",
				"View opens Return Delivery Details with the requested quantity, source RIS, stock number, allocated batches, and any receiving details already recorded.",
				records,
			],
			[
				isSupply ? "Confirm physical receiving" : "Understand receiving status",
				isSupply
					? "Receive opens a confirmation form. Check condition and quantity, enter Receiving Remarks, and tick the physical-receipt confirmation only after inspecting the returned item."
					: "Waiting for Supply receiving means physical receipt has not been confirmed in this workflow. A submitted return request is different from a received item.",
				content,
			],
			[
				isSupply ? "Complete the receiving action" : "Review completed receiving",
				isSupply
					? "Receive Item completes the return delivery and marks it received. Recheck the resulting status and the recorded receiving details."
					: "After Supply receives the return, inspect Received Details to verify the recipient, date, and note. Keep the return reference for any discrepancy.",
				content,
			],
			[
				"Keep tracking and custody aligned",
				"Compare the return with its issued-item record and batch allocation. This delivery record documents the handoff and should match the actual physical movement.",
				records,
			],
		]
	)
}

add(
	"/supply/issued-items",
	"Issued Items Tracker",
	"Review issued units, accountable assignments, and pending end-user requests.",
	[
		[
			"Understand issuance tracking",
			"This register joins issued stock with requester details, barcodes, allocated batches, status, and end-user workflow requests.",
			heading,
		],
		[
			"Find an issued item",
			"Search RIS, requester, stock number, description, or barcode, and use the status controls. Match the unit or batch before acting.",
			filters,
		],
		[
			"Inspect the full issuance",
			"View opens Issued Record Details. Compare issued quantity, issue time/officer, category, unit, batch allocations, barcode, and workflow stage.",
			records,
		],
		[
			"Assign accountability when required",
			"Semi-Expendable and PPE items require an accountable assignment before end-user actions. Use the available assignment action and provide the accountable assignee and assignment note.",
			records,
		],
		[
			"Confirm the assignment",
			"Review the selected item and assignee, tick the accuracy confirmation, then Save Assignment. Recheck the saved accountable identity before asking the end user to proceed.",
			content,
		],
		[
			"Review end-user requests",
			"End User Request shows a pending request or No pending request. Follow only the available workflow action for the item's current state and category.",
			records,
		],
		[
			"Continue the correct downstream process",
			"Use the linked inspection, return, loss/damage, or disposal report when offered. A tracker status alone is not a completed physical count, receipt, or disposal certificate.",
			content,
		],
	]
)

add(
	"/supply/audit-trails",
	"Supply Audit Trails",
	"Trace inventory receipts, issues, and stock adjustments.",
	[
		[
			"Read the movement trail",
			"This page shows inventory movements with source documents and before/after stock quantities.",
			heading,
		],
		[
			"Search by evidence",
			"Search item, document, or user to locate a movement. Check the receipt, issue, or adjustment indicator appropriate to the event.",
			filters,
		],
		[
			"Check movement identity",
			"Compare Date, Item, Document, Qty, Before, After, and Entered By. A repeated description may belong to a different stock item or source document.",
			records,
		],
		[
			"Review the details",
			"View opens Movement Details with the complete movement, source document, stock change, actor, and remarks.",
			records,
		],
		[
			"Reconcile the quantity change",
			"Compare the signed movement quantity with the before and after balances, then check the corresponding receipt, issue, or physical-count adjustment.",
			records,
		],
		[
			"Correct through the source",
			"The trail is for review. Investigate inconsistencies in the originating document or authorized inventory process; this page has no direct stock-edit action.",
			content,
		],
		[
			"Keep references for review",
			"Record the source document, time, item, and user when explaining a discrepancy so the physical and electronic movement can be compared.",
			content,
		],
	]
)

add(
	"/supply/depreciation",
	"Inventory Depreciation",
	"Inspect persisted straight-line depreciation for inventory batches.",
	[
		[
			"Understand the calculation scope",
			"This view covers Semi-Expendable and PPE inventory batches with an acquisition date and estimated useful life. Ordinary supplies are outside this depreciation view.",
			heading,
		],
		[
			"Review the displayed policy",
			"The page states the straight-line formula: acquisition cost minus residual value, divided by useful-life months. Its displayed residual default applies when no separate residual value is supplied.",
			content,
		],
		[
			"Find a batch",
			"Search item, stock number, or batch and use All Categories, Semi-Expendable, or PPE. Match the batch acquisition details before comparing book values.",
			filters,
		],
		[
			"Compare the financial figures",
			"Review Acquisition Cost, Monthly Rate, Accumulated Depreciation, Book Value, Depreciation %, Remaining Life, and Status. Check the source acquisition date and useful life when a figure is unexpected.",
			records,
		],
		[
			"Read the schedule",
			"Schedule expands the period-by-period monthly amount, accumulated depreciation, and notes for the batch. Compare the latest schedule entry with the current summary.",
			records,
		],
		[
			"Inspect persistence and run evidence",
			"The page calculates and persists inventory depreciation as it loads; Loading or Syncing to DB signals that work is still in progress. Review Run Date and Posted By in the available trail.",
			content,
		],
		[
			"Correct the underlying inputs",
			"For a wrong acquisition date, cost, residual, or useful life, review the authorized source inventory record. This table is a calculation and history view, not a direct amount editor.",
			content,
		],
	]
)

for (const path of ["/shared/suppliers-directory"]) {
	recordGuide({
		path,
		title: "Suppliers Directory",
		purpose:
			"Maintain supplier identities, registration references, contact details, and accreditation status.",
		before:
			"Prepare the supplier's legal name, TIN, PhilGEPS registration, address, contact person/number, email, category, and intended status.",
		find: "Search name, TIN, PhilGEPS, or email and inspect existing Supplier, Contact, Category, and Status details. Avoid duplicating the same supplier under a spelling variation.",
		start: "Add Supplier",
		entry:
			"Add Supplier opens the supplier editor. Complete Supplier Name and the relevant registration, contact, category, and notes fields.",
		check:
			"Verify the registration numbers and contact details against supplier documents. Active, Inactive, and Blacklisted describe different supplier states; choose the supported status deliberately.",
		finish:
			"Save the supplier and wait for the result. Use row Edit to update an existing record. Delete Supplier asks for confirmation and removes the selected entry.",
		follow:
			"Search the saved supplier again and review its identity and status. Referenced procurement records should continue to identify the actual vendor selected for the order.",
	})
}

add(
	"/superadmin/approval-sequence",
	"Approval Sequence",
	"Configure document approval steps, assignments, and routing requirements.",
	[
		[
			"Understand approval routing",
			"This Super Administrator page defines approval sequences for supported document types. It configures who reviews a document; it does not approve the document itself.",
			heading,
		],
		[
			"Choose the document type",
			"Select Document Type and enter the workflow Name and optional Description. Review Existing Workflows for that document before adding a second configuration.",
			content,
		],
		[
			"Assign each step",
			"Add Step creates a routing row. Choose Assignee Role and Designation, then set Min Approvals and SLA (hrs) according to the actual approval policy.",
			button("Add Step"),
		],
		[
			"Set decision rules",
			"Required, Return, and Reject flags describe the allowed step behavior. Review the ordered rows and remove only unintended steps.",
			records,
		],
		[
			"Save the complete sequence",
			"Save Sequence persists the configured workflow. Confirm document type, ordered assignees, required approvals, and decision flags before saving.",
			button("Save Sequence"),
		],
		[
			"Review activation",
			"Existing Workflows shows each document's sequence and active state. Activate is a separate action for choosing the intended routing configuration.",
			section("Existing Workflows"),
		],
		[
			"Validate the intended routing",
			"After saving or activating, recheck the workflow rows and active state. Existing document approvals and current queues must still be inspected through their source workspace.",
			content,
		],
	]
)

add(
	"/superadmin/audit-trails",
	"System Audit Trails",
	"Search system events and inspect the recorded actor, module, and change details.",
	[
		[
			"Understand the system trail",
			"This register records activity across GAM workspaces, including event time, actor, action, module, collection, and description.",
			heading,
		],
		[
			"Narrow the review",
			"Search actor, action, module, or description and use All Modules and All Actions filters to isolate the event. Check that filters do not exclude the period or module you need.",
			filters,
		],
		[
			"Read the summary counts",
			"Total Logs, Upsert Actions, Delete Actions, and Other Actions describe the loaded audit scope. Upsert activity can include an insert or update and should be checked in the actual event.",
			content,
		],
		[
			"Inspect an event",
			"Use row View to open Audit Log Details and compare Timestamp, Actor, Action, Module, Collection, and Description with the source record.",
			records,
		],
		[
			"Refresh and paginate",
			"Refresh retrieves current events. Use the page and page-size controls to inspect further results; the visible page is only part of the available trail.",
			button("Refresh"),
		],
		[
			"Trace the originating action",
			"Use the event's module, collection, reference, and timestamp to identify the source document or setup change. The trail provides evidence rather than an editor for that document.",
			content,
		],
		[
			"Retain a precise review reference",
			"When escalating an inconsistency, include the actor, time, action, module, and source reference. Do not infer business approval merely from an Upsert event.",
			content,
		],
	]
)
