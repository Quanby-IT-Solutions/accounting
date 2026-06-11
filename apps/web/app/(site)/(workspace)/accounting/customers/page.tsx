"use client"

import {
	SetupModulePage,
	type SetupRecord,
	type SetupRequirement,
} from "../components/setup-module-page"

const records: SetupRecord[] = [
	{
		id: "cust-walkin",
		referenceNo: "CUST-2026-0001",
		status: "Active",
		customerNo: "WALK-IN",
		type: "Walk-in",
		name: "Walk-in Customer",
		tin: "",
		email: "",
		phone: "",
		address: "",
		creditLimit: "0.00",
		arStatus: "Cash Only",
		isProtected: "Yes",
		notes: "Default POS customer for unnamed receipts. Protected.",
	},
	{
		id: "cust-ind-001",
		referenceNo: "CUST-2026-0002",
		status: "Active",
		customerNo: "CUST-IND-001",
		type: "Individual",
		name: "Juan dela Cruz",
		tin: "123-456-789-000",
		email: "juan.delacruz@email.com",
		phone: "+63 912 345 6789",
		address: "123 Rizal St., Quezon City, Metro Manila",
		creditLimit: "10000.00",
		arStatus: "Good Standing",
		isProtected: "No",
		notes: "Supports named sales invoice and AR collections.",
	},
	{
		id: "cust-corp-001",
		referenceNo: "CUST-2026-0003",
		status: "Active",
		customerNo: "CUST-CORP-001",
		type: "Company",
		name: "ABC Trading Corporation",
		tin: "987-654-321-000",
		email: "accounting@abctrading.com.ph",
		phone: "+63 2 8123 4567",
		address: "456 Ayala Ave., Makati City, Metro Manila",
		creditLimit: "150000.00",
		arStatus: "Good Standing",
		isProtected: "No",
		notes: "Key corporate account. Monthly billing cycle.",
	},
	{
		id: "cust-govt-001",
		referenceNo: "CUST-2026-0004",
		status: "Active",
		customerNo: "CUST-GOVT-001",
		type: "Government",
		name: "Department of Finance",
		tin: "000-000-001-000",
		email: "procurement@dof.gov.ph",
		phone: "+63 2 8523 9999",
		address: "BSP Complex, Roxas Blvd., Manila",
		creditLimit: "1000000.00",
		arStatus: "Good Standing",
		isProtected: "No",
		notes: "Government agency. VAT-exempt transactions.",
	},
	{
		id: "cust-ind-002",
		referenceNo: "CUST-2026-0005",
		status: "Active",
		customerNo: "CUST-IND-002",
		type: "Individual",
		name: "Maria Santos",
		tin: "456-789-123-000",
		email: "maria.santos@email.com",
		phone: "+63 917 654 3210",
		address: "789 Bonifacio St., Cebu City",
		creditLimit: "5000.00",
		arStatus: "Watchlist",
		isProtected: "No",
		notes: "On watchlist due to delayed payments in Q1 2026.",
	},
	{
		id: "cust-corp-002",
		referenceNo: "CUST-2026-0006",
		status: "Active",
		customerNo: "CUST-CORP-002",
		type: "Company",
		name: "XYZ Enterprises Inc.",
		tin: "321-654-987-000",
		email: "ar@xyzenterprises.com",
		phone: "+63 2 8987 6543",
		address: "321 EDSA, Mandaluyong City",
		creditLimit: "0.00",
		arStatus: "Blocked",
		isProtected: "No",
		notes: "Blocked due to unpaid invoices exceeding 90 days.",
	},
	{
		id: "cust-arch-001",
		referenceNo: "CUST-2026-0007",
		status: "Archived",
		customerNo: "CUST-OLD-001",
		type: "Company",
		name: "Closed Company Ltd.",
		tin: "111-222-333-000",
		email: "info@closedcompany.com",
		phone: "+63 2 8000 0000",
		address: "1 Defunct St., Manila",
		creditLimit: "0.00",
		arStatus: "Cash Only",
		isProtected: "No",
		notes: "Company dissolved. Archived.",
	},
]

async function loadCustomers(): Promise<SetupRecord[]> {
	const res = await fetch("/api/v1/customers")
	if (!res.ok) return []
	const data = (await res.json()) as { records?: SetupRecord[] }
	const loaded = data.records ?? []
	const existingNos = new Set(loaded.map(r => r.customerNo))
	const missing = records.filter(r => !existingNos.has(r.customerNo))
	if (missing.length > 0) {
		for (const record of missing) {
			await fetch("/api/v1/customers", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ ...record, mode: "create" }),
			})
		}
		const res2 = await fetch("/api/v1/customers")
		if (!res2.ok) return []
		const data2 = (await res2.json()) as { records?: SetupRecord[] }
		return data2.records ?? []
	}
	return loaded
}

async function saveCustomer(draft: SetupRecord, mode: "create" | "edit"): Promise<string | null> {
	const res = await fetch("/api/v1/customers", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ ...draft, mode }),
	})
	const data = (await res.json()) as { message?: string }
	if (!res.ok) return data.message ?? "Failed to save customer."
	return null
}

async function archiveCustomer(record: SetupRecord): Promise<string | null> {
	return saveCustomer({ ...record, status: "Archived" }, "edit")
}

function buildRequirements(rows: SetupRecord[]): SetupRequirement[] {
	const active = rows.filter(r => r.status === "Active")
	const nonWalkIn = active.filter(r => r.type !== "Walk-in")
	return [
		{
			label: "Protected walk-in customer",
			detail: "A protected walk-in customer exists for cash POS sales.",
			met: active.some(r => r.type === "Walk-in" && r.isProtected === "Yes"),
		},
		{
			label: "Active sellable customers",
			detail: "At least one active customer available for named transactions.",
			met: nonWalkIn.length > 0,
		},
		{
			label: "Required customer details",
			detail: "Non-walk-in customers have TIN, email, phone, and address.",
			met: nonWalkIn.every(
				r =>
					Boolean(r.tin?.trim()) &&
					Boolean(r.email?.trim()) &&
					Boolean(r.phone?.trim()) &&
					Boolean(r.address?.trim())
			),
		},
		{
			label: "Credit control assigned",
			detail: "Active customers have AR status and a valid credit limit.",
			met: active.every(
				r => Boolean(r.arStatus?.trim()) && Number(r.creditLimit ?? 0) >= 0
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
			prefix="CUST"
			records={records}
			columns={[
				{ key: "customerNo", label: "Customer No.", subKey: "type" },
				{ key: "name", label: "Name", subKey: "arStatus" },
				{ key: "email", label: "Email", subKey: "phone" },
				{ key: "creditLimit", label: "Credit Limit", format: "currency" },
			]}
			fields={[
				{
					key: "customerNo",
					label: "Customer No.",
					required: true,
					placeholder: "e.g. CUST-2026-001",
				},
				{
					key: "type",
					label: "Customer Type",
					type: "select",
					required: true,
					options: ["Walk-in", "Individual", "Company", "Government"],
				},
				{
					key: "name",
					label: "Customer Name",
					required: true,
					placeholder: "Full name or company name",
				},
				{ key: "tin", label: "TIN", placeholder: "e.g. 123-456-789-000" },
				{ key: "email", label: "Email", placeholder: "e.g. customer@email.com" },
				{ key: "phone", label: "Phone", placeholder: "e.g. +63 912 345 6789" },
				{
					key: "address",
					label: "Address",
					type: "textarea",
					placeholder: "Full billing address",
				},
				{ key: "creditLimit", label: "Credit Limit", type: "number", placeholder: "0.00" },
				{
					key: "arStatus",
					label: "AR Status",
					type: "select",
					required: true,
					options: ["Cash Only", "Good Standing", "Watchlist", "Blocked"],
				},
				{ key: "notes", label: "Notes", type: "textarea" },
			]}
			metrics={rows => [
				{
					label: "Customers",
					value: String(rows.length),
					detail: "Total customer records.",
				},
				{
					label: "Active",
					value: String(rows.filter(r => r.status === "Active").length),
					detail: "Active customers available for transactions.",
				},
				{
					label: "Cash Only",
					value: String(
						rows.filter(r => r.status === "Active" && r.arStatus === "Cash Only").length
					),
					detail: "Active customers limited to cash transactions.",
				},
				{
					label: "Blocked",
					value: String(rows.filter(r => r.arStatus === "Blocked").length),
					detail: "Customers blocked from credit sales.",
				},
			]}
			requirements={buildRequirements}
			previewSections={[
				{ title: "Customer Identity", fields: ["customerNo", "type", "name", "isProtected"] },
				{ title: "Contact", fields: ["tin", "email", "phone", "address"] },
				{ title: "Receivable Controls", fields: ["creditLimit", "arStatus", "notes"] },
			]}
			validationNotes={[
				"Customer number must be unique per company.",
				"TIN, email, phone, and address are required for non-walk-in customers.",
				"Protected walk-in customer cannot be archived.",
				"Blocked customers are restricted from credit sales.",
				"Credit limit must be zero or a positive value.",
			]}
			auditEvents={[
				"Create, edit, archive, and restore customer records.",
				"AR status changes: Cash Only, Good Standing, Watchlist, Blocked.",
				"Credit limit updates and walk-in protection changes.",
			]}
			seedNotes={[
				"Seed includes a protected walk-in customer for POS cash sales.",
				"Seed includes individual, company, and government customer types.",
				"Seed includes watchlist and blocked examples for AR status coverage.",
				"Seed includes one archived customer for status tab coverage.",
			]}
			linkedActions={[
				{
					label: "Sales Invoice / OR",
					href: "/accounting/sales-invoice-official-receipt",
					note: "Customers are selected on sales transactions.",
				},
				{
					label: "Accounts Receivable",
					href: "/accounting/accounts-receivable",
					note: "Credit customers appear in the AR subsidiary ledger.",
				},
				{
					label: "Payments",
					href: "/accounting/payments",
					note: "Collections and tenders can be traced to customers.",
				},
			]}
			canArchive={record => {
				if (record.isProtected === "Yes")
					return "Protected walk-in customer cannot be archived."
				return null
			}}
			initialLoad={loadCustomers}
			onSave={saveCustomer}
			onArchive={archiveCustomer}
			defaultDraft={{
				status: "Active",
				type: "Individual",
				arStatus: "Cash Only",
				creditLimit: "0.00",
			}}
			validateDraft={draft => {
				if (!draft.customerNo?.trim()) return "Customer number is required."
				if (!draft.name?.trim()) return "Customer name is required."
				if (draft.type !== "Walk-in") {
					if (!draft.tin?.trim()) return "TIN is required."
					if (!draft.email?.trim()) return "Email is required."
					if (!draft.phone?.trim()) return "Phone is required."
					if (!draft.address?.trim()) return "Address is required."
				}
				if (
					draft.creditLimit !== undefined &&
					draft.creditLimit !== "" &&
					Number(draft.creditLimit) < 0
				)
					return "Credit limit cannot be negative."
				return null
			}}
		/>
	)
}
