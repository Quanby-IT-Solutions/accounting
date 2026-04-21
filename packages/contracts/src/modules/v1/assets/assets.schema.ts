import { z } from "zod"

const MoneyStringSchema = z.string().regex(/^\d+(\.\d{1,2})?$/, "Expected a valid monetary amount")

export const AssetStatusSchema = z.enum([
	"Acquired",
	"Issued",
	"Transferred",
	"Returned",
	"PulledOut",
	"ForDisposal",
	"Disposed",
])

export const AssetLifecycleEventTypeSchema = z.enum([
	"Acquisition",
	"Issuance",
	"Transfer",
	"Return",
	"Pullout",
	"Disposal",
])

export const AssetLifecycleActionTypeSchema = z.enum(["Issuance", "Transfer", "Return", "Pullout"])

export const AssetDepreciationScheduleEntrySchema = z.object({
	period: z.string(),
	monthNumber: z.number().int().positive(),
	monthlyDepreciation: z.number(),
	accumulatedDepreciation: z.number(),
	bookValue: z.number(),
})

export const AssetLifecycleEventSchema = z.object({
	id: z.number().int().positive(),
	assetId: z.number().int().positive(),
	assetTag: z.string(),
	assetDescription: z.string(),
	eventType: AssetLifecycleEventTypeSchema,
	eventDate: z.string(),
	referenceNo: z.string(),
	fromStatus: AssetStatusSchema.nullable().optional(),
	toStatus: AssetStatusSchema,
	fromHolderId: z.string().nullable().optional(),
	fromHolderName: z.string(),
	toHolderId: z.string().nullable().optional(),
	toHolderName: z.string(),
	fromOfficeId: z.string().nullable().optional(),
	fromOfficeName: z.string(),
	toOfficeId: z.string().nullable().optional(),
	toOfficeName: z.string(),
	reason: z.string(),
	condition: z.string(),
	expectedReturnDate: z.string().optional(),
	recordedById: z.string().nullable().optional(),
	recordedByName: z.string(),
	recordedByRole: z.string(),
	remarks: z.string(),
	createdAt: z.string(),
	updatedAt: z.string(),
})

export const AssetSchema = z.object({
	id: z.string(),
	assetTag: z.string(),
	description: z.string(),
	classification: z.string(),
	acquisitionDate: z.string(),
	acquisitionCost: MoneyStringSchema,
	residualValue: MoneyStringSchema,
	usefulLifeMonths: z.number().int().nonnegative(),
	linkedDrNo: z.string(),
	status: AssetStatusSchema,
	currentHolderId: z.string().nullable().optional(),
	currentHolderName: z.string(),
	currentOfficeId: z.string().nullable().optional(),
	currentOfficeName: z.string(),
	createdById: z.string().nullable().optional(),
	createdByName: z.string(),
	monthlyDepreciation: MoneyStringSchema,
	accumulatedDepreciation: MoneyStringSchema,
	bookValue: MoneyStringSchema,
	remainingMonths: z.number().int(),
	remainingYears: z.number().int(),
	isFullyDepreciated: z.boolean(),
	latestEvent: AssetLifecycleEventSchema.optional(),
	depreciationSchedule: z.array(AssetDepreciationScheduleEntrySchema),
	createdAt: z.string(),
	updatedAt: z.string(),
})

export const AssetReferenceUserSchema = z.object({
	id: z.string(),
	name: z.string(),
	role: z.string(),
	officeId: z.string().nullable().optional(),
	officeName: z.string(),
})

export const AssetReferenceOfficeSchema = z.object({
	id: z.string(),
	name: z.string(),
})

export const AssetReferenceDeliveryReceiptSchema = z.object({
	id: z.string(),
	drNo: z.string(),
	poNo: z.string(),
	supplierName: z.string(),
	deliveryDate: z.string(),
	status: z.string(),
})

export const AssetReferencesSchema = z.object({
	users: z.array(AssetReferenceUserSchema),
	offices: z.array(AssetReferenceOfficeSchema),
	deliveryReceipts: z.array(AssetReferenceDeliveryReceiptSchema),
	classifications: z.array(z.string()),
})

export const ListAssetsSchema = z.object({
	search: z.string().optional(),
	status: AssetStatusSchema.optional(),
	classification: z.string().optional(),
})

export const AssetIdSchema = z.object({
	id: z.string().min(1),
})

export const CreateAssetSchema = z.object({
	assetTag: z.string().min(1),
	description: z.string().min(1),
	classification: z.string().min(1),
	acquisitionDate: z.string().min(1),
	acquisitionCost: MoneyStringSchema,
	usefulLifeMonths: z.number().int().positive(),
	linkedDrNo: z.string().optional(),
	createdById: z.string().optional(),
	currentOfficeId: z.string().optional(),
	remarks: z.string().optional(),
})

export const ListAssetLifecycleEventsSchema = z.object({
	assetTag: z.string().optional(),
	eventType: AssetLifecycleEventTypeSchema.optional(),
	recordedById: z.string().optional(),
	dateFrom: z.string().optional(),
	dateTo: z.string().optional(),
	search: z.string().optional(),
})

export const CreateAssetLifecycleEventSchema = z
	.object({
		assetTag: z.string().min(1),
		eventType: AssetLifecycleActionTypeSchema,
		eventDate: z.string().min(1),
		toHolderId: z.string().optional(),
		toOfficeId: z.string().optional(),
		reason: z.string().optional(),
		condition: z.string().optional(),
		expectedReturnDate: z.string().optional(),
		recordedById: z.string().optional(),
		remarks: z.string().optional(),
	})
	.superRefine((value, ctx) => {
		if (value.eventType === "Issuance") {
			if (!value.toHolderId) {
				ctx.addIssue({
					code: z.ZodIssueCode.custom,
					path: ["toHolderId"],
					message: "Issuance requires an assignee",
				})
			}
			if (!value.toOfficeId) {
				ctx.addIssue({
					code: z.ZodIssueCode.custom,
					path: ["toOfficeId"],
					message: "Issuance requires an office",
				})
			}
			if (!value.condition?.trim()) {
				ctx.addIssue({
					code: z.ZodIssueCode.custom,
					path: ["condition"],
					message: "Issuance requires an asset condition",
				})
			}
		}

		if (value.eventType === "Transfer") {
			if (!value.toOfficeId) {
				ctx.addIssue({
					code: z.ZodIssueCode.custom,
					path: ["toOfficeId"],
					message: "Transfer requires a destination office",
				})
			}
			if (!value.reason?.trim()) {
				ctx.addIssue({
					code: z.ZodIssueCode.custom,
					path: ["reason"],
					message: "Transfer requires a reason",
				})
			}
		}

		if (value.eventType === "Return" && !value.condition?.trim()) {
			ctx.addIssue({
				code: z.ZodIssueCode.custom,
				path: ["condition"],
				message: "Return requires a condition on return",
			})
		}

		if (value.eventType === "Pullout") {
			if (!value.reason?.trim()) {
				ctx.addIssue({
					code: z.ZodIssueCode.custom,
					path: ["reason"],
					message: "Pullout requires a reason",
				})
			}
			if (!value.expectedReturnDate) {
				ctx.addIssue({
					code: z.ZodIssueCode.custom,
					path: ["expectedReturnDate"],
					message: "Pullout requires an expected return date",
				})
			}
		}
	})

export const AssetDisposalSchema = z.object({
	id: z.number().int().positive(),
	assetId: z.number().int().positive(),
	assetTag: z.string(),
	assetDescription: z.string(),
	referenceNo: z.string(),
	disposalMethod: z.string(),
	disposalDate: z.string(),
	appraisedValue: MoneyStringSchema,
	disposalProceeds: MoneyStringSchema,
	approvedById: z.string().nullable().optional(),
	approvedByName: z.string(),
	inspectionConfirmedById: z.string().nullable().optional(),
	inspectionConfirmedByName: z.string(),
	recordedById: z.string().nullable().optional(),
	recordedByName: z.string(),
	remarks: z.string(),
	status: AssetStatusSchema,
	createdAt: z.string(),
	updatedAt: z.string(),
})

export const ListAssetDisposalsSchema = z.object({
	search: z.string().optional(),
	assetTag: z.string().optional(),
	disposalMethod: z.string().optional(),
	dateFrom: z.string().optional(),
	dateTo: z.string().optional(),
})

export const CreateAssetDisposalSchema = z.object({
	assetTag: z.string().min(1),
	disposalMethod: z.string().min(1),
	disposalDate: z.string().min(1),
	appraisedValue: MoneyStringSchema,
	disposalProceeds: MoneyStringSchema,
	approvedById: z.string().optional(),
	inspectionConfirmedById: z.string().optional(),
	recordedById: z.string().optional(),
	remarks: z.string().optional(),
})

export const ListAssetAuditTrailSchema = z.object({
	assetTag: z.string().optional(),
	eventType: AssetLifecycleEventTypeSchema.optional(),
	userId: z.string().optional(),
	dateFrom: z.string().optional(),
	dateTo: z.string().optional(),
	search: z.string().optional(),
})

export type AssetStatus = z.infer<typeof AssetStatusSchema>
export type AssetLifecycleEventType = z.infer<typeof AssetLifecycleEventTypeSchema>
export type AssetLifecycleActionType = z.infer<typeof AssetLifecycleActionTypeSchema>
export type Asset = z.infer<typeof AssetSchema>
export type AssetLifecycleEvent = z.infer<typeof AssetLifecycleEventSchema>
export type AssetDisposal = z.infer<typeof AssetDisposalSchema>
export type AssetReferences = z.infer<typeof AssetReferencesSchema>
