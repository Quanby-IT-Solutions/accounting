"use client"

import { useCallback, useState } from "react"

import {
	SetupModulePage,
	type SetupRecord,
	type SetupRequirement,
} from "../components/setup-module-page"

type ItemsResponse = {
	records?: SetupRecord[]
	accounts?: string[]
	issuingScope?: IssuingScope
	allowedItemTypes?: ItemTypeLabel[]
}

type IssuingScope = "goods_only" | "services_only" | "goods_and_services"
type ItemTypeLabel = "Product" | "Service"

const ALL_ITEM_TYPES: ItemTypeLabel[] = ["Product", "Service"]

function isItemType(value: string): value is ItemTypeLabel {
	return ALL_ITEM_TYPES.includes(value as ItemTypeLabel)
}

function defaultTypeForScope(scope: IssuingScope): ItemTypeLabel {
	return scope === "services_only" ? "Service" : "Product"
}

function isProductDraft(draft: SetupRecord) {
	return draft.type === "Product"
}

function generateBarcode(sku: string) {
	const normalized = sku.trim().toUpperCase()
	if (!normalized) return ""

	let hash = 0
	for (const character of normalized) {
		hash = (hash * 31 + character.charCodeAt(0)) % 1_000_000_000_000
	}
	const body = String(hash).padStart(12, "0")
	const checksum = body
		.split("")
		.reduce((sum, digit, index) => sum + Number(digit) * (index % 2 === 0 ? 1 : 3), 0)
	const checkDigit = String((10 - (checksum % 10)) % 10)
	return `${body}${checkDigit}`
}

const STARTER_ITEMS: SetupRecord[] = [
	{
		id: "qacctg-platform-fee",
		referenceNo: "PS-2026-0001",
		status: "Active",
		sku: "QACCTG-PLATFORM-FEE",
		barcode: "QACCTG-PLATFORM-FEE",
		name: "QAcctg Platform Fee",
		description: "Platform access and accounting service fee.",
		type: "Service",
		unit: "",
		unitPrice: "100.00",
		cost: "0.00",
		salesAccount: "4010 - Service Revenue",
		inventoryAccount: "",
		cogsAccount: "",
		discountable: "No",
		notes: "Starter service item for first-login invoice setup.",
	},
]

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

function hasMappings(row: SetupRecord) {
	const baseMapped = ["description", "salesAccount"].every(key => row[key]?.trim())
	if (row.type !== "Product") return baseMapped
	return (
		baseMapped &&
		["sku", "barcode", "inventoryAccount", "cogsAccount"].every(key => row[key]?.trim())
	)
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
			label: "Account mappings",
			detail: "Active items include a sales account; Products also include inventory and COGS.",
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
			detail: "Product SKU and barcode values are unique across the catalog.",
			met:
				new Set(rows.map(row => row.sku).filter(Boolean)).size ===
					rows.filter(row => row.type === "Product" && row.sku).length &&
				new Set(rows.map(row => row.barcode).filter(Boolean)).size ===
					rows.filter(row => row.type === "Product" && row.barcode).length,
		},
	]
}

export default function ProductsServicesPage() {
	const [accountOptions, setAccountOptions] = useState<string[]>([])
	const [issuingScope, setIssuingScope] = useState<IssuingScope>("goods_and_services")
	const [allowedItemTypes, setAllowedItemTypes] = useState<ItemTypeLabel[]>(ALL_ITEM_TYPES)

	const loadItems = useCallback(async (): Promise<SetupRecord[]> => {
		const res = await fetch("/api/v1/products-services")
		if (!res.ok) return []
		const data = (await res.json()) as ItemsResponse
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
			formDescription="Choose Product or Service first. Product-only fields such as SKU, barcode, inventory, and COGS appear automatically."
			records={STARTER_ITEMS}
			columns={[
				{ key: "sku", label: "SKU", subKey: "barcode" },
				{ key: "name", label: "Product / Service", subKey: "description" },
				{ key: "type", label: "Type", subKey: "unit" },
				{ key: "unitPrice", label: "Price", subKey: "cost", format: "currency" },
			]}
			tabs={[
				{ value: "Product", label: "Products" },
				{ value: "Service", label: "Services" },
			]}
			columnsByTab={{
				Product: [
					{ key: "sku", label: "SKU", subKey: "barcode" },
					{ key: "name", label: "Product Name", subKey: "description" },
					{ key: "unit", label: "Unit" },
					{ key: "unitPrice", label: "Selling Price", subKey: "cost", format: "currency" },
				],
				Service: [
					{ key: "sku", label: "Service Code" },
					{ key: "name", label: "Service Name", subKey: "description" },
					{ key: "unit", label: "Billing Unit" },
					{ key: "unitPrice", label: "Service Fee", subKey: "discountable", format: "currency" },
				],
			}}
			fields={[
				{
					key: "type",
					label: "Item Type",
					type: "select",
					options: allowedItemTypes,
					required: true,
				},
				{ key: "name", label: "Product / Service Name", required: true },
				{ key: "description", label: "Description", type: "textarea", required: true },
				{
					key: "sku",
					label: "SKU",
					required: true,
					visibleWhen: isProductDraft,
				},
				{
					key: "barcode",
					label: "Barcode (auto-generated)",
					required: true,
					readOnly: true,
					visibleWhen: isProductDraft,
				},
				{ key: "unit", label: "Billing Unit (Optional)" },
				{ key: "unitPrice", label: "Unit Price", type: "number", required: true },
				{ key: "cost", label: "Cost", type: "number", required: true },
				{ key: "salesAccount", label: "Sales Account", type: "select" },
				{
					key: "inventoryAccount",
					label: "Inventory Account",
					type: "select",
					visibleWhen: isProductDraft,
				},
				{
					key: "cogsAccount",
					label: "COGS Account",
					type: "select",
					visibleWhen: isProductDraft,
				},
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
					fields: ["salesAccount", "inventoryAccount", "cogsAccount", "notes"],
				},
			]}
			validationNotes={[
				"Active items must match the company issuing scope.",
				"Active items require a sales account; Products also require inventory and COGS mappings.",
				"Price and cost cannot be negative.",
				"SKU and barcode must be unique.",
			]}
			auditEvents={[
				"Create, edit, activate, archive, and restore item records.",
				"Price and account mapping changes.",
				"Blocked archive attempts for items referenced by open transactions.",
			]}
			seedNotes={[
				"Seed includes active product and service items ready for invoice selection.",
				"Tax treatment is selected on each invoice and is not stored on catalog items.",
				"Billing Unit is optional because recurring schedules depend on the client agreement.",
			]}
			initialLoad={loadItems}
			onSave={saveItem}
			onArchive={archiveItem}
			fieldOptions={{
				salesAccount: accountOptions,
				inventoryAccount: accountOptions,
				cogsAccount: accountOptions,
			}}
			defaultDraft={{
				status: "Draft",
				type: defaultTypeForScope(issuingScope),
				unit: "",
				unitPrice: "0.00",
				cost: "0.00",
				discountable: "No",
			}}
			deriveDraft={draft => {
				if (draft.type !== "Product") {
					return {
						...draft,
						barcode: "",
						inventoryAccount: "",
						cogsAccount: "",
					}
				}

				const sku = draft.sku?.trim() ?? ""
				return {
					...draft,
					barcode: sku ? generateBarcode(sku) : "",
				}
			}}
			validateDraft={(draft, rows) => {
				const duplicate = rows.some(
					row =>
						row.id !== draft.id &&
						draft.type === "Product" &&
						((draft.sku && row.sku === draft.sku) ||
							(draft.barcode && row.barcode === draft.barcode))
				)
				if (duplicate) return "Product SKU and barcode must be unique."
				if (Number(draft.unitPrice) < 0 || Number(draft.cost) < 0) {
					return "Price and cost cannot be negative."
				}
				if (draft.status === "Active") {
					if (!isCompatibleType(draft, allowedItemTypes)) {
						return `${draft.type || "This item type"} cannot be active for the company issuing scope.`
					}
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
