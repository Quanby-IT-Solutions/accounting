import {
	STATUTORY_CATEGORY_CODES,
	STATUTORY_CATEGORY_LABELS,
	type StatutoryCategoryCode,
	type StatutoryDiscountClassification,
	type StatutoryDiscountClassificationInput,
} from "@repo/contracts/statutory-benefits"

export const statutoryCategoryLabels = STATUTORY_CATEGORY_LABELS

export const statutoryCategoryField = (code: StatutoryCategoryCode) => `statutoryCategory_${code}`

export function classificationToFormFields(
	classification?: StatutoryDiscountClassification | null
): Record<string, string> {
	return {
		statutoryClassificationReview: !classification
			? "Unclassified"
			: classification.categoryCodes.length
				? "Reviewed eligible items"
				: "Not eligible",
		statutoryClassificationEvidence: classification?.evidence ?? "",
		statutoryLpgUnitKg: classification?.lpgUnitKg ?? "",
		statutoryKeroseneUnitLitres: classification?.keroseneUnitLitres ?? "",
		statutoryClassificationReviewedBy: classification?.reviewedById ?? "",
		statutoryClassificationReviewedAt: classification?.reviewedAt ?? "",
		...Object.fromEntries(
			STATUTORY_CATEGORY_CODES.map(code => [
				statutoryCategoryField(code),
				classification?.categoryCodes.includes(code) ? "Yes" : "No",
			])
		),
	}
}

export function classificationFromFormFields(
	draft: Record<string, string>
): StatutoryDiscountClassificationInput | null | undefined {
	if (!draft.statutoryClassificationReview) return undefined
	if (draft.statutoryClassificationReview === "Unclassified") return null
	const categoryCodes =
		draft.statutoryClassificationReview === "Not eligible"
			? []
			: STATUTORY_CATEGORY_CODES.filter(code => draft[statutoryCategoryField(code)] === "Yes")
	return {
		categoryCodes,
		evidence: draft.statutoryClassificationEvidence?.trim() || "",
		...(categoryCodes.includes("bnpc_lpg_5")
			? { lpgUnitKg: draft.statutoryLpgUnitKg?.trim() }
			: {}),
		...(categoryCodes.includes("bnpc_kerosene_5")
			? { keroseneUnitLitres: draft.statutoryKeroseneUnitLitres?.trim() }
			: {}),
	}
}

export function validateClassificationFields(draft: Record<string, string>): string | null {
	const classification = classificationFromFormFields(draft)
	if (!classification) return null
	if (!classification.evidence)
		return "Enter the evidence or reference used to review item eligibility."
	if (
		draft.statutoryClassificationReview === "Reviewed eligible items" &&
		!classification.categoryCodes.length
	)
		return "Select at least one reviewed statutory benefit category, or choose Not eligible."
	if (
		classification.categoryCodes.includes("bnpc_lpg_5") &&
		(!Number.isFinite(Number(classification.lpgUnitKg)) || !(Number(classification.lpgUnitKg) > 0))
	)
		return "Enter the LPG kilograms per catalog unit."
	if (
		classification.categoryCodes.includes("bnpc_kerosene_5") &&
		(!Number.isFinite(Number(classification.keroseneUnitLitres)) ||
			!(Number(classification.keroseneUnitLitres) > 0))
	)
		return "Enter the kerosene litres per catalog unit."
	return null
}

export function withoutClassificationFormFields(draft: Record<string, string>) {
	return Object.fromEntries(
		Object.entries(draft).filter(
			([key]) =>
				!key.startsWith("statutoryClassification") &&
				!key.startsWith("statutoryCategory_") &&
				key !== "statutoryLpgUnitKg" &&
				key !== "statutoryKeroseneUnitLitres" &&
				key !== "statutoryDiscountClassification"
		)
	)
}
