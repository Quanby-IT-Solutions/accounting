// ─── Types ────────────────────────────────────────────────────────────────────

export type ARStatus = "Draft" | "Sent" | "Partially Paid" | "Paid" | "Overdue" | "Cancelled"
export type PaymentMode = "Check" | "Cash" | "Bank Transfer" | "ADA" | "Electronic"
export type PaymentCollectionStatus = "Received" | "Cleared" | "Bounced" | "Cancelled"
export type CreditMemoStatus = "Draft" | "Approved" | "Applied" | "Void"
export type CreditMemoReason = "Overpayment" | "Cancellation" | "Adjustment" | "Write-off"
export type OverdueAction =
	| "First Notice"
	| "Second Notice"
	| "Final Notice"
	| "For Collection"
	| "Written Off"
export type OverdueStatus = "Active" | "Under Follow-up" | "Settled" | "Written Off"
export type ARRecordType = "ar-invoice" | "payment" | "credit-memo" | "overdue"

export type ARInvoice = {
	id: string
	invoiceNo: string
	client: string
	description: string
	amount: string
	dateIssued: string
	dueDate: string
	paymentMode: PaymentMode
	status: ARStatus
	notes: string
}

export type PaymentCollection = {
	id: string
	receiptNo: string
	client: string
	invoiceRef: string
	amountReceived: string
	paymentDate: string
	paymentMode: PaymentMode
	status: PaymentCollectionStatus
	notes: string
}

export type CreditMemo = {
	id: string
	memoNo: string
	client: string
	invoiceRef: string
	reason: CreditMemoReason
	amount: string
	date: string
	status: CreditMemoStatus
	notes: string
}

export type OverdueAccount = {
	id: string
	refNo: string
	client: string
	invoiceRef: string
	daysPastDue: string
	amount: string
	lastPaymentDate: string
	action: OverdueAction
	status: OverdueStatus
	notes: string
}

// ─── Default Data ─────────────────────────────────────────────────────────────

export const DEFAULT_AR_INVOICES: ARInvoice[] = [
	{
		id: "ari-001",
		invoiceNo: "INV-AR-2026-0001",
		client: "DA Region III – Central Luzon",
		description: "Crop insurance premium billings – Q1 2026 (Rice & Corn)",
		amount: "₱350,000.00",
		dateIssued: "01/05/2026",
		dueDate: "02/05/2026",
		paymentMode: "Bank Transfer",
		status: "Paid",
		notes: "Fully settled via LBP on 02/03/2026.",
	},
	{
		id: "ari-002",
		invoiceNo: "INV-AR-2026-0002",
		client: "Magsasaka Multipurpose Cooperative",
		description: "Rice crop insurance renewal – 250 hectares",
		amount: "₱48,500.00",
		dateIssued: "01/12/2026",
		dueDate: "02/12/2026",
		paymentMode: "Check",
		status: "Overdue",
		notes: "First notice sent 02/15/2026. No response.",
	},
	{
		id: "ari-003",
		invoiceNo: "INV-AR-2026-0003",
		client: "BCDA – Bases Conversion Development Authority",
		description: "Insurance consultancy and assessment services",
		amount: "₱125,000.00",
		dateIssued: "01/20/2026",
		dueDate: "02/20/2026",
		paymentMode: "Bank Transfer",
		status: "Sent",
		notes: "",
	},
	{
		id: "ari-004",
		invoiceNo: "INV-AR-2026-0004",
		client: "NIA – National Irrigation Administration",
		description: "Livestock insurance premium – CY 2026",
		amount: "₱215,750.00",
		dateIssued: "02/01/2026",
		dueDate: "03/01/2026",
		paymentMode: "ADA",
		status: "Partially Paid",
		notes: "Partial payment of ₱100,000 received 02/20/2026.",
	},
	{
		id: "ari-005",
		invoiceNo: "INV-AR-2026-0005",
		client: "Agri-Sta. Rosa Farmers Association",
		description: "High-value crop insurance – Vegetables 2026",
		amount: "₱32,000.00",
		dateIssued: "02/05/2026",
		dueDate: "03/05/2026",
		paymentMode: "Cash",
		status: "Draft",
		notes: "",
	},
	{
		id: "ari-006",
		invoiceNo: "INV-AR-2026-0006",
		client: "PhilRice – Philippine Rice Research Institute",
		description: "Seed insurance premium – CY 2026 seed nurseries",
		amount: "₱98,000.00",
		dateIssued: "02/08/2026",
		dueDate: "03/08/2026",
		paymentMode: "Bank Transfer",
		status: "Sent",
		notes: "",
	},
	{
		id: "ari-007",
		invoiceNo: "INV-AR-2026-0007",
		client: "DA Cordillera Administrative Region",
		description: "Vegetable and upland crop insurance – CAR 2026",
		amount: "₱175,200.00",
		dateIssued: "02/10/2026",
		dueDate: "03/10/2026",
		paymentMode: "Bank Transfer",
		status: "Paid",
		notes: "",
	},
	{
		id: "ari-008",
		invoiceNo: "INV-AR-2026-0008",
		client: "Palayan City Farmers Federation",
		description: "Rice insurance premium – Dry season 2026",
		amount: "₱62,400.00",
		dateIssued: "02/15/2026",
		dueDate: "03/15/2026",
		paymentMode: "Check",
		status: "Overdue",
		notes: "Second notice scheduled.",
	},
	{
		id: "ari-009",
		invoiceNo: "INV-AR-2026-0009",
		client: "LANDBANK of the Philippines – Agri Lending",
		description: "Crop insurance endorsement fee – February batch",
		amount: "₱87,500.00",
		dateIssued: "02/20/2026",
		dueDate: "03/20/2026",
		paymentMode: "Electronic",
		status: "Sent",
		notes: "",
	},
	{
		id: "ari-010",
		invoiceNo: "INV-AR-2026-0010",
		client: "Maguindanao Farmers Alliance",
		description: "Corn and rice insurance – Bangsamoro region 2026",
		amount: "₱142,000.00",
		dateIssued: "03/01/2026",
		dueDate: "04/01/2026",
		paymentMode: "Bank Transfer",
		status: "Sent",
		notes: "",
	},
]

export const DEFAULT_PAYMENTS: PaymentCollection[] = [
	{
		id: "pay-001",
		receiptNo: "OR-2026-0001",
		client: "DA Region III – Central Luzon",
		invoiceRef: "INV-AR-2026-0001",
		amountReceived: "₱350,000.00",
		paymentDate: "02/03/2026",
		paymentMode: "Bank Transfer",
		status: "Cleared",
		notes: "LBP credit advice attached.",
	},
	{
		id: "pay-002",
		receiptNo: "OR-2026-0002",
		client: "NIA – National Irrigation Administration",
		invoiceRef: "INV-AR-2026-0004",
		amountReceived: "₱100,000.00",
		paymentDate: "02/20/2026",
		paymentMode: "ADA",
		status: "Cleared",
		notes: "Partial payment. Balance ₱115,750.",
	},
	{
		id: "pay-003",
		receiptNo: "OR-2026-0003",
		client: "DA Cordillera Administrative Region",
		invoiceRef: "INV-AR-2026-0007",
		amountReceived: "₱175,200.00",
		paymentDate: "02/28/2026",
		paymentMode: "Bank Transfer",
		status: "Cleared",
		notes: "",
	},
	{
		id: "pay-004",
		receiptNo: "OR-2026-0004",
		client: "Pangasinan Farmers Cooperative",
		invoiceRef: "INV-AR-2025-0045",
		amountReceived: "₱54,000.00",
		paymentDate: "03/02/2026",
		paymentMode: "Check",
		status: "Received",
		notes: "Check #12345 – BDO. Pending clearing.",
	},
	{
		id: "pay-005",
		receiptNo: "OR-2026-0005",
		client: "Agri-Sta. Rosa Farmers Association",
		invoiceRef: "INV-AR-2025-0048",
		amountReceived: "₱28,000.00",
		paymentDate: "03/05/2026",
		paymentMode: "Cash",
		status: "Received",
		notes: "",
	},
]

export const DEFAULT_CREDIT_MEMOS: CreditMemo[] = [
	{
		id: "cm-001",
		memoNo: "CM-2026-0001",
		client: "PhilRice – Philippine Rice Research Institute",
		invoiceRef: "INV-AR-2025-0038",
		reason: "Overpayment",
		amount: "₱12,500.00",
		date: "01/25/2026",
		status: "Applied",
		notes: "Excess payment applied to next billing cycle.",
	},
	{
		id: "cm-002",
		memoNo: "CM-2026-0002",
		client: "Magsasaka Multipurpose Cooperative",
		invoiceRef: "INV-AR-2025-0041",
		reason: "Cancellation",
		amount: "₱18,000.00",
		date: "02/10/2026",
		status: "Approved",
		notes: "Policy cancelled due to non-renewal. Refund processing.",
	},
	{
		id: "cm-003",
		memoNo: "CM-2026-0003",
		client: "LANDBANK of the Philippines – Agri Lending",
		invoiceRef: "INV-AR-2026-0009",
		reason: "Adjustment",
		amount: "₱5,750.00",
		date: "03/01/2026",
		status: "Draft",
		notes: "Rate adjustment correction.",
	},
]

export const DEFAULT_OVERDUE_ACCOUNTS: OverdueAccount[] = [
	{
		id: "od-001",
		refNo: "OD-2026-0001",
		client: "Magsasaka Multipurpose Cooperative",
		invoiceRef: "INV-AR-2026-0002",
		daysPastDue: "63",
		amount: "₱48,500.00",
		lastPaymentDate: "—",
		action: "Second Notice",
		status: "Under Follow-up",
		notes: "No response to first notice. Escalating.",
	},
	{
		id: "od-002",
		refNo: "OD-2026-0002",
		client: "Palayan City Farmers Federation",
		invoiceRef: "INV-AR-2026-0008",
		daysPastDue: "30",
		amount: "₱62,400.00",
		lastPaymentDate: "—",
		action: "First Notice",
		status: "Active",
		notes: "First notice sent 03/20/2026.",
	},
	{
		id: "od-003",
		refNo: "OD-2026-0003",
		client: "Kidapawan Agri Beneficiaries Union",
		invoiceRef: "INV-AR-2025-0055",
		daysPastDue: "120",
		amount: "₱95,000.00",
		lastPaymentDate: "10/15/2025",
		action: "For Collection",
		status: "Under Follow-up",
		notes: "Legal demand letter issued. Referred to legal unit.",
	},
]

// ─── Helpers ──────────────────────────────────────────────────────────────────

export function getARStatusChip(status: string): string {
	const map: Record<string, string> = {
		"Draft": "bg-gray-100 dark:bg-muted/65 text-gray-700 dark:text-slate-300",
		"Sent": "bg-blue-100 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300",
		"Partially Paid": "bg-yellow-100 dark:bg-yellow-950/40 text-yellow-700 dark:text-yellow-300",
		"Paid": "bg-green-100 dark:bg-green-950/40 text-green-700 dark:text-green-300",
		"Overdue": "bg-red-100 dark:bg-red-950/40 text-red-700 dark:text-red-300",
		"Cancelled": "bg-gray-100 dark:bg-muted/65 text-gray-500 dark:text-slate-400",
		"Received": "bg-sky-100 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300",
		"Cleared": "bg-green-100 dark:bg-green-950/40 text-green-700 dark:text-green-300",
		"Bounced": "bg-red-100 dark:bg-red-950/40 text-red-700 dark:text-red-300",
		"Approved": "bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300",
		"Applied": "bg-teal-100 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300",
		"Void": "bg-gray-100 dark:bg-muted/65 text-gray-500 dark:text-slate-400",
		"Active": "bg-orange-100 dark:bg-orange-950/40 text-orange-700 dark:text-orange-300",
		"Under Follow-up": "bg-yellow-100 dark:bg-yellow-950/40 text-yellow-700 dark:text-yellow-300",
		"Settled": "bg-green-100 dark:bg-green-950/40 text-green-700 dark:text-green-300",
		"Written Off": "bg-gray-100 dark:bg-muted/65 text-gray-500 dark:text-slate-400",
	}
	return map[status] ?? "bg-gray-100 dark:bg-muted/65 text-gray-700 dark:text-slate-300"
}

export function nextInvoiceNo(records: ARInvoice[]): string {
	const max = records.reduce((m, r) => {
		const n = parseInt(r.invoiceNo.split("-").pop() ?? "0", 10)
		return n > m ? n : m
	}, 0)
	return `INV-AR-2026-${String(max + 1).padStart(4, "0")}`
}

export function nextReceiptNo(records: PaymentCollection[]): string {
	const max = records.reduce((m, r) => {
		const n = parseInt(r.receiptNo.split("-").pop() ?? "0", 10)
		return n > m ? n : m
	}, 0)
	return `OR-2026-${String(max + 1).padStart(4, "0")}`
}

export function nextMemoNo(records: CreditMemo[]): string {
	const max = records.reduce((m, r) => {
		const n = parseInt(r.memoNo.split("-").pop() ?? "0", 10)
		return n > m ? n : m
	}, 0)
	return `CM-2026-${String(max + 1).padStart(4, "0")}`
}

export function nextOverdueRef(records: OverdueAccount[]): string {
	const max = records.reduce((m, r) => {
		const n = parseInt(r.refNo.split("-").pop() ?? "0", 10)
		return n > m ? n : m
	}, 0)
	return `OD-2026-${String(max + 1).padStart(4, "0")}`
}
