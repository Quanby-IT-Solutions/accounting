"use client"

import {
	SetupModulePage,
	type SetupRecord,
	type SetupRequirement,
} from "../components/setup-module-page"

const records: SetupRecord[] = [
	{
		id: "customer-walkin",
		referenceNo: "CUS-2026-0001",
		status: "Active",
		customerNo: "CUS-0001",
		type: "Walk-in",
		name: "Walk-in Customer",
		tin: "000-000-000-000",
		email: "walkin@quanby.local",
		phone: "+63 2 8000 0000",
		address: "Point-of-sale walk-in account",
		creditLimit: "0.00",
		arStatus: "Cash Only",
		isProtected: "Yes",
		notes: "Protected default customer for cash POS transactions.",
	},
	{
		id: "customer-juan",
		referenceNo: "CUS-2026-0002",
		status: "Active",
		customerNo: "CUS-0002",
		type: "Individual",
		name: "Juan Dela Cruz",
		tin: "123-456-789-000",
		email: "juan@example.com",
		phone: "+63 917 000 0001",
		address: "Quezon City, Metro Manila",
		creditLimit: "10000.00",
		arStatus: "Good Standing",
		isProtected: "No",
		notes: "Eligible for credit sale within limit.",
	},
	{
		id: "customer-abc",
		referenceNo: "CUS-2026-0003",
		status: "Active",
		customerNo: "CUS-0003",
		type: "Company",
		name: "ABC Trading Corp.",
		tin: "234-567-890-000",
		email: "ap@abctrading.test",
		phone: "+63 2 8888 0000",
		address: "Makati City, Metro Manila",
		creditLimit: "150000.00",
		arStatus: "Good Standing",
		isProtected: "No",
		notes: "Corporate AR customer.",
	},
	{
		id: "customer-maria",
		referenceNo: "CUS-2026-0004",
		status: "For Review",
		customerNo: "CUS-0004",
		type: "Individual",
		name: "Maria Santos",
		tin: "345-678-901-000",
		email: "maria@example.com",
		phone: "+63 917 000 0004",
		address: "Pasig City, Metro Manila",
		creditLimit: "0.00",
		arStatus: "Cash Only",
		isProtected: "No",
		notes: "TIN and address under review before named invoice use.",
	},
	{
		id: "customer-government",
		referenceNo: "CUS-2026-0005",
		status: "Active",
		customerNo: "CUS-0005",
		type: "Government",
		name: "City Procurement Office",
		tin: "456-789-012-000",
		email: "procurement@example.gov.ph",
		phone: "+63 2 8888 0005",
		address: "City Hall Complex",
		creditLimit: "250000.00",
		arStatus: "Watchlist",
		isProtected: "No",
		notes: "Government account requires follow-up before new credit sale.",
	},
]

function customerComplete(row: SetupRecord) {
	return ["customerNo", "name", "tin", "email", "phone", "address"].every(key => row[key]?.trim())
}

function buildRequirements(rows: SetupRecord[]): SetupRequirement[] {
	const active = rows.filter(row => row.status === "Active")
	const walkIn = active.find(row => row.type === "Walk-in")
	return [
		{
			label: "Protected walk-in customer",
			detail: "Cash POS sales have a protected default walk-in customer.",
			met: Boolean(walkIn && walkIn.isProtected === "Yes" && customerComplete(walkIn)),
		},
		{
			label: "Required customer details",
			detail: "Active customers include TIN, email, phone, and address.",
			met: active.every(customerComplete),
		},
		{
			label: "Unique customer numbers",
			detail: "Customer numbers identify one customer record.",
			met: new Set(rows.map(row => row.customerNo)).size === rows.length,
		},
		{
			label: "Credit control assigned",
			detail: "Active customers have AR status and credit limit.",
			met: active.every(
				row => String(row.arStatus ?? "").trim().length > 0 && Number(row.creditLimit ?? 0) >= 0
			),
		},
	]
}

export default function CustomersPage() {
	return (
		<SetupModulePage
			title="Customers"
			shortTitle="Customer"
			description="Maintain customer master records, protected walk-in customer, BIR-facing details, and credit-sale eligibility."
			category="Setup"
			accessCapability="setup.customers"
			prefix="CUS"
			records={records}
			columns={[
				{ key: "customerNo", label: "Customer No.", subKey: "name" },
				{ key: "type", label: "Type", subKey: "isProtected" },
				{ key: "tin", label: "TIN", subKey: "address" },
				{ key: "creditLimit", label: "Credit Limit", subKey: "arStatus", format: "currency" },
				{ key: "email", label: "Contact", subKey: "phone" },
			]}
			fields={[
				{ key: "customerNo", label: "Customer No.", required: true },
				{
					key: "type",
					label: "Customer Type",
					type: "select",
					options: ["Walk-in", "Individual", "Company", "Government"],
					required: true,
				},
				{ key: "name", label: "Customer Name", required: true },
				{ key: "tin", label: "TIN", required: true },
				{ key: "email", label: "Email", required: true },
				{ key: "phone", label: "Phone", required: true },
				{ key: "address", label: "Address", type: "textarea", required: true },
				{ key: "creditLimit", label: "Credit Limit", type: "number", required: true },
				{
					key: "arStatus",
					label: "AR Status",
					type: "select",
					options: ["Cash Only", "Good Standing", "Watchlist", "Blocked"],
					required: true,
				},
				{
					key: "isProtected",
					label: "Protected",
					type: "select",
					options: ["Yes", "No"],
					required: true,
				},
				{ key: "notes", label: "Notes", type: "textarea" },
			]}
			metrics={rows => [
				{ label: "Customers", value: String(rows.length), detail: "Total customer records." },
				{
					label: "Active",
					value: String(rows.filter(row => row.status === "Active").length),
					detail: "Customers available for sales and AR.",
				},
				{
					label: "Credit Eligible",
					value: String(rows.filter(row => row.arStatus === "Good Standing").length),
					detail: "Customers eligible for credit sale.",
				},
				{
					label: "Review Items",
					value: String(
						rows.filter(row => row.status === "For Review" || row.arStatus === "Watchlist").length
					),
					detail: "Customers needing review or follow-up.",
				},
			]}
			requirements={buildRequirements}
			previewSections={[
				{
					title: "Customer Identity",
					fields: ["customerNo", "type", "name", "tin", "isProtected"],
				},
				{ title: "Contact", fields: ["email", "phone", "address"] },
				{ title: "Receivable Controls", fields: ["creditLimit", "arStatus", "notes"] },
			]}
			validationNotes={[
				"Customer number, name, TIN, email, phone, and address are required.",
				"Customer number must be unique.",
				"Credit limit cannot be negative, and blocked customers cannot be used for credit sale.",
			]}
			auditEvents={[
				"Create, edit, activate, archive, and restore customer records.",
				"Credit status, credit limit, and protected customer changes.",
				"Blocked credit-sale attempts and customer exports.",
			]}
			seedNotes={[
				"Seed includes protected Walk-in Customer.",
				"Seed includes individual, corporate, government, watchlist, and review examples.",
				"Seed customer records include TIN, contact, address, credit limit, and AR status.",
			]}
			linkedActions={[
				{
					label: "Sales Invoice / OR",
					href: "/accounting/sales-invoice-official-receipt",
					note: "Customers appear on invoices and receipts.",
				},
				{
					label: "Accounts Receivable",
					href: "/accounting/accounts-receivable",
					note: "Credit customers feed AR invoices and collections.",
				},
				{
					label: "Payments",
					href: "/accounting/payments",
					note: "Collections and tenders can be traced to customers.",
				},
			]}
			defaultDraft={{
				status: "Draft",
				type: "Individual",
				creditLimit: "0.00",
				arStatus: "Cash Only",
				isProtected: "No",
			}}
			validateDraft={(draft, rows) => {
				const duplicate = rows.some(
					row => row.customerNo === draft.customerNo && row.id !== draft.id
				)
				if (duplicate) return "Customer number must be unique."
				if (Number(draft.creditLimit) < 0) return "Credit limit cannot be negative."
				if (draft.type === "Walk-in" && draft.isProtected !== "Yes") {
					return "Walk-in customer must be protected."
				}
				return null
			}}
		/>
	)
}
