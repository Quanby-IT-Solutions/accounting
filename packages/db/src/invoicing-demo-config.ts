/** Stable, synthetic identities. No credentials or live registration claims. */
export const INVOICING_DEMO_COMPANIES = [
	{
		id: "b6fe9000-253a-4a80-9fa6-000000000001",
		key: "platform",
		name: "Quanby Platform Demo",
		tin: "123-456-700",
		regime: "vat",
		branches: ["Head Office"],
	},
	{
		id: "b6fe9000-253a-4a80-9fa6-000000000002",
		key: "north",
		name: "North Trading Demo",
		tin: "123-456-701",
		regime: "vat",
		branches: ["Head Office", "North Branch"],
	},
	{
		id: "b6fe9000-253a-4a80-9fa6-000000000003",
		key: "south",
		name: "South Services Demo",
		tin: "123-456-702",
		regime: "non_vat",
		branches: ["Head Office", "South Branch"],
	},
] as const

export const INVOICING_DEMO_USERS = [
	{
		id: "8b03e600-253a-4a80-9fa6-000000000001",
		email: "platform@demo.quanby.example",
		name: "Platform Demo Administrator",
		companyKey: "platform",
		admin: true,
		branchIndex: null,
	},
	{
		id: "8b03e600-253a-4a80-9fa6-000000000002",
		email: "admin@north.demo.quanby.example",
		name: "North Client Administrator",
		companyKey: "north",
		admin: true,
		branchIndex: null,
	},
	{
		id: "8b03e600-253a-4a80-9fa6-000000000003",
		email: "head-office@north.demo.quanby.example",
		name: "North Head Office Staff",
		companyKey: "north",
		admin: false,
		branchIndex: 0,
	},
	{
		id: "8b03e600-253a-4a80-9fa6-000000000004",
		email: "branch-1@north.demo.quanby.example",
		name: "North Branch Staff",
		companyKey: "north",
		admin: false,
		branchIndex: 1,
	},
	{
		id: "8b03e600-253a-4a80-9fa6-000000000005",
		email: "admin@south.demo.quanby.example",
		name: "South Client Administrator",
		companyKey: "south",
		admin: true,
		branchIndex: null,
	},
	{
		id: "8b03e600-253a-4a80-9fa6-000000000006",
		email: "head-office@south.demo.quanby.example",
		name: "South Head Office Staff",
		companyKey: "south",
		admin: false,
		branchIndex: 0,
	},
	{
		id: "8b03e600-253a-4a80-9fa6-000000000007",
		email: "branch-1@south.demo.quanby.example",
		name: "South Branch Staff",
		companyKey: "south",
		admin: false,
		branchIndex: 1,
	},
] as const

export function assertInvoicingDemoTarget(database: string) {
	if (database !== "invoicing")
		throw new Error("Demo seed requires the invoicing database; no changes made.")
}

export function demoBranchSeriesPrefix(documentType: string, branchIndex: number) {
	const codes: Record<string, string> = {
		sales_invoice: "SI",
		service_invoice: "SV",
		commercial_invoice: "CI",
		credit_memo: "CM",
		debit_memo: "DM",
		void_adjustment: "VD",
		refund_adjustment: "RF",
		correction: "CR",
		offline_sync_adjustment: "OF",
	}
	if (
		!codes[documentType] ||
		!Number.isInteger(branchIndex) ||
		branchIndex < 1 ||
		branchIndex > 999
	)
		throw new Error("Invalid demo branch series")
	return `${codes[documentType]}-B${String(branchIndex).padStart(3, "0")}-`
}
