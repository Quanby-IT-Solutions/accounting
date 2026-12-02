"use client"

import { useCallback, useState } from "react"

import {
	STATUTORY_CATEGORY_CODES,
	type StatutoryDiscountClassification,
} from "@repo/contracts/statutory-benefits"

import { getApiErrorMessage } from "@/core/lib/api-error"
import {
	SetupModulePage,
	type SetupRecord,
	type SetupRequirement,
} from "@/app/(site)/(workspace)/accounting/components/setup-module-page"

import {
	classificationFromFormFields,
	classificationToFormFields,
	statutoryCategoryField,
	statutoryCategoryLabels,
	validateClassificationFields,
	withoutClassificationFormFields,
} from "../lib/statutory-classification"
import { CatalogInventoryNav } from "./catalog-inventory-nav"

type ItemsResponse = {
	records?: Array<
		SetupRecord & { statutoryDiscountClassification?: StatutoryDiscountClassification | null }
	>
	issuingScope?: IssuingScope
	allowedItemTypes?: ItemTypeLabel[]
}

type IssuingScope = "goods_only" | "services_only" | "goods_and_services"
type ItemTypeLabel = "Product" | "Service" | "Fee"

const ALL_ITEM_TYPES: ItemTypeLabel[] = ["Product", "Service", "Fee"]
const HIDDEN_ACCOUNT_FIELDS = new Set([
	"salesAccount",
	"inventoryAccount",
	"cogsAccount",
	"salesAccountId",
	"inventoryAccountId",
	"cogsAccountId",
])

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

async function saveItem(
	draft: SetupRecord,
	mode: "create" | "edit",
	onSaved?: (id: string) => Promise<void>,
	preserveClassification = false
): Promise<string | null> {
	const res = await fetch("/api/v1/products-services", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({
			...Object.fromEntries(
				Object.entries(withoutClassificationFormFields(draft)).filter(
					([key]) => !HIDDEN_ACCOUNT_FIELDS.has(key)
				)
			),
			mode,
			quickCreate: Boolean(onSaved),
			...(!onSaved && !preserveClassification
				? { statutoryDiscountClassification: classificationFromFormFields(draft) }
				: {}),
		}),
	})
	const data = (await res.json()) as { message?: string; id?: number }
	if (!res.ok) return getApiErrorMessage(data, "Failed to save item.")
	if (onSaved && data.id) await onSaved(String(data.id))
	return null
}

async function archiveItem(record: SetupRecord): Promise<string | null> {
	return saveItem({ ...record, status: "Archived" }, "edit", undefined, true)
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
				new Set(
					rows
						.filter(row => row.type === "Product")
						.map(row => row.sku)
						.filter(Boolean)
				).size === rows.filter(row => row.type === "Product" && row.sku).length &&
				new Set(
					rows
						.filter(row => row.type === "Product")
						.map(row => row.barcode)
						.filter(Boolean)
				).size === rows.filter(row => row.type === "Product" && row.barcode).length,
		},
	]
}

export function ProductsServicesManager({
	inlineCreate,
}: {
	inlineCreate?: {
		type: ItemTypeLabel
		onClose: () => void
		onCreated: (id: string) => Promise<void>
	}
}) {
	const [issuingScope, setIssuingScope] = useState<IssuingScope>("goods_and_services")
	const [allowedItemTypes, setAllowedItemTypes] = useState<ItemTypeLabel[]>(ALL_ITEM_TYPES)

	const loadItems = useCallback(async (): Promise<SetupRecord[]> => {
		const res = await fetch("/api/v1/products-services", { cache: "no-store" })
		const data = (await res.json()) as ItemsResponse
		if (!res.ok)
			throw new Error(
				getApiErrorMessage(
					data,
					"Unable to load your company catalog. Please reopen the form to retry."
				)
			)
		setIssuingScope(data.issuingScope ?? "goods_and_services")
		setAllowedItemTypes(data.allowedItemTypes?.filter(isItemType) ?? ALL_ITEM_TYPES)
		return (data.records ?? []).map(({ statutoryDiscountClassification, ...record }) => ({
			...record,
			...classificationToFormFields(statutoryDiscountClassification),
		}))
	}, [])

	return (
		<SetupModulePage
			embeddedCreate={inlineCreate}
			title="Products and Services"
			shortTitle="Item"
			description="Manage invoice item details, selling prices, and classification."
			category="Optional"
			beforeContent={inlineCreate ? undefined : <CatalogInventoryNav active="catalog" />}
			accessCapability="setup.products_services"
			prefix="PS"
			formDescription={
				inlineCreate
					? "Add the item details below. It will be saved to your catalog and selected on this invoice. Statutory benefit eligibility remains Unclassified until reviewed in Products and Services."
					: "Choose Product or Service first. Product-only fields such as SKU and barcode appear automatically."
			}
			records={[]}
			columns={[
				{ key: "sku", label: "SKU" },
				{ key: "name", label: "Product / Service" },
				{ key: "type", label: "Type", subKey: "unit" },
				{ key: "unitPrice", label: "Price", format: "currency" },
			]}
			tabs={[
				{ value: "Product", label: "Products" },
				{ value: "Service", label: "Services" },
				{ value: "Fee", label: "Fees" },
			]}
			columnsByTab={{
				Product: [
					{ key: "sku", label: "SKU" },
					{ key: "name", label: "Product Name" },
					{ key: "isFood", label: "Food" },
					{ key: "unit", label: "Unit" },
					{ key: "unitPrice", label: "Selling Price", format: "currency" },
				],
				Service: [
					{ key: "sku", label: "Service Code" },
					{ key: "name", label: "Service Name" },
					{ key: "unit", label: "Billing Unit" },
					{ key: "unitPrice", label: "Service Fee", format: "currency" },
				],
				Fee: [
					{ key: "sku", label: "Fee Code" },
					{ key: "name", label: "Fee Name" },
					{ key: "unit", label: "Billing Unit" },
					{ key: "unitPrice", label: "Fee", format: "currency" },
				],
			}}
			fields={
				inlineCreate
					? [
							{
								key: "name",
								label: inlineCreate.type === "Product" ? "Product Name" : "Service Name",
								required: true,
							},
							{ key: "description", label: "Description", type: "textarea" },
							{
								key: "unit",
								label: inlineCreate.type === "Product" ? "Unit" : "Billing Unit",
								placeholder:
									inlineCreate.type === "Product" ? "e.g. piece, box" : "e.g. hour, month",
							},
							{
								key: "unitPrice",
								label: inlineCreate.type === "Product" ? "Selling Price" : "Service Fee",
								type: "number",
								required: true,
							},
						]
					: [
							{
								key: "type",
								label: "Item Type",
								type: "select",
								options: allowedItemTypes,
								createOptions: allowedItemTypes.filter(type => type !== "Fee"),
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
							{
								key: "discountable",
								label: "Discountable",
								helpText:
									"Commercial discounts only. Statutory eligibility is reviewed separately below.",
								type: "select",
								options: ["Yes", "No"],
								required: true,
							},
							{
								key: "isFood",
								label: "Food / restaurant meal",
								type: "checkbox",
								helpText:
									"Turn this on for meals and other food. A shared-bill statutory discount is available only when the invoice includes one of these items.",
							},
							{
								key: "statutoryClassificationReview",
								label: "Statutory Benefit Classification",
								type: "select",
								options: ["Unclassified", "Not eligible", "Reviewed eligible items"],
								helpText:
									"Review the item's covered category. An ID or commercial Discountable flag does not establish statutory eligibility.",
								fullWidth: true,
							},
							...STATUTORY_CATEGORY_CODES.map(code => ({
								key: statutoryCategoryField(code),
								label: statutoryCategoryLabels[code],
								type: "select" as const,
								options: ["No", "Yes"],
								visibleWhen: (draft: SetupRecord) =>
									draft.statutoryClassificationReview === "Reviewed eligible items",
							})),
							{
								key: "statutoryClassificationEvidence",
								label: "Classification Evidence / Reference",
								type: "textarea",
								fullWidth: true,
								visibleWhen: (draft: SetupRecord) =>
									Boolean(
										draft.statutoryClassificationReview &&
										draft.statutoryClassificationReview !== "Unclassified"
									),
							},
							{
								key: "statutoryLpgUnitKg",
								label: "LPG Kilograms per Catalog Unit",
								type: "number",
								visibleWhen: (draft: SetupRecord) =>
									draft.statutoryClassificationReview === "Reviewed eligible items" &&
									draft.statutoryCategory_bnpc_lpg_5 === "Yes",
							},
							{
								key: "statutoryKeroseneUnitLitres",
								label: "Kerosene Litres per Catalog Unit",
								type: "number",
								visibleWhen: (draft: SetupRecord) =>
									draft.statutoryClassificationReview === "Reviewed eligible items" &&
									draft.statutoryCategory_bnpc_kerosene_5 === "Yes",
							},
							{ key: "notes", label: "Notes", type: "textarea" },
						]
			}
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
					label: "Review Items",
					value: String(rows.filter(row => row.status === "For Review").length),
					detail: "Items waiting for catalog review.",
				},
			]}
			requirements={rows => buildRequirements(rows, allowedItemTypes)}
			previewSections={[
				{
					title: "Item Identity",
					fields: ["sku", "barcode", "name", "description", "type", "unit"],
				},
				{ title: "Pricing", fields: ["unitPrice", "cost", "discountable", "isFood"] },
				{
					title: "Statutory Benefit Classification",
					fields: [
						"statutoryClassificationReview",
						...STATUTORY_CATEGORY_CODES.map(statutoryCategoryField),
						"statutoryClassificationEvidence",
						"statutoryLpgUnitKg",
						"statutoryKeroseneUnitLitres",
						"statutoryClassificationReviewedBy",
						"statutoryClassificationReviewedAt",
					],
				},
				{
					title: "Notes",
					fields: ["notes"],
				},
			]}
			validationNotes={[
				"Active items must match the company issuing scope.",
				"Price and cost cannot be negative.",
				"SKU and barcode must be unique.",
			]}
			auditEvents={[
				"Create, edit, activate, archive, and restore item records.",
				"Price and classification changes.",
				"Blocked archive attempts for items referenced by open transactions.",
			]}
			seedNotes={[
				"Seed includes active product and service items ready for invoice selection.",
				"Tax treatment is selected on each invoice and is not stored on catalog items.",
				"Billing Unit is optional.",
			]}
			initialLoad={loadItems}
			onSave={async (draft, mode) => {
				if (mode === "create" && draft.type === "Fee")
					return "Choose Product or Service for a new item."
				return saveItem(
					inlineCreate
						? { ...draft, description: draft.description?.trim() || draft.name || "" }
						: draft,
					mode,
					inlineCreate?.onCreated
				)
			}}
			onArchive={archiveItem}
			defaultDraft={{
				status: inlineCreate ? "Active" : "Draft",
				type: inlineCreate?.type ?? defaultTypeForScope(issuingScope),
				unit: "",
				unitPrice: "0.00",
				cost: "0.00",
				discountable: "No",
				isFood: "No",
				...classificationToFormFields(null),
			}}
			deriveDraft={draft => {
				if (draft.type !== "Product") {
					return {
						...draft,
						barcode: "",
					}
				}

				const sku = draft.sku?.trim() ?? ""
				return {
					...draft,
					barcode: sku ? generateBarcode(sku) : "",
				}
			}}
			validateDraft={(draft, rows) => {
				const classificationError = inlineCreate ? null : validateClassificationFields(draft)
				if (classificationError) return classificationError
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
				}
				return null
			}}
		/>
	)
}
