// ─── Types ────────────────────────────────────────────────────────────────────

export type APStatus =
	| "Draft"
	| "Pending Review"
	| "For Approval"
	| "Approved"
	| "Paid"
	| "Cancelled"
	| "With Discrepancy"

export type PaymentMode = "Check" | "Cash" | "Bank Transfer" | "ADA" | "Electronic"

export type RecordType = "purchase-order" | "invoice" | "disbursement-voucher" | "discrepancy"

export type PurchaseOrder = {
	id: string
	poNumber: string
	vendor: string
	description: string
	amount: string
	date: string
	dueDate: string
	status: APStatus
	invoiceRef: string
	paymentMode: PaymentMode
	notes: string
}

export type InvoiceMatch = {
	id: string
	invoiceNo: string
	poNumber: string
	vendor: string
	invoiceAmount: string
	receivedAmount: string
	matchStatus: "Matched" | "Partial" | "Unmatched" | "Discrepancy"
	date: string
	notes: string
}

export type DisbursementVoucher = {
	id: string
	dvNumber: string
	payee: string
	purpose: string
	amount: string
	date: string
	paymentMode: PaymentMode
	status: APStatus
	type: "Electronic" | "Manual"
	approvedBy: string
	notes: string
}

export type Discrepancy = {
	id: string
	refNumber: string
	poNumber: string
	invoiceNo: string
	type: "Price Variance" | "Quantity Variance" | "Quality Issue" | "Delivery Discrepancy" | "Other"
	description: string
	amount: string
	status: "Open" | "Under Review" | "Resolved" | "Escalated"
	reportedDate: string
	resolvedDate: string
	notes: string
}

// ─── Default Data ─────────────────────────────────────────────────────────────

export const DEFAULT_PURCHASE_ORDERS: PurchaseOrder[] = [
	{
		id: "po-001",
		poNumber: "PO-2026-0001",
		vendor: "ABC Office Supplies",
		description: "Office furniture and equipment",
		amount: "₱85,000.00",
		date: "01/10/2026",
		dueDate: "02/10/2026",
		status: "Approved",
		invoiceRef: "INV-2026-0001",
		paymentMode: "Check",
		notes: "Includes 12 office chairs and 4 workstations.",
	},
	{
		id: "po-002",
		poNumber: "PO-2026-0002",
		vendor: "XYZ IT Solutions",
		description: "Network infrastructure upgrade",
		amount: "₱240,000.00",
		date: "01/15/2026",
		dueDate: "02/15/2026",
		status: "Pending Review",
		invoiceRef: "",
		paymentMode: "Bank Transfer",
		notes: "Phase 1 of IT upgrade project.",
	},
	{
		id: "po-003",
		poNumber: "PO-2026-0003",
		vendor: "Metro Print Services",
		description: "Printing and publication materials",
		amount: "₱32,500.00",
		date: "01/20/2026",
		dueDate: "02/05/2026",
		status: "Paid",
		invoiceRef: "INV-2026-0003",
		paymentMode: "Check",
		notes: "Annual report and brochure printing.",
	},
	{
		id: "po-004",
		poNumber: "PO-2026-0004",
		vendor: "CleanPro Services",
		description: "Janitorial and maintenance services",
		amount: "₱18,000.00",
		date: "02/01/2026",
		dueDate: "02/28/2026",
		status: "Draft",
		invoiceRef: "",
		paymentMode: "Cash",
		notes: "Monthly janitorial contract.",
	},
	{
		id: "po-005",
		poNumber: "PO-2026-0005",
		vendor: "TechParts Supplier",
		description: "Computer peripherals and accessories",
		amount: "₱56,750.00",
		date: "02/05/2026",
		dueDate: "03/05/2026",
		status: "With Discrepancy",
		invoiceRef: "INV-2026-0005",
		paymentMode: "Bank Transfer",
		notes: "Delivered items have quantity variance.",
	},
	{
		id: "po-006",
		poNumber: "PO-2026-0006",
		vendor: "Sunshine Catering Co.",
		description: "Catering services for annual general meeting",
		amount: "₱28,000.00",
		date: "02/10/2026",
		dueDate: "03/10/2026",
		status: "Approved",
		invoiceRef: "INV-2026-0006",
		paymentMode: "Cash",
		notes: "AGM catering. 120 pax.",
	},
	{
		id: "po-007",
		poNumber: "PO-2026-0007",
		vendor: "SafeGuard Security Systems",
		description: "CCTV and access control installation",
		amount: "₱175,000.00",
		date: "02/12/2026",
		dueDate: "03/12/2026",
		status: "For Approval",
		invoiceRef: "",
		paymentMode: "Bank Transfer",
		notes: "Covers main building and annex.",
	},
	{
		id: "po-008",
		poNumber: "PO-2026-0008",
		vendor: "GlobalMed Supplies",
		description: "Medical and first-aid supplies replenishment",
		amount: "₱12,300.00",
		date: "02/18/2026",
		dueDate: "03/18/2026",
		status: "Paid",
		invoiceRef: "INV-2026-0008",
		paymentMode: "Check",
		notes: "Quarterly restocking of clinic supplies.",
	},
	{
		id: "po-009",
		poNumber: "PO-2026-0009",
		vendor: "PowerGen Corp.",
		description: "Generator set rental — March 2026",
		amount: "₱45,000.00",
		date: "03/01/2026",
		dueDate: "03/31/2026",
		status: "Pending Review",
		invoiceRef: "",
		paymentMode: "Check",
		notes: "Backup power for server room.",
	},
	{
		id: "po-010",
		poNumber: "PO-2026-0010",
		vendor: "LegalEase Consultancy",
		description: "Legal retainer fee — Q1 2026",
		amount: "₱60,000.00",
		date: "03/05/2026",
		dueDate: "03/30/2026",
		status: "Cancelled",
		invoiceRef: "",
		paymentMode: "ADA",
		notes: "Contract terminated, PO cancelled.",
	},
]

export const DEFAULT_INVOICE_MATCHES: InvoiceMatch[] = [
	{
		id: "im-001",
		invoiceNo: "INV-2026-0001",
		poNumber: "PO-2026-0001",
		vendor: "ABC Office Supplies",
		invoiceAmount: "₱85,000.00",
		receivedAmount: "₱85,000.00",
		matchStatus: "Matched",
		date: "01/12/2026",
		notes: "All items received and verified.",
	},
	{
		id: "im-002",
		invoiceNo: "INV-2026-0003",
		poNumber: "PO-2026-0003",
		vendor: "Metro Print Services",
		invoiceAmount: "₱32,500.00",
		receivedAmount: "₱32,500.00",
		matchStatus: "Matched",
		date: "01/22/2026",
		notes: "Fully delivered and accepted.",
	},
	{
		id: "im-003",
		invoiceNo: "INV-2026-0005",
		poNumber: "PO-2026-0005",
		vendor: "TechParts Supplier",
		invoiceAmount: "₱56,750.00",
		receivedAmount: "₱48,000.00",
		matchStatus: "Discrepancy",
		date: "02/08/2026",
		notes: "15 units short. Pending supplier confirmation.",
	},
	{
		id: "im-004",
		invoiceNo: "INV-2026-0007",
		poNumber: "",
		vendor: "QuickFix Repairs",
		invoiceAmount: "₱12,400.00",
		receivedAmount: "₱0.00",
		matchStatus: "Unmatched",
		date: "02/10/2026",
		notes: "No corresponding PO found.",
	},
	{
		id: "im-005",
		invoiceNo: "INV-2026-0006",
		poNumber: "PO-2026-0006",
		vendor: "Sunshine Catering Co.",
		invoiceAmount: "₱28,000.00",
		receivedAmount: "₱28,000.00",
		matchStatus: "Matched",
		date: "02/11/2026",
		notes: "Event completed. All service hours rendered.",
	},
	{
		id: "im-006",
		invoiceNo: "INV-2026-0008",
		poNumber: "PO-2026-0008",
		vendor: "GlobalMed Supplies",
		invoiceAmount: "₱12,300.00",
		receivedAmount: "₱10,800.00",
		matchStatus: "Partial",
		date: "02/20/2026",
		notes: "3 items on backorder. Partial delivery accepted.",
	},
	{
		id: "im-007",
		invoiceNo: "INV-2026-0009",
		poNumber: "",
		vendor: "FastTrack Logistics",
		invoiceAmount: "₱7,500.00",
		receivedAmount: "₱0.00",
		matchStatus: "Unmatched",
		date: "02/25/2026",
		notes: "Delivery receipt missing. Vendor follow-up required.",
	},
	{
		id: "im-008",
		invoiceNo: "INV-2026-0010",
		poNumber: "PO-2026-0002",
		vendor: "XYZ IT Solutions",
		invoiceAmount: "₱120,000.00",
		receivedAmount: "₱120,000.00",
		matchStatus: "Matched",
		date: "03/02/2026",
		notes: "Phase 1 partial billing. Accepted by IT head.",
	},
]

export const DEFAULT_DVS: DisbursementVoucher[] = [
	{
		id: "dv-001",
		dvNumber: "DV-2026-0001",
		payee: "ABC Office Supplies",
		purpose: "Payment for office furniture — PO-2026-0001",
		amount: "₱85,000.00",
		date: "01/20/2026",
		paymentMode: "Check",
		status: "Paid",
		type: "Manual",
		approvedBy: "Jose Reyes",
		notes: "Check no. 00123456.",
	},
	{
		id: "dv-002",
		dvNumber: "DV-2026-0002",
		payee: "Metro Print Services",
		purpose: "Payment for printing materials — PO-2026-0003",
		amount: "₱32,500.00",
		date: "01/28/2026",
		paymentMode: "Check",
		status: "Paid",
		type: "Manual",
		approvedBy: "Maria Santos",
		notes: "Check no. 00123457.",
	},
	{
		id: "dv-003",
		dvNumber: "DV-2026-0003",
		payee: "XYZ IT Solutions",
		purpose: "Advance payment — PO-2026-0002 Phase 1",
		amount: "₱120,000.00",
		date: "02/01/2026",
		paymentMode: "Bank Transfer",
		status: "For Approval",
		type: "Electronic",
		approvedBy: "",
		notes: "50% advance payment pending approval.",
	},
	{
		id: "dv-004",
		dvNumber: "DV-2026-0004",
		payee: "Sunshine Catering Co.",
		purpose: "Catering services — AGM 2026",
		amount: "₱28,000.00",
		date: "02/12/2026",
		paymentMode: "Cash",
		status: "Paid",
		type: "Manual",
		approvedBy: "Ana Cruz",
		notes: "Cash disbursed via petty cash fund.",
	},
	{
		id: "dv-005",
		dvNumber: "DV-2026-0005",
		payee: "GlobalMed Supplies",
		purpose: "Partial payment for medical supplies — PO-2026-0008",
		amount: "₱10,800.00",
		date: "02/22/2026",
		paymentMode: "Check",
		status: "Pending Review",
		type: "Manual",
		approvedBy: "",
		notes: "Only delivered items included. Balance on backorder.",
	},
	{
		id: "dv-006",
		dvNumber: "DV-2026-0006",
		payee: "PowerGen Corp.",
		purpose: "Generator rental — March 2026",
		amount: "₱45,000.00",
		date: "03/03/2026",
		paymentMode: "Check",
		status: "Draft",
		type: "Manual",
		approvedBy: "",
		notes: "Awaiting completion of service period.",
	},
	{
		id: "dv-007",
		dvNumber: "DV-2026-0007",
		payee: "CleanPro Services",
		purpose: "Monthly janitorial services — February 2026",
		amount: "₱18,000.00",
		date: "03/05/2026",
		paymentMode: "ADA",
		status: "Approved",
		type: "Electronic",
		approvedBy: "Roberto Tan",
		notes: "ADA disbursement via Land Bank.",
	},
	{
		id: "dv-008",
		dvNumber: "DV-2026-0008",
		payee: "SafeGuard Security Systems",
		purpose: "Down payment for CCTV installation — PO-2026-0007",
		amount: "₱87,500.00",
		date: "03/10/2026",
		paymentMode: "Bank Transfer",
		status: "For Approval",
		type: "Electronic",
		approvedBy: "",
		notes: "50% down payment. Subject to board approval.",
	},
]

export const DEFAULT_DISCREPANCIES: Discrepancy[] = [
	{
		id: "disc-001",
		refNumber: "DISC-2026-0001",
		poNumber: "PO-2026-0005",
		invoiceNo: "INV-2026-0005",
		type: "Quantity Variance",
		description: "15 units of computer peripherals not delivered; invoiced 50, received 35.",
		amount: "₱8,750.00",
		status: "Open",
		reportedDate: "02/09/2026",
		resolvedDate: "",
		notes: "Supplier notified. Awaiting replacement delivery.",
	},
	{
		id: "disc-002",
		refNumber: "DISC-2026-0002",
		poNumber: "PO-2026-0001",
		invoiceNo: "INV-2026-0001",
		type: "Quality Issue",
		description: "2 office chairs found defective upon receipt.",
		amount: "₱4,200.00",
		status: "Resolved",
		reportedDate: "01/13/2026",
		resolvedDate: "01/25/2026",
		notes: "Replacement chairs received and accepted.",
	},
	{
		id: "disc-003",
		refNumber: "DISC-2026-0003",
		poNumber: "PO-2026-0008",
		invoiceNo: "INV-2026-0008",
		type: "Price Variance",
		description: "Unit price on invoice differs from PO agreed price for glucometer strips.",
		amount: "₱1,500.00",
		status: "Under Review",
		reportedDate: "02/21/2026",
		resolvedDate: "",
		notes: "Procurement and supplier in discussion.",
	},
	{
		id: "disc-004",
		refNumber: "DISC-2026-0004",
		poNumber: "PO-2026-0002",
		invoiceNo: "INV-2026-0010",
		type: "Delivery Discrepancy",
		description: "Network switches delivered to wrong building. Re-delivery scheduled.",
		amount: "₱0.00",
		status: "Resolved",
		reportedDate: "03/03/2026",
		resolvedDate: "03/06/2026",
		notes: "Items relocated to IT server room. No financial impact.",
	},
	{
		id: "disc-005",
		refNumber: "DISC-2026-0005",
		poNumber: "",
		invoiceNo: "INV-2026-0007",
		type: "Other",
		description:
			"Invoice received from QuickFix Repairs with no matching PO. Possible unauthorized procurement.",
		amount: "₱12,400.00",
		status: "Escalated",
		reportedDate: "02/11/2026",
		resolvedDate: "",
		notes: "Escalated to Internal Audit. Hold on payment.",
	},
	{
		id: "disc-006",
		refNumber: "DISC-2026-0006",
		poNumber: "PO-2026-0006",
		invoiceNo: "INV-2026-0006",
		type: "Quantity Variance",
		description: "Catering provided for 110 pax but PO was for 120. Shortfall of 10 meals.",
		amount: "₱2,333.33",
		status: "Resolved",
		reportedDate: "02/12/2026",
		resolvedDate: "02/14/2026",
		notes: "Credit memo issued by supplier for shortfall.",
	},
]

// ─── Helpers ──────────────────────────────────────────────────────────────────

export function getStatusChip(status: string) {
	const s = status.toLowerCase()
	if (["paid", "approved", "matched"].includes(s))
		return "bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300"
	if (["for approval", "pending review"].includes(s))
		return "bg-amber-100 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300"
	if (["draft", "open"].includes(s))
		return "bg-slate-100 dark:bg-muted/65 text-slate-600 dark:text-slate-300"
	if (["with discrepancy", "discrepancy", "partial"].includes(s))
		return "bg-red-100 dark:bg-red-950/40 text-red-700 dark:text-red-300"
	if (["cancelled", "unmatched", "escalated"].includes(s))
		return "bg-red-100 dark:bg-red-950/40 text-red-700 dark:text-red-300"
	if (["under review", "in progress"].includes(s))
		return "bg-sky-100 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300"
	if (["resolved"].includes(s))
		return "bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300"
	return "bg-slate-100 dark:bg-muted/65 text-slate-600 dark:text-slate-300"
}

export function nextPoNumber(records: PurchaseOrder[]) {
	const max = records.reduce((m, r) => {
		const n = parseInt(r.poNumber.split("-").pop() ?? "0", 10)
		return n > m ? n : m
	}, 0)
	return `PO-2026-${String(max + 1).padStart(4, "0")}`
}

export function nextImNumber(records: InvoiceMatch[]) {
	const max = records.reduce((m, r) => {
		const n = parseInt(r.invoiceNo.split("-").pop() ?? "0", 10)
		return n > m ? n : m
	}, 0)
	return `INV-2026-${String(max + 1).padStart(4, "0")}`
}

export function nextDvNumber(records: DisbursementVoucher[]) {
	const max = records.reduce((m, r) => {
		const n = parseInt(r.dvNumber.split("-").pop() ?? "0", 10)
		return n > m ? n : m
	}, 0)
	return `DV-2026-${String(max + 1).padStart(4, "0")}`
}

export function nextDiscNumber(records: Discrepancy[]) {
	const max = records.reduce((m, r) => {
		const n = parseInt(r.refNumber.split("-").pop() ?? "0", 10)
		return n > m ? n : m
	}, 0)
	return `DISC-2026-${String(max + 1).padStart(4, "0")}`
}
