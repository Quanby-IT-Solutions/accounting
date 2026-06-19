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
	issuingScope?: IssuingScope
	allowedItemTypes?: ItemTypeLabel[]
}

type IssuingScope = "goods_only" | "services_only" | "goods_and_services"
type ItemTypeLabel = "Product" | "Service" | "Fee"

const ALL_ITEM_TYPES: ItemTypeLabel[] = ["Product", "Service", "Fee"]

function isItemType(value: string): value is ItemTypeLabel {
	return ALL_ITEM_TYPES.includes(value as ItemTypeLabel)
}

function defaultTypeForScope(scope: IssuingScope): ItemTypeLabel {
	return scope === "services_only" ? "Service" : "Product"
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
		inventoryAccount: "",
		cogsAccount: "",
		discountable: "No",
		notes: "Service example for zero-rated sales.",
	},
	{
		id: "service-setup",
		referenceNo: "PS-2026-0004",
		status: "Active",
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
		inventoryAccount: "",
		cogsAccount: "",
		discountable: "No",
		notes: "Review service-account mapping before production use.",
	},
	{
		id: "fee-late",
		referenceNo: "PS-2026-0005",
		status: "For Review",
		sku: "FEE-LATE",
		barcode: "FEE-LATE",
		name: "Late Payment Fee",
		description: "Administrative fee sample",
		type: "Fee",
		unit: "charge",
		unitPrice: "250.00",
		cost: "0.00",
		taxCode: "NONVAT - Non-VAT",
		salesAccount: "4010 - Service Revenue",
		inventoryAccount: "",
		cogsAccount: "",
		discountable: "No",
		notes: "Fee example for scope validation.",
	},
	{
		id: "product-training",
		referenceNo: "PS-2026-0006",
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
	const baseMapped = ["barcode", "description", "taxCode", "salesAccount"].every(key =>
		row[key]?.trim()
	)
	if (row.type !== "Product") return baseMapped
	return baseMapped && ["inventoryAccount", "cogsAccount"].every(key => row[key]?.trim())
}

function isCompatibleType(row: SetupRecord, allowedItemTypes: ItemTypeLabel[]) {
	const type = row.type
	if (!type) return false
	return isItemType(type) && allowedItemTypes.includes(type)
}

function buildRequirements(
	rows: SetupRecord[],
	allowedItemTypes: ItemTypeLabel[]
): SetupRequirement[] {
	const active = rows.filter(row => row.status === "Active")
	return [
		{
			label: "Active sellable item",
			detail: "At least one active item matches the company issuing scope.",
			met: active.some(row => isCompatibleType(row, allowedItemTypes)),
		},
		{
			label: "Tax and account mappings",
			detail: "Active items include tax and sales mappings; Products also include inventory and COGS.",
			met: active.every(hasMappings),
		},
		{
			label: "Issuing scope compatible",
			detail: "Active item types are allowed by the company issuing scope.",
			met: active.every(row => isCompatibleType(row, allowedItemTypes)),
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
	const [issuingScope, setIssuingScope] = useState<IssuingScope>("goods_and_services")
	const [allowedItemTypes, setAllowedItemTypes] = useState<ItemTypeLabel[]>(ALL_ITEM_TYPES)

	const loadItems = useCallback(async (): Promise<SetupRecord[]> => {
		const res = await fetch("/api/v1/products-services")
		if (!res.ok) return []
		const data = (await res.json()) as ItemsResponse
		setTaxCodeOptions(data.taxCodes ?? [])
		setAccountOptions(data.accounts ?? [])
		setIssuingScope(data.issuingScope ?? "goods_and_services")
		setAllowedItemTypes(data.allowedItemTypes?.filter(isItemType) ?? ALL_ITEM_TYPES)
		return data.records ?? []
	}, [])

	return (
		<SetupModulePage
			title="Products and Services"
			shortTitle="Item"
			description="Maintain sellable products and services with issuing-scope rules, tax setup, and required posting mappings."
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
					options: allowedItemTypes,
					required: true,
				},
				{ key: "unit", label: "Unit", required: true },
				{ key: "unitPrice", label: "Unit Price", type: "number", required: true },
				{ key: "cost", label: "Cost", type: "number", required: true },
				{
					key: "taxCode",
					label: "Tax Code",
					type: "select",
				},
				{ key: "salesAccount", label: "Sales Account", type: "select" },
				{ key: "inventoryAccount", label: "Inventory Account", type: "select" },
				{ key: "cogsAccount", label: "COGS Account", type: "select" },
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
					detail: "Items with required tax and account mappings for their type.",
				},
				{
					label: "Review Items",
					value: String(rows.filter(row => row.status === "For Review").length),
					detail: "Items waiting for setup/accounting review.",
				},
			]}
			requirements={rows => buildRequirements(rows, allowedItemTypes)}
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
				"Active items must match the company issuing scope.",
				"Active items require tax code and sales account; Products also require inventory and COGS.",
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
				"Seed Products include inventory and COGS; seeded Services rely on sales and tax mappings only.",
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
				type: defaultTypeForScope(issuingScope),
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
				if (draft.status === "Active") {
					if (!isCompatibleType(draft, allowedItemTypes)) {
						return `${draft.type || "This item type"} cannot be active for the company issuing scope.`
					}
					if (!draft.taxCode?.trim()) return "Tax code is required before an item can be active."
					if (!draft.salesAccount?.trim()) {
						return "Sales account is required before an item can be active."
					}
					if (draft.type === "Product") {
						if (!draft.inventoryAccount?.trim()) {
							return "Inventory account is required before a Product can be active."
						}
						if (!draft.cogsAccount?.trim()) {
							return "COGS account is required before a Product can be active."
						}
					}
				}
				return null
			}}
		/>
	)
}
