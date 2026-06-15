"use client"

import { useCallback, useState } from "react"

import {
	SetupModulePage,
	type SetupRecord,
	type SetupRequirement,
} from "../components/setup-module-page"

type ItemsResponse = {
	records?: SetupRecord[]
	taxCodes?: string[]
	accounts?: string[]
}

async function saveItem(draft: SetupRecord, mode: "create" | "edit"): Promise<string | null> {
	const res = await fetch("/api/v1/products-services", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ ...draft, mode }),
	})
	const data = (await res.json()) as { message?: string }
	if (!res.ok) return data.message ?? "Failed to save item."
	return null
}

async function archiveItem(record: SetupRecord): Promise<string | null> {
	return saveItem({ ...record, status: "Archived" }, "edit")
}

const records: SetupRecord[] = [
	{
		id: "product-demo",
		referenceNo: "PS-2026-0001",
		status: "Active",
		sku: "SKU-DEMO",
		barcode: "480000000001",
		name: "VATable Retail Item",
		description: "Sample VATable product or service",
		type: "Product",
		unit: "each",
		unitPrice: "1250.00",
		cost: "650.00",
		taxCode: "VAT12 - VAT 12%",
		salesAccount: "4000 - Sales Revenue",
		inventoryAccount: "1300 - Inventory",
		cogsAccount: "5000 - Cost of Sales",
		discountable: "Yes",
		notes: "Default VATable item used by seeded sales.",
	},
	{
		id: "product-exempt",
		referenceNo: "PS-2026-0002",
		status: "Active",
		sku: "SKU-EXEMPT",
		barcode: "480000000002",
		name: "VAT-exempt Medicine",
		description: "VAT-exempt demonstration item",
		type: "Product",
		unit: "box",
		unitPrice: "850.00",
		cost: "420.00",
		taxCode: "VATEX - VAT Exempt",
		salesAccount: "4000 - Sales Revenue",
		inventoryAccount: "1300 - Inventory",
		cogsAccount: "5000 - Cost of Sales",
		discountable: "Yes",
		notes: "Feeds exempt sales reporting.",
	},
	{
		id: "service-zero",
		referenceNo: "PS-2026-0003",
		status: "Active",
		sku: "SVC-ZERO",
		barcode: "SVC-ZERO",
		name: "Zero-rated Export Service",
		description: "Zero-rated service revenue sample",
		type: "Service",
		unit: "package",
		unitPrice: "5000.00",
		cost: "0.00",
		taxCode: "ZERO - Zero Rated",
		salesAccount: "4010 - Service Revenue",
		inventoryAccount: "1300 - Inventory",
		cogsAccount: "5000 - Cost of Sales",
		discountable: "No",
		notes: "Service example for zero-rated sales.",
	},
	{
		id: "service-setup",
		referenceNo: "PS-2026-0004",
		status: "For Review",
		sku: "SVC-SETUP",
		barcode: "SVC-SETUP",
		name: "Implementation Setup Fee",
		description: "Professional setup and onboarding service",
		type: "Service",
		unit: "engagement",
		unitPrice: "25000.00",
		cost: "0.00",
		taxCode: "VAT12 - VAT 12%",
		salesAccount: "4010 - Service Revenue",
		inventoryAccount: "1300 - Inventory",
		cogsAccount: "5000 - Cost of Sales",
		discountable: "No",
		notes: "Review service-account mapping before production use.",
	},
	{
		id: "product-training",
		referenceNo: "PS-2026-0005",
		status: "Archived",
		sku: "SKU-TRAIN",
		barcode: "480000000003",
		name: "Training Item",
		description: "Inactive sample item for form/status testing",
		type: "Product",
		unit: "each",
		unitPrice: "100.00",
		cost: "20.00",
		taxCode: "NONVAT - Non-VAT",
		salesAccount: "4000 - Sales Revenue",
		inventoryAccount: "1300 - Inventory",
		cogsAccount: "5000 - Cost of Sales",
		discountable: "Yes",
		notes: "Archived training product.",
	},
]

function hasMappings(row: SetupRecord) {
	return [
		"barcode",
		"description",
		"taxCode",
		"salesAccount",
		"inventoryAccount",
		"cogsAccount",
	].every(key => row[key]?.trim())
}

function buildRequirements(rows: SetupRecord[]): SetupRequirement[] {
	const active = rows.filter(row => row.status === "Active")
	return [
		{
			label: "Active sellable item",
			detail: "At least one active product/service can be used on sales invoice lines.",
			met: active.length > 0,
		},
		{
			label: "Tax and account mappings",
			detail: "Active sellable items include tax, sales, inventory, and COGS mappings.",
			met: active.every(hasMappings),
		},
		{
			label: "Price and cost valid",
			detail: "Active item prices and costs are not negative.",
			met: active.every(row => Number(row.unitPrice) >= 0 && Number(row.cost) >= 0),
		},
		{
			label: "Unique SKU and barcode",
			detail: "SKU and barcode values are unique across the catalog.",
			met:
				new Set(rows.map(row => row.sku)).size === rows.length &&
				new Set(rows.map(row => row.barcode)).size === rows.length,
		},
	]
}

export default function ProductsServicesPage() {
	const [taxCodeOptions, setTaxCodeOptions] = useState<string[]>([])
	const [accountOptions, setAccountOptions] = useState<string[]>([])

	const loadItems = useCallback(async (): Promise<SetupRecord[]> => {
		const res = await fetch("/api/v1/products-services")
		if (!res.ok) return []
		const data = (await res.json()) as ItemsResponse
		setTaxCodeOptions(data.taxCodes ?? [])
		setAccountOptions(data.accounts ?? [])
		return data.records ?? []
	}, [])

	return (
		<SetupModulePage
			title="Products and Services"
			shortTitle="Item"
			description="Maintain sellable products and services with required tax, sales, inventory, and COGS mappings."
			category="Optional"
			accessCapability="setup.products_services"
			prefix="PS"
			records={records}
			columns={[
				{ key: "sku", label: "SKU", subKey: "barcode" },
				{ key: "name", label: "Product / Service", subKey: "description" },
				{ key: "type", label: "Type", subKey: "unit" },
				{ key: "unitPrice", label: "Price", subKey: "cost", format: "currency" },
				{ key: "taxCode", label: "Tax Code", subKey: "salesAccount" },
			]}
			fields={[
				{ key: "sku", label: "SKU", required: true },
				{ key: "barcode", label: "Barcode", required: true },
				{ key: "name", label: "Product / Service Name", required: true },
				{ key: "description", label: "Description", type: "textarea", required: true },
				{
					key: "type",
					label: "Type",
					type: "select",
					options: ["Product", "Service", "Fee"],
					required: true,
				},
				{ key: "unit", label: "Unit", required: true },
				{ key: "unitPrice", label: "Unit Price", type: "number", required: true },
				{ key: "cost", label: "Cost", type: "number", required: true },
				{
					key: "taxCode",
					label: "Tax Code",
					type: "select",
					required: true,
				},
				{ key: "salesAccount", label: "Sales Account", type: "select", required: true },
				{ key: "inventoryAccount", label: "Inventory Account", type: "select", required: true },
				{ key: "cogsAccount", label: "COGS Account", type: "select", required: true },
				{
					key: "discountable",
					label: "Discountable",
					type: "select",
					options: ["Yes", "No"],
					required: true,
				},
				{ key: "notes", label: "Notes", type: "textarea" },
			]}
			metrics={rows => [
				{
					label: "Items",
					value: String(rows.length),
					detail: "Total product and service records.",
				},
				{
					label: "Active",
					value: String(rows.filter(row => row.status === "Active").length),
					detail: "Items available for sales invoices.",
				},
				{
					label: "Mapped",
					value: String(rows.filter(row => hasMappings(row)).length),
					detail: "Items with tax and accounting mappings.",
				},
				{
					label: "Review Items",
					value: String(rows.filter(row => row.status === "For Review").length),
					detail: "Items waiting for setup/accounting review.",
				},
			]}
			requirements={buildRequirements}
			previewSections={[
				{
					title: "Item Identity",
					fields: ["sku", "barcode", "name", "description", "type", "unit"],
				},
				{ title: "Pricing", fields: ["unitPrice", "cost", "discountable"] },
				{
					title: "Mappings",
					fields: ["taxCode", "salesAccount", "inventoryAccount", "cogsAccount", "notes"],
				},
			]}
			validationNotes={[
				"SKU, barcode, description, tax code, and account mappings are required.",
				"Price and cost cannot be negative.",
				"SKU and barcode must be unique.",
			]}
			auditEvents={[
				"Create, edit, activate, archive, and restore item records.",
				"Price, tax, and account mapping changes.",
				"Blocked archive attempts for items referenced by open transactions.",
			]}
			seedNotes={[
				"Seed includes VATable, exempt, zero-rated, service, and archived training records.",
				"Seed items satisfy barcode, description, tax, sales, inventory, and COGS requirements.",
				"Seed items are mapped to the seeded Chart of Accounts.",
			]}
			linkedActions={[
				{
					label: "Tax Configuration",
					href: "/accounting/tax-configuration",
					note: "Tax codes drive VAT treatment.",
				},
				{
					label: "Chart of Accounts",
					href: "/accounting/chart-of-accounts",
					note: "Posting accounts are required for sale lines.",
				},
				{
					label: "Sales Invoice / OR",
					href: "/accounting/sales-invoice-official-receipt",
					note: "Active items are selected on invoice lines.",
				},
			]}
			initialLoad={loadItems}
			onSave={saveItem}
			onArchive={archiveItem}
			fieldOptions={{
				taxCode: taxCodeOptions,
				salesAccount: accountOptions,
				inventoryAccount: accountOptions,
				cogsAccount: accountOptions,
			}}
			defaultDraft={{
				status: "Draft",
				type: "Product",
				unit: "each",
				unitPrice: "0.00",
				cost: "0.00",
				discountable: "Yes",
			}}
			validateDraft={(draft, rows) => {
				const duplicate = rows.some(
					row => row.id !== draft.id && (row.sku === draft.sku || row.barcode === draft.barcode)
				)
				if (duplicate) return "SKU and barcode must be unique."
				if (Number(draft.unitPrice) < 0 || Number(draft.cost) < 0) {
					return "Price and cost cannot be negative."
				}
				return null
			}}
		/>
	)
}
