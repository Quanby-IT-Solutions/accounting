import { FINANCE_MODULES } from "@/features/finance-core/finance-config"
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
	"/reports",
	"Reports",
	"The report entry route opens the first report workspace permitted for your role.",
	[
		[
			"Role-aware report entry",
			"Reports directs you to a report page your role can access, starting with operational forms such as PR, RIS, or IAR.",
			heading,
		],
		[
			"Identify the report",
			"Read the destination's report name and description before preparing data. Each form serves a different request, receiving, issuance, inventory, or property purpose.",
			heading,
		],
		[
			"Prepare supporting records",
			"Use the source request, supplier document, stock movement, or physical-count evidence appropriate to the destination form.",
			content,
		],
		[
			"Check existing references",
			"Review the destination register and filters before creating work. Match the document number, reporting period, and status.",
			records,
		],
		[
			"Follow the destination tour",
			"Start Take a tour again after arriving at the report page to see its specific fields, validations, preview, and available save actions.",
			content,
		],
		[
			"Use permitted report pages",
			"The sidebar shows report pages available to your role. Moving between pages does not submit or approve a report.",
			{ kind: "navigation" },
		],
	]
)

for (const financeModule of FINANCE_MODULES) {
	const sourceHint: Record<string, string> = {
		"budget-proposals":
			"Compare each proposal with its originating PPMP, APP, department submission, or budget hearing reference and the department's requested amount.",
		"budget-allocations":
			"Compare each allocation with the approved proposal or appropriation source. An allocation is the budget distribution record, separate from an actual fund release.",
		"fund-releases":
			"Trace releases to the approved allocation and procurement requirement. A release record is separate from the subsequent expenditure or disbursement record.",
		"revenue-collections":
			"Match collections to their permit, treasury summary, or collection advice source. Check the accountable office and period against the underlying receipt evidence.",
		"expenditure-reports":
			"Trace reported expenditure to its fund release, PO, delivery receipt, or disbursement reference before interpreting the amount as utilization.",
		"audit-reports":
			"Trace each observation to the expenditure, revenue, inventory, or audit-finding source. Approved or Audited status is not a substitute for reviewing the underlying observation and resolution evidence.",
	}
	add(
		`/finance/${financeModule.slug}`,
		financeModule.title,
		"Review the finance register, source references, and approval status.",
		[
			["Purpose of this register", financeModule.description, heading],
			[
				"Understand the available view",
				"This page displays finance records and summary counts. It provides search and status filtering; it has no document-creation or amount-editing control.",
				content,
			],
			[
				"Find the right reference",
				`Search across references, titles, departments, and source details. ${sourceHint[financeModule.slug]}`,
				filters,
			],
			[
				"Narrow by status",
				"Select All, Draft, For Review, Approved, Released, or Audited to inspect a stage. Status buttons filter the view and do not change or approve records.",
				button("All"),
			],
			[
				"Check the record's identity",
				"Compare Reference, Title, Department, Source, Amount, Status, and Updated across the visible rows. Retain the reference when asking the responsible office to investigate an inconsistency.",
				records,
			],
			[
				"Interpret summary figures",
				"Records, For Review, Approved+, and Total Amount summarize the module's loaded data. Inspect source records before using these indicators as a reconciled financial statement.",
				content,
			],
			[
				"Resolve missing or inconsistent data",
				`If the expected record is absent, clear search and status filters, then check the originating ${financeModule.sourceDocumentTypes.join(", ")} record through your permitted workspace.`,
				records,
			],
		]
	)
}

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

for (const path of ["/dashboard", "/superadmin/dashboard"]) {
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

add(
	"/finance",
	"Financial Management",
	"Use the finance hub to find budgeting, execution, collections, and audit views.",
	[
		[
			"Understand the finance hub",
			"This page groups the finance-core domains: proposals, allocations, fund releases, revenue collections, expenditures, and audit reports.",
			heading,
		],
		[
			"Review the available domains",
			"Finance-Core Modules links to the dedicated register for each finance domain. Choose the domain that matches the source record you need to inspect.",
			section("Finance-Core Modules"),
		],
		[
			"Follow the funding chain",
			"Distinguish a proposed budget, approved allocation, actual fund release, and resulting expenditure. A reference in one domain should be traceable to the preceding funding record.",
			content,
		],
		[
			"Keep collections distinct",
			"Revenue Collections records incoming revenue and its source. Compare its references and status separately from spending and fund-release activity.",
			content,
		],
		[
			"Inspect an audit observation",
			"Audit Reports is the finance register for observations and review notes. Follow the source reference to understand the finding and its resolution evidence.",
			content,
		],
		[
			"Use the reports entry",
			"Open Reports Workbench takes you to the report entry permitted for your role. Start the destination's tour to learn its specific document requirements.",
			{ kind: "link", name: "Open Reports Workbench" },
		],
		[
			"Review within your access",
			"Your role controls the available finance pages. This hub routes to those pages and does not itself create or authorize a financial transaction.",
			{ kind: "navigation" },
		],
	]
)

const financeHubGuides: Array<{
	path: string
	title: string
	purpose: string
	facts: GuideStep[]
}> = [
	{
		path: "/finance/budget-planning-preparation",
		title: "Budget Planning and Preparation",
		purpose: "Review proposal intake, consolidation, and annual-budget readiness.",
		facts: [
			[
				"Read the planning stages",
				"The page explains Department Proposal Submission, Local Development Council Review, and Council Approval. These are process guidance cards, separate from a saved approval decision.",
				content,
			],
			[
				"Review proposal intake",
				"Open Budget Proposals lists the available proposal records. Check the source PPMP or APP, requesting department, amount, and current review status.",
				{ kind: "link", name: "Open Budget Proposals" },
			],
			[
				"Compare approved allocations",
				"Review Budget Allocations opens the distribution records. Match approved planning references and department amounts before using a fund release as budget availability.",
				content,
			],
			[
				"Continue to execution",
				"Open Fund Release & Disbursement leads to the next finance overview. Follow the linked references through allocation and release; the guidance card does not authorize release.",
				content,
			],
		],
	},
	{
		path: "/finance/fund-release-disbursement",
		title: "Fund Release and Disbursement",
		purpose: "Trace approved allocations through fund release and expenditure records.",
		facts: [
			[
				"Check release readiness",
				"Compare Approved Allocations, Fund Releases, Released, and Audited counts. A count describes records at a stage, rather than unused cash or permission to spend.",
				content,
			],
			[
				"Inspect planning-to-release links",
				"PPMP and Annual Budget Release Linkage shows Department, PPMP, Annual Budget, Allocation, Fund Release, and Released Amount. Investigate missing references before relying on the chain.",
				records,
			],
			[
				"Open the release register",
				"Open Fund Releases lists release references and statuses. Compare the release with its source allocation and procurement requirement.",
				{ kind: "link", name: "Open Fund Releases" },
			],
			[
				"Keep disbursement evidence",
				"The connected process rules explain that spending is recorded after release using the linked release reference. Compare the actual expenditure record with that released amount.",
				content,
			],
		],
	},
	{
		path: "/finance/revenue-collection",
		title: "Revenue Collection",
		purpose: "Understand the collection, deposit, and revenue-reporting process.",
		facts: [
			[
				"Review collection indicators",
				"Total Collections, Approved, Released, and Audited summarize collection records by their current state. Review the underlying receipts and period before interpreting the amount.",
				content,
			],
			[
				"Open collection references",
				"Open Revenue Collections leads to incoming-revenue records. Compare source type, accountable office, fiscal year, and fund source with the source receipt.",
				{ kind: "link", name: "Open Revenue Collections" },
			],
			[
				"Retain deposit evidence",
				"The process guidance describes authorized bank deposits and matching deposit references. Confirm that the underlying source documentation supports the deposit; this overview is not a deposit-entry form.",
				content,
			],
			[
				"Review reports by scope",
				"Follow the available reporting link for the relevant period and fund. Collection, deposit, and report references should describe the same revenue activity.",
				content,
			],
		],
	},
	{
		path: "/finance/monitoring-reporting",
		title: "Monitoring and Reporting",
		purpose: "Review released-budget utilization and recent expenditure activity.",
		facts: [
			[
				"Review utilization summaries",
				"Monitored Departments, Released Funds, Disbursed, and Cash Flow Utilization summarize the connected finance data. Confirm the loaded scope before comparing departments.",
				content,
			],
			[
				"Trace department budgets",
				"Department Budget Utilization shows PPMP, Annual Budget, Allocation Ref, Appropriated, Released, Disbursed, Balance, and Utilization. Check all linked references for the department.",
				records,
			],
			[
				"Check recent disbursement activity",
				"Recent Disbursement Activity lists the expenditure reference, source, fund release, amount, and update time. Compare a utilization difference with those individual records.",
				section("Recent Disbursement Activity"),
			],
			[
				"Open a reporting workspace",
				"Open Reports takes you to an allowed report page. Review its period, source data, and output rather than treating an overview indicator as a complete statement.",
				{ kind: "link", name: "Open Reports" },
			],
		],
	},
	{
		path: "/finance/audit-reconciliation",
		title: "Audit and Reconciliation",
		purpose: "Review audit observations and unresolved reconciliation work.",
		facts: [
			[
				"Inspect audit workload",
				"Audit Reports and Draft Observations summarize available audit records. Reconciliation Sessions and Open Exceptions describe the separate reconciliation work still requiring review.",
				content,
			],
			[
				"Review findings",
				"Open Audit Reports lists the observations and source references. Identify the observation type, underlying transaction, and resolution evidence before treating a finding as resolved.",
				{ kind: "link", name: "Open Audit Reports" },
			],
			[
				"Investigate differences",
				"Open Reconciliation Module provides the reconciliation workspace available to your role. Select the correct company, period, and source before matching or resolving an exception.",
				{ kind: "link", name: "Open Reconciliation Module" },
			],
			[
				"Keep the evidence trail",
				"The page describes internal and external audit support. Retain transaction references, supporting documents, and resolution notes; a dashboard count does not close an audit finding.",
				content,
			],
		],
	},
	{
		path: "/finance/year-end-closing",
		title: "Year-End Closing and Audit",
		purpose: "Review year-end reconciliation and audit readiness.",
		facts: [
			[
				"Check reviewed activity",
				"Audited Expenditures and Audited Collections show records with audited status. Compare them with reconciliation sessions and open exceptions to identify unfinished review.",
				content,
			],
			[
				"Resolve year-end differences",
				"Open Reconciliation Module leads to the actual reconciliation workspace. Use the fiscal period and underlying expenditure or collection references to investigate exceptions.",
				{ kind: "link", name: "Open Reconciliation Module" },
			],
			[
				"Review audit evidence",
				"Open Audit Reports lists audit observations and source references. Complete the required review and retain clearance evidence before considering the year ready for closure.",
				{ kind: "link", name: "Open Audit Reports" },
			],
			[
				"Understand the overview's limits",
				"The year-end process rules describe final statements, audit clearance, and locking. This page itself has no Close Fiscal Year button and does not lock records merely by opening it.",
				content,
			],
		],
	},
]
for (const hub of financeHubGuides) {
	add(hub.path, hub.title, hub.purpose, [
		["Purpose of this overview", hub.purpose, heading],
		...hub.facts,
		[
			"Continue with the actual record",
			"Use the destination module's tour for its search, form, save, and review actions. The overview's process guidance is separate from a completed transaction or approval.",
			{ kind: "navigation" },
		],
	])
}

add(
	"/permits",
	"Permits & Clearances",
	"Prepare an application, document its requirements, and follow its status.",
	[
		[
			"Understand the application register",
			"This page tracks permit and clearance applications, applicant details, fees, requirements, and processing status.",
			heading,
		],
		[
			"Find an existing application",
			"Search by control number, applicant, business name, or permit type. Compare the permit type and current status before creating another application.",
			filters,
		],
		[
			"Create the application",
			"Create Permit Application opens Applicant & Permit Info and Requirements Checklist. Select the permit type and enter applicant name, address, contact, business/project details, and purpose.",
			button("Create Permit Application"),
		],
		[
			"Check fee and validity",
			"Enter the assessed fee, validity dates, and remarks from the actual assessment. The application control number is generated on save.",
			content,
		],
		[
			"Review requirements",
			"Requirements Checklist records which requirements were submitted and their remarks. Mark only evidence actually received; the list changes with the permit type.",
			content,
		],
		[
			"Save with the preview checked",
			"Read the permit preview, applicant identity, permit type, fee, and dates. Create Application saves the entry; later edits use Save Changes.",
			content,
		],
		[
			"Track processing",
			"Use the saved control number and row Actions to review permitted status operations. Draft, Submitted, Under Review, Approved, and Denied represent different stages and are not interchangeable.",
			records,
		],
	]
)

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
		path: "/enduser/ppmp",
		title: "Budget Planning",
		purpose:
			"Prepare department Project Procurement Management Plan records for City Council review.",
		before:
			"Prepare the end-user/unit, fiscal year, PAP codes and descriptions, quantities, estimated budgets, procurement modes, activity milestones, and signatories.",
		find: "Search PPMP number or end-user unit and select the relevant status. Review Draft, For City Council Approval, and Consolidated separately.",
		start: "Create PPMP",
		entry:
			"Create PPMP opens Basic Info and Items (PAPs). Enter the unit and fiscal year, verify Prepared By, and identify the submitting division head.",
		check:
			"Use Add Item to add each project/program/activity, quantity/size, estimated budget, procurement mode, and schedule. Compare the live PPMP preview and total budget with your departmental plan.",
		finish:
			"Save incomplete work as a draft when offered; submit only once items and signatories are complete. A saved submission still requires the applicable City Council action.",
		follow:
			"Check the generated PPMP number and current status in the register. Use View or the permitted Edit action to review the saved plan and its items.",
	},
	{
		path: "/enduser/app",
		title: "Annual Budget",
		purpose: "Prepare Annual Budget records and the procurement projects included for review.",
		before:
			"Prepare the agency, fiscal year, PAP/project details, PMO/end-user, procurement mode and dates, fund source, MOOE/CO budgets, and the BAC and agency signatories.",
		find: "Search annual budget number or agency name. Use Draft, For Review, and Approved to distinguish preparation from an approved annual budget.",
		start: "Create Annual Budget",
		entry:
			"Create Annual Budget opens Basic Info and Procurement Projects. Add the agency/year and signatories, then use Add Procurement Project for project lines.",
		check:
			"Review procurement scheduling, source of funds, MOOE and CO amounts, early-procurement choice, and each project's total. Check the consolidated preview before saving.",
		finish:
			"Use Save Annual Budget or the available draft action after reviewing all lines. Edit uses Save Changes; approval remains a separate process for the responsible approver.",
		follow:
			"Locate the generated Annual Budget number, project count, total budget, and status. Reopen the saved document to verify that every intended project is included.",
	},
	{
		path: "/enduser/obligation-requests",
		title: "Obligation Requests",
		purpose: "Prepare funding obligation requests linked to purchase requests and departments.",
		before:
			"Have the purchase request, responsible department, required date, requested amount, fiscal year, and justification ready.",
		find: "Search OBR number, PR number, department, or purpose, then filter by the relevant request status. Match the originating PR before adding another request.",
		start: "Create Obligation Request",
		entry:
			"Choose a purchase request and department in Create Obligation Request. Enter Amount, Fiscal Year, required date, and Purpose / justification.",
		check:
			"The OBLIGATION REQUEST preview shows the PR, department, required date, purpose, and requested amount. Confirm that the request describes the same funded need.",
		finish:
			"Use the create action only after checking the amount and linked references. The obligation reference is generated on save; editing an existing request uses Save Changes.",
		follow:
			"Review the saved OBR number and Draft, Submitted, or Approved state. Approval and later supply purchase-order creation are separate actions.",
	},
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
		path: "/enduser/inventory-items",
		title: "Inventory Items",
		purpose: "Maintain the end-user inventory list and its item quantities.",
		before:
			"Identify the product, property code, category, warehouse, non-negative quantity, and item status. This list is separate from the serialized Supply inventory registry.",
		find: "Search items matches product, property code, category, and warehouse. Inspect the existing row before creating a duplicate; the warehouse selector is currently a display control.",
		start: "Create Item",
		entry:
			"Create Item opens the inventory editor and preview. Enter the product and quantity, then complete property code, category, warehouse, and status as appropriate.",
		check:
			"Product is required and quantity must be a finite, non-negative number. Compare the preview with the physical or source record.",
		finish:
			"Create Item saves a new row; an edit uses Save Changes. Resolve the validation message if saving fails and confirm the saved row is shown.",
		follow:
			"Use row Edit to correct an entry and Delete only for an intended removal. This screen does not itself generate Supply serialized units or post a financial ledger entry.",
	},
	{
		path: "/supply/purchase-order",
		title: "Supply Purchase Orders",
		purpose: "Prepare supplier-facing orders backed by purchase and obligation requests.",
		before:
			"Have the obligation request, originating purchase request, supplier, fiscal year, expected delivery date, and ordered item quantities/prices ready.",
		find: "Search PO number, PR, OBR, or supplier. Check Pending and In Delivery records before creating a second order for the same requirement.",
		start: "Create Supply PO",
		entry:
			"Select the obligation request, purchase request, and supplier in Create Supply Purchase Order. Import request lines or use Add Line for manual item descriptions, quantities, and unit prices.",
		check:
			"Review the SUPPLY PURCHASE ORDER preview: supplier, PR/OBR, expected delivery, line totals, and Grand Total should agree with the approved order.",
		finish:
			"Save the new supply PO after validating its linked records and lines. The PO number is generated on save; later edits use Save Changes.",
		follow:
			"Locate the saved PO and current status. Delivery receipts and inspection work orders link to this supply PO as separate downstream records.",
	},
	{
		path: "/supply/delivery-receipts",
		title: "Delivery Receipts",
		purpose:
			"Record goods received against a supply purchase order and track inspection readiness.",
		before:
			"Prepare the supply PO, actual delivery date, quantities received, condition, and remarks for each delivered item.",
		find: "Search delivery receipt number, PO number, or supplier and inspect Draft, Confirmed, or Inspected records. Keep the receiving reference tied to the correct order.",
		start: "Create Delivery Receipt",
		entry:
			"Select the supply purchase order. Start from its lines, adjust actual received quantities and conditions, and use Add Line for any supported manual receipt line.",
		check:
			"Review the DELIVERY RECEIPT preview, supplier/order, expected and actual delivery dates, and each received line. Do not treat ordered quantities as evidence of actual receipt.",
		finish:
			"Create Delivery Receipt saves the document and generates its number. In the row Actions menu, Confirm and Mark Inspected are separate status actions for the appropriate stage.",
		follow:
			"Use View to review the saved receipt and Edit / Save Changes for permitted corrections. Inspection and inventory posting should be checked in their own linked records.",
	},
	{
		path: "/inspection/purchase-order",
		title: "Inspection Purchase Orders",
		purpose: "Create inspection work orders and record findings for supply purchase orders.",
		before:
			"Have the supply PO, inspector name, inspection date, and actual findings or acceptance notes ready.",
		find: "Search inspection number, supply PO, supplier, or inspector. Use Pending, Under Review, and Accepted to identify the correct inspection stage.",
		start: "Create Inspection PO",
		entry:
			"Create Inspection PO lets you select the supply order and enter Inspector name, inspection date, and findings. Review the linked supplier and PO value in the preview.",
		check:
			"Confirm that findings describe the inspected goods and any observed issues. Match dates and supplier/order references to receiving evidence.",
		finish:
			"Save the inspection work order and wait for its generated inspection number. Save Changes updates a selected existing record; creating a record does not itself prove acceptance.",
		follow:
			"Use row Actions to inspect the saved work and available status operations. Keep the inspection finding consistent with any acceptance or disposal decision made later.",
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
		path: "/supply/picking-criteria",
		title: "Picking Criteria Configuration",
		purpose: "Maintain versioned FIFO, LIFO, and FEFO rules and record controlled overrides.",
		before:
			"Identify the item category, warehouse, intended policy, and effective date. Keep the reason and approving official for any manual lot override.",
		find: "Search rule, category, or warehouse and choose a policy filter. Compare Rule ID, Policy, Version, Effective, and Updated before creating a new version.",
		start: "Create Picking Rule",
		entry:
			"Create Picking Rule opens the rule form and PICKING RULE MEMO preview. Set the category, warehouse, policy, and effectivity, then review the next version number.",
		check:
			"FIFO prefers older batches, LIFO newer batches, and FEFO earlier expiry. In Issuance Simulation and Override, compare requested quantity with the suggested lots and availability.",
		finish:
			"Save Rule Version persists the rule version. Log Override is a separate action requiring an override lot, reason, and Approved by details; a simulation alone does not issue stock.",
		follow:
			"Review Rule Versions and Override Trail to see which policy and reason were recorded. Check actual inventory issuance for the resulting physical movement.",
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

for (const role of ["enduser", "supply"] as const) {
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
	"/supply/request-item",
	"Issue Slip",
	"Approve end-user requisitions and record actual issued quantities.",
	[
		[
			"Understand the Supply queue",
			"Issue Slip is the Supply view of end-user requisitions. Requested and issued quantities are recorded separately.",
			heading,
		],
		[
			"Locate a requisition",
			"Search requisitions and use Draft, Submitted, Approved, Issued, or Cancelled to focus the queue. Match the requesting department, item, and required date.",
			filters,
		],
		[
			"Inspect the source request",
			"Compare Requested By, Requested Qty, current Issued Qty, and source requisition number. Check available stock before promising an issue quantity.",
			records,
		],
		[
			"Review before approval",
			"Approve opens a requisition document preview. Read the item, quantity, department, requester, purpose, and date before Confirm Approve.",
			records,
		],
		[
			"Enter the actual issue",
			"Use the Issue Slip action and the provided quantity control for an approved request. Record only the quantity actually being supplied; do not confuse it with the requested amount.",
			records,
		],
		[
			"Confirm the result",
			"After the permitted approval or issue action, inspect the saved status and Issued Qty. An approval alone does not establish that all requested stock was issued.",
			records,
		],
		[
			"Maintain issuance traceability",
			"Use the source requisition reference when checking downstream issued-item records, inventory movement, or a later return.",
			content,
		],
	]
)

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
	"/inventory/barcode-operations",
	"Barcode Operations",
	"Inspect serialized unit barcodes, log scans, and prepare barcode labels.",
	[
		[
			"Understand serialized labels",
			"The register groups serialized inventory units by batch and item, with available, issued, in-transit, and total unit counts.",
			heading,
		],
		[
			"Find the correct batch",
			"Search batch, item, or barcode and use the mode control for Receive, Issue, Transfer, or Count events. Select a batch row to populate Batch Barcode View.",
			filters,
		],
		[
			"Inspect the unit labels",
			"Batch Barcode View shows the selected batch's actual serialized units and scan events. Compare the unit barcode with the physical label before logging an event.",
			records,
		],
		[
			"Record a scan event",
			"Log Scan Event accepts Barcode value, Quantity, Reference doc, User, and Session for the selected mode. Check the source reference and scan meaning before Log Scan.",
			section("Log Scan Event"),
		],
		[
			"Prepare label output",
			"Print Barcode Labels lets you select the batch and number of copies/units to preview. The preview uses existing serialized unit labels rather than inventing a new item identity.",
			button("Print Barcode Labels"),
		],
		[
			"Review before printing",
			"Confirm the selected batch, actual barcode values, and copy count in the label preview, then use the available print action. Check the printed labels against their units.",
			content,
		],
		[
			"Keep scans and movements consistent",
			"A scan log records a scan event. Verify the underlying inventory receipt, issue, transfer, or count separately when reconciling custody or stock quantity.",
			content,
		],
	]
)

recordGuide({
	path: "/asset/asset-acquisition",
	title: "Asset Acquisition",
	purpose: "Record new accountable assets with acquisition and depreciation setup.",
	before:
		"Prepare a unique asset tag, description, classification, acquisition date and cost, useful life in months, linked delivery receipt, responsible person, and office.",
	find: "Search asset tag, description, reference, DR number, holder, or office and use the classification filter. Check whether the asset has already been acquired or assigned.",
	start: "+ New acquisition",
	entry:
		"New acquisition opens the acquisition form. Enter the asset identity and acquisition figures, then select the linked DR, recorded-by person, and current office as applicable.",
	check:
		"Confirm the cost, date, useful life, classification, and delivery reference against the receiving documents. Inspect remarks and responsibility assignments before submitting.",
	finish:
		"Use the acquisition form's save action and wait for confirmation. The backend creates the asset, initial acquisition event, and its straight-line depreciation schedule together.",
	follow:
		"Review the new asset tag, cost, book value, and status in the register. Later issuance, transfer, or return belongs in the corresponding asset-movement page.",
})

const assetMovementGuides = [
	{
		slug: "issuance",
		title: "Asset Issuance",
		action: "Record issuance",
		eligible: "Acquired or Returned",
		purpose: "Issue an eligible asset into accountable use.",
		entry:
			"Select the asset and event date, receiving holder, receiving office, recorded-by user, condition, issuance notes, and any additional remarks.",
		check:
			"Check that the receiving person and office are correct and that the recorded condition reflects the asset being handed over.",
	},
	{
		slug: "transfer",
		title: "Asset Transfer",
		action: "Record transfer",
		eligible: "Issued",
		purpose: "Reassign custody while preserving the asset's accountability history.",
		entry:
			"Select the asset and event date, new receiving holder and office, recorded-by user, transfer reason, and remarks.",
		check:
			"Confirm the current and receiving custody details. The transfer reason and date should match the authorized movement and physical handoff.",
	},
	{
		slug: "return",
		title: "Asset Return",
		action: "Record return",
		eligible: "Issued, Transferred, or PulledOut",
		purpose: "Record the return of an accountable asset to a receiving office.",
		entry:
			"Select the asset, event date, receiving office, recorded-by user, condition, return notes, and optional remarks. This mode does not require a new receiving holder.",
		check:
			"Verify physical return, receiving office, date, and condition. Match the asset tag and prior custody to the property being received.",
	},
	{
		slug: "pullout",
		title: "Asset Pullout",
		action: "Record pullout",
		eligible: "Issued, Transferred, or Returned",
		purpose: "Document a controlled asset pullout and its expected return.",
		entry:
			"Select the asset and event date, destination holder and office, recorded-by user, condition, expected return date, pullout reason, and remarks.",
		check:
			"Confirm why the asset is being pulled out, who receives it, its condition, and the expected return date. Keep the authorization evidence with the movement reference.",
	},
] as const
for (const mode of assetMovementGuides) {
	recordGuide({
		path: `/asset/asset-${mode.slug}`,
		title: mode.title,
		purpose: mode.purpose,
		before: `The asset must already exist with ${mode.eligible} status to appear as eligible. Prepare the actual movement date, custody details, reason, and supporting reference.`,
		find: "Use the event search to match the asset tag, reference, holder, office, or notes. The register shows recorded movements, while Eligible assets counts what can be selected for a new event.",
		start: mode.action,
		entry: `${mode.action} opens the movement form. ${mode.entry}`,
		check: mode.check,
		finish:
			"Save the event only after checking its source and destination. The server records the lifecycle event and updates asset custody/status in the same operation.",
		follow:
			"Verify Reference, Asset, Movement, When, Recorded by, and Remarks in the event register. Use the asset lifecycle or audit trail to trace the full accountability chain.",
	})
}

recordGuide({
	path: "/asset/asset-disposal",
	title: "Asset Disposal",
	purpose: "Record final asset disposal, its method, value, proceeds, and supporting reason.",
	before:
		"Select an asset not already disposed and gather the authorized disposal method, date, appraisal, proceeds, and committee or approval evidence.",
	find: "Search disposals by asset, method, reference, or reason and use the method filter. Distinguish disposable assets from those already marked Disposed.",
	start: "+ New disposal",
	entry:
		"New disposal opens the form for Select asset, Disposal date, Disposal method, Appraised value, Proceeds, Reason, and Remarks.",
	check:
		"Verify the asset tag, method, actual proceeds, and approval/committee notes against supporting records. Appraised value and proceeds are separate amounts.",
	finish:
		"Save the disposal after confirming the details. The backend creates the disposal record and final lifecycle event together and updates the asset's status.",
	follow:
		"Inspect the saved reference, asset, date, method, proceeds, and remarks. The asset should appear as Disposed; review the lifecycle history for the preceding custody chain.",
})

add(
	"/asset/asset-lifecycle",
	"Asset Lifecycle",
	"Trace one asset from acquisition through its accountable movements.",
	[
		[
			"Start with an asset",
			"The lifecycle view follows recorded acquisitions, issues, transfers, returns, pullouts, and disposal for a selected asset.",
			heading,
		],
		[
			"Read portfolio context",
			"Tracked assets, Active assets, Current portfolio value, and Timeline entries summarize the loaded asset data. They provide context before selecting an individual asset.",
			content,
		],
		[
			"Select the correct tag",
			"Use Select asset to choose the actual asset. Compare the tag and description, especially when several assets share a similar name.",
			field("Select asset"),
		],
		[
			"Read the chronology",
			"Review each displayed event's date, movement, holder/office, reference, actor, and notes. An empty timeline means no lifecycle events are available for that selection.",
			content,
		],
		[
			"Reconcile the custody chain",
			"Compare consecutive custody changes and the final status with the actual asset location and source documents. Investigate a missing handoff in the source movement page.",
			content,
		],
		[
			"Export the selected timeline",
			"Export timeline provides the available timeline output. Select and review the asset first so the exported history describes the intended property.",
			button("Export timeline"),
		],
		[
			"Maintain events through their source",
			"This page is for tracing history. Record an acquisition, issuance, transfer, return, pullout, or disposal through its dedicated permitted page.",
			{ kind: "navigation" },
		],
	]
)

add(
	"/asset/asset-audit-trail",
	"Asset Audit Trail",
	"Filter accountability events and export the evidence trail.",
	[
		[
			"Review the full accountability log",
			"This page shows recorded asset events across custody and lifecycle changes, including actors and status flow.",
			heading,
		],
		[
			"Set the audit scope",
			"Filter asset tag, event type, recorded-by user, and dates. Search reference, holder, office, or notes to focus on the event under review.",
			filters,
		],
		[
			"Check event identity",
			"Compare Logged at, Event, Asset, Status flow, Recorded by, and Remarks. Event date and logged-at time can describe different parts of the history.",
			records,
		],
		[
			"Read aggregate context",
			"Audit entries, Tracked assets, Event types in view, and Recorded by users summarize the displayed audit scope. Compare individual rows before drawing a conclusion.",
			content,
		],
		[
			"Investigate a movement",
			"Match the reference and actor to the original acquisition, issuance, transfer, return, pullout, or disposal record. Use supporting documents to explain custody changes.",
			records,
		],
		[
			"Export your review scope",
			"Export CSV downloads the audit information for review. Confirm the filters and dates first and retain the output with the related asset references.",
			button("Export CSV"),
		],
		[
			"Preserve the history",
			"Audit review does not change custody or status. Use the authorized source process for a correction so its own event remains traceable.",
			content,
		],
	]
)

recordGuide({
	path: "/asset/asset-property",
	title: "Asset & Property Management",
	purpose: "Maintain the property registry and its linked lifecycle log.",
	before:
		"Prepare property number, asset name/class, acquisition date and cost, custodian, location, source document, and supporting attachment references.",
	find: "Switch Registry or Lifecycle Log and search property number, asset, class, or custodian. Compare status and existing source references before creating another asset.",
	start: "Create Asset Record",
	entry:
		"Create Asset Record opens the property form and PROPERTY RECORD preview. Complete the identity, cost, custody, location, source document, and attachment references.",
	check:
		"Verify the preview's property number, acquisition date, asset/class, custodian, location, cost, and source document. The source reference should identify the actual supporting evidence.",
	finish:
		"Add Asset saves the registry entry. Log Lifecycle Event is a separate panel: select Issue, Transfer, Return, or Disposal, supply custody/reference/reason details, then Apply Lifecycle Action.",
	follow:
		"Review the saved asset in Registry and its movement in Lifecycle Log. Check the custody flow, reference, and audit information after a lifecycle action.",
})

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

recordGuide({
	path: "/asset/depreciation-tracking",
	title: "Asset Depreciation Tracking",
	purpose:
		"Manage depreciation profiles, period runs, locking, adjustments, and their evidence trails.",
	before:
		"Prepare the asset property number/name, category, start date, acquisition cost, residual value, and useful life in years. Review any existing inventory-batch schedule first.",
	find: "Search property number, asset, or category. Review automated inventory depreciation separately from the manually maintained asset profiles and their period controls.",
	start: "Create Depreciable Asset",
	entry:
		"Create Depreciable Asset opens the profile and ledger-card preview. Confirm cost, residual, start date, and useful life before Create Asset Profile.",
	check:
		"Check estimated monthly depreciation against acquisition cost minus residual, divided by useful-life months. Inspect the batch Schedule / Trail and profile values before running a period.",
	finish:
		"Choose the intended period before Run Depreciation. Lock Period and Unlock Period control the period state. Apply Adjustment needs the direction, amount, Approved by, and Adjustment reason.",
	follow:
		"Review Run History, accumulated depreciation, book value, and Export Trail. An adjustment or run must be supported by its reason, approval, and relevant accounting references.",
})

for (const path of ["/shared/suppliers-directory", "/supply/suppliers-directory"]) {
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
	"/shared/for-approvals",
	"For Approvals",
	"Review submitted Budget Planning and Annual Budget records for City Council action.",
	[
		[
			"Understand the approval queue",
			"This page is the City Council approval workspace for submitted PPMP and Annual Budget records. It is available only to the authorized approver roles.",
			heading,
		],
		[
			"Review queue totals",
			"Budget Planning Pending, Annual Budget Pending, approved counts, and Budget Awaiting Action describe the available planning workload.",
			content,
		],
		[
			"Check Budget Planning requests",
			"Budget Planning Approvals shows PPMP number, end-user/unit, prepared/submitted officials, item count, budget, and submission details. Match the plan to the department's supporting evidence.",
			section("Budget Planning Approvals"),
		],
		[
			"Check the Annual Budget",
			"Annual Budget Approvals lists the agency, signatories, projects, and total budget. Review the consolidated projects and their relationship to the approved planning requests.",
			section("Annual Budget Approvals"),
		],
		[
			"Approve deliberately",
			"Approve records the available approval action for the selected submitted plan. Confirm the correct row and total before acting; this tour never approves on your behalf.",
			records,
		],
		[
			"Return unfinished work",
			"Return to Draft is the alternative when the record needs preparation changes. Use it for the intended row and coordinate the correction through its source planning record.",
			records,
		],
		[
			"Verify the result",
			"After an action, inspect the updated queue and the original PPMP or Annual Budget status. Approval of planning data is separate from a later fund release.",
			content,
		],
	]
)

recordGuide({
	path: "/superadmin/department",
	title: "Departments",
	purpose: "Maintain department and organizational-unit identifiers shared by other modules.",
	before:
		"Prepare the Department ID, Department Name, and optional Department Code. Use the existing organizational naming convention.",
	find: "Search department ID, name, or code and inspect Total Departments, With Code, and Without Code. Avoid duplicate organizational units with slightly different names.",
	start: "Create Department",
	entry:
		"Create Department opens the department fields. Enter the stable ID and name and add the optional code if the organization uses one.",
	check:
		"Compare the ID, name, and code with existing planning, accountability, and routing references. Renaming a shared organizational unit requires care for downstream users.",
	finish:
		"Save the new department or the selected Edit Department change and wait for confirmation. Cancel closes the form without committing its current change.",
	follow:
		"Search the saved department and inspect its code. Use Previous/Next and the per-page selector to review the directory beyond the current page.",
})

add(
	"/superadmin/user-management",
	"User Management",
	"Maintain accounts and inspect security reports and route access.",
	[
		[
			"Choose an administration area",
			"Accounts, Security Reports, and Access Matrix serve different tasks: identity maintenance, security-event review, and role/capability access inspection.",
			tabs,
		],
		[
			"Find an account",
			"In Accounts, search name, email, username, or role and filter by role and active status. Review lock, dormancy, last-login, and password indicators before changing an account.",
			field("Search name, email, username, or role"),
		],
		[
			"Create or edit an identity",
			"Create User opens account identity, email, username, position, temporary password, role, and related fields. Review role access before Save. Mark account as inactive is disabled during creation; change that flag through Edit on an existing account.",
			button("Create User"),
		],
		[
			"Inspect saved account changes",
			"Edit opens the selected account; review its identity and role before saving. Delete is a separate removal action. A role change affects available pages and operations.",
			records,
		],
		[
			"Review security datasets",
			"Security Reports offers twelve security datasets, filters by user/role/search, and a Security Event Log for events such as lockouts, password changes, and logins.",
			section("Security Administrator Reports"),
		],
		[
			"Verify access rules",
			"Access Matrix shows Route, Access Type, Allowed Roles, Capabilities, and Permission Levels. Compare the route with Role Capability Reference when investigating an access question.",
			section("Route Access Matrix"),
		],
		[
			"Export the selected review",
			"Export PDF and Export XLSX use the current administration area and review scope. Choose the intended tab and filters before exporting.",
			button("Export XLSX"),
		],
		[
			"Confirm the outcome",
			"Recheck the saved user or event after an operation. An access-matrix row describes the rule; it is not an editor that grants a capability by selecting the row.",
			content,
		],
	]
)

add(
	"/superadmin/accounts-maintenance",
	"Accounts Maintenance",
	"Govern account codes, department-backed cost centers, fiscal years, and fund sources.",
	[
		[
			"Choose the master-data set",
			"Chart of Accounts, Cost Centers, Fiscal Years, and Fund Sources maintain shared reference data used by finance and accounting processes.",
			tabs,
		],
		[
			"Maintain chart accounts",
			"Enter Account code, Account title, classification, and Active account code. Search existing codes/titles/classifications before Create Chart Account or the selected Update action.",
			section("Chart of Accounts"),
		],
		[
			"Maintain cost centers",
			"Cost Centers uses department-backed data: Cost center ID, Cost center name, and optional code. Confirm that the cost center matches the organization used by planning and accountability.",
			section("Cost Centers"),
		],
		[
			"Maintain fiscal years",
			"Fiscal Years includes year, label, sort order, and an active flag. Use Create Fiscal Year or Update Fiscal Year deliberately; its active state is shared planning setup.",
			section("Fiscal Years"),
		],
		[
			"Maintain fund sources",
			"Fund Sources includes code, name, description, and Active fund source. Check the approved fund code and description before Create Fund Source or Update Fund Source.",
			section("Fund Sources"),
		],
		[
			"Search before deactivating",
			"The register in each tab has its own search and relevant filters. Deactivate is available for active records; use it only for references intentionally retired from use.",
			records,
		],
		[
			"Confirm shared-data changes",
			"Wait for save confirmation and search the resulting entry again. Reset clears the editor; it does not undo an already saved change.",
			content,
		],
		[
			"Check downstream use",
			"Review the affected reference in its permitted finance or accounting page. Maintaining a code is different from posting an accounting entry or closing a fiscal period.",
			{ kind: "navigation" },
		],
	]
)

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

const legacyRegisterGuides = [
	{
		path: "/supply/special-receiving",
		title: "Special Receiving",
		purpose: "A legacy layout for non-standard or donated receiving.",
		columns: "Item Name, Description, Quantity, Unit, Donor, and Received Date",
		identity:
			"Donor, item identity, physical quantity, unit of measure, and the actual date received would be needed for a supported special-receiving record.",
		controls:
			"+ Add Item and the row icons are currently visual controls without a connected create, edit, or save operation.",
		next: "Use an operational receiving or inventory page available to your role for supported records. Do not assume a donation was saved by interacting with this layout.",
	},
	{
		path: "/supply/manage-warehouse",
		title: "Manage Warehouse",
		purpose: "A legacy warehouse-directory and movement layout.",
		columns: "Warehouse, Building, Products, and Actions",
		identity:
			"A warehouse name and building identify the location. A product count is different from per-item quantities or an authorized stock transfer.",
		controls:
			"Manage Warehouse, Warehouse Adjustment, Warehouse Transfer, Add Warehouse, and Search are currently layout controls without a persisted warehouse-management form.",
		next: "Use the warehouse/office fields and source movements in the operational inventory pages to inspect actual stored stock. This screen does not transfer inventory.",
	},
	{
		path: "/supply/supply-stocking",
		title: "Supply Stocking",
		purpose: "A legacy receipt and stocking layout.",
		columns: "Name, Property Code, Storage, Type, Price, Quantity, Date Added, and Description",
		identity:
			"The displayed supplier and Receipt No. R-321 are static layout text. They are not proof that a live delivery receipt was received or stocked.",
		controls:
			"+ Stock, Receipt, and Submit currently have no connected save or posting action. The displayed totals come from the local layout data.",
		next: "For supported receiving, review Delivery Receipts and IAR; check inventory posting and its movement trail in their operational modules.",
	},
	{
		path: "/enduser/purchase-order",
		title: "Purchase Order",
		purpose: "A legacy end-user purchase-order layout.",
		columns: "PO Number, Supplier, Requisition ID, Date Created, Total Amount, and Stocked",
		identity:
			"A stocked indicator would describe a later receipt/stocking outcome, not merely creation of an order. This screen currently uses an empty local example list.",
		controls:
			"Pending, Completed, and Cancelled switch the local status view. Add Purchase Order and the row edit/delete icons do not open a persisted order form.",
		next: "Use the operational Purchase Request or Supply Purchase Orders workspace when permitted. Their tours explain the actual linked-request and supplier-order process.",
	},
	{
		path: "/inspection/receipt-approval",
		title: "Receipt Approval",
		purpose: "A legacy receipt-review layout.",
		columns: "Receipt Number, Supplier Name, Delivery Date, Total Amount, Notes, and Actions",
		identity:
			"A receipt review needs the actual supplier document, delivery evidence, inspected quantities, and findings. This screen currently contains an empty local example list.",
		controls:
			"For Approval and Approved switch the displayed status group. This layout does not provide a connected receipt-approval mutation.",
		next: "Use the permitted Inspection Purchase Orders or IAR workspace for supported inspection and acceptance records, and verify the resulting source status there.",
	},
	{
		path: "/asset/asset-classification",
		title: "Asset Classification",
		purpose: "A legacy asset-classification reference layout.",
		columns:
			"Asset Name, Description, Serial Number, Category, Property Type, Depreciable, and Status",
		identity:
			"The visible assets, including Generator Set and sample equipment, are fixed examples. They are not the live acquisition or property registry.",
		controls:
			"Search assets, All Assets, column arrows, and the row icons are presently layout controls rather than connected classification editing or sorting operations.",
		next: "Use Asset Acquisition or the operational property registry for actual assets. Confirm each asset's classification and depreciation inputs against its source record.",
	},
	{
		path: "/superadmin/property-type",
		title: "Property Types",
		purpose: "A legacy property-type classification layout.",
		columns: "Name, Description, and Actions",
		identity:
			"Property types categorize the nature of property. They should be consistent with the organization's approved reference data when an operational editor is available.",
		controls:
			"Add Property Type, Search Property Types, and the row icons currently have no connected persistence handlers. The local example list is empty.",
		next: "Maintain actual asset classification through the supported asset record fields available to your role; this layout does not save a new property type.",
	},
	{
		path: "/superadmin/product-type",
		title: "Product Types",
		purpose: "A legacy product-type classification layout.",
		columns: "Name, Description, and Actions",
		identity:
			"Product type is reference information rather than a stock quantity or valuation. Check the actual product or inventory record for currently saved classifications.",
		controls:
			"Add Product Type, Search Product Types, and the row icons currently have no connected persistence handlers. The local example list is empty.",
		next: "Use the operational product or inventory editor when permitted. A visible button on this legacy layout does not create a saved product type.",
	},
	{
		path: "/superadmin/procurement-process",
		title: "Procurement Process",
		purpose: "A legacy layout for public and alternative procurement process steps.",
		columns: "Level, Name, and Actions",
		identity:
			"Public and Alternative distinguish procurement process variants. A step's level describes its order; it is separate from a particular document's approval assignment.",
		controls:
			"Public and Alternative switch the local process view. Add Process, Search, and row edit/delete controls currently have no connected process editor or save operation.",
		next: "Use Approval Sequence for the implemented document-routing configuration, and the appropriate procurement document workspace for actual records.",
	},
]
for (const screen of legacyRegisterGuides) {
	add(screen.path, screen.title, screen.purpose, [
		["Purpose of this layout", screen.purpose, heading],
		["Identify the current data source", screen.identity, content],
		[
			"Read the register columns",
			`The table presents ${screen.columns}. Match those identities and references to real source evidence before relying on any displayed row.`,
			records,
		],
		["Understand the available controls", screen.controls, content],
		[
			"Do not mistake layout for completion",
			"This legacy screen does not confirm a server save, inventory posting, approval, or accounting entry. There is no completed operation to verify merely by opening it.",
			content,
		],
		["Continue in the operational workspace", screen.next, { kind: "navigation" }],
	])
}

add("/enduser/ca-certificates", "CA Certificates", "Understand the current CA certificate page.", [
	[
		"Certificate entry page",
		"CA Certificates is intended for viewing and tracking certificate records.",
		heading,
	],
	[
		"Current availability",
		"The page currently contains its heading and description. It has no certificate register, upload form, issue action, or download control.",
		content,
	],
	[
		"Use the official certificate",
		"Retain the actual certificate from its issuing process. Opening this page does not generate, validate, or approve a certificate.",
		content,
	],
	[
		"Identify supporting details",
		"When following up on a certificate, keep its issuing office, recipient, reference number, date, and related source transaction.",
		content,
	],
	[
		"Continue related work",
		"Use the permitted source document, finance, or approval workspace for records already implemented in the system.",
		{ kind: "navigation" },
	],
	[
		"Get contextual guidance",
		"Start Take a tour on the operational page for its actual forms and save or review steps. There is currently no certificate action to complete here.",
		content,
	],
])

for (const [path, title, subject] of [
	[
		"/superadmin/manage-asset",
		"Asset Management User Stories",
		"asset lifecycle responsibilities across property custody, employees, inspection, finance, maintenance, and audit",
	],
	[
		"/superadmin/manage-task",
		"Task Management User Stories",
		"task and module responsibilities across the roles described on this page",
	],
] as const) {
	add(path, title, "Read the scope and acceptance-criteria reference for this area.", [
		[
			"Understand the reference page",
			`This page lists user stories and acceptance criteria for ${subject}. It is a requirements document view.`,
			section(title),
		],
		[
			"Read a story with its criteria",
			"Each numbered story pairs a role's intended task with acceptance criteria. Read the full criteria before comparing the requirement with an operational module.",
			content,
		],
		[
			"Distinguish a requirement from behavior",
			"A written acceptance criterion describes intended scope. Confirm the actual feature, permissions, persistence, and outputs in its operational page before treating it as implemented.",
			content,
		],
		[
			"Understand the checkboxes",
			"The story checkboxes are local reference controls. Selecting one does not complete a real task, create an asset event, or store a signed acceptance review.",
			{ kind: "selector", selector: "[role=checkbox]" },
		],
		[
			"Check output availability",
			"Download PDF is present as a layout button, but this reference page does not currently attach an export handler. It does not produce a saved acceptance report.",
			button("Download PDF"),
		],
		[
			"Use the corresponding module",
			"Open the permitted operational workspace for actual record entry and review. Its page tour explains the controls that currently create, save, or export records.",
			{ kind: "navigation" },
		],
	])
}
