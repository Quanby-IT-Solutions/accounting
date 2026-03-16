import { z } from "zod"

export const IiruspItemSchema = z.object({
	id: z.number().optional(),
	lineNo: z.number().optional(),
	inventory: z.string().optional(),
	dateAcquired: z.string().optional(),
	particularsArticles: z.string().optional(),
	propertyNo: z.string().optional(),
	qty: z.string(),
	unitCost: z.string(),
	totalCost: z.string(),
	accumulatedDepreciation: z.string(),
	accumulatedImpairmentLosses: z.string(),
	carryingAmount: z.string(),
	remarks: z.string().optional(),
})

export const IiruspReportSchema = z.object({
	id: z.string(),
	iiruspNo: z.string(),
	// Header
	entityName: z.string().optional(),
	nameOfAccountableOfficer: z.string().optional(),
	designation: z.string().optional(),
	station: z.string().optional(),
	fundCluster: z.string().optional(),
	// Inspection and Disposal
	disposal: z.string().optional(),
	sale: z.string().optional(),
	transfer: z.string().optional(),
	destruction: z.string().optional(),
	others: z.string().optional(),
	total: z.string().optional(),
	appraisedValue: z.string().optional(),
	recordOfSalesOrNo: z.string().optional(),
	recordOfSalesAmount: z.string().optional(),
	status: z.string(),
	items: z.array(IiruspItemSchema),
	createdAt: z.string(),
	updatedAt: z.string(),
})

export const IiruspIdSchema = z.object({
	id: z.string(),
})

const IiruspItemInputSchema = z.object({
	inventory: z.string().optional(),
	dateAcquired: z.string().optional(),
	particularsArticles: z.string().optional(),
	propertyNo: z.string().optional(),
	qty: z.string(),
	unitCost: z.string(),
	totalCost: z.string(),
	accumulatedDepreciation: z.string(),
	accumulatedImpairmentLosses: z.string(),
	carryingAmount: z.string(),
	remarks: z.string().optional(),
})

export const CreateIiruspReportSchema = z.object({
	entityName: z.string().optional(),
	nameOfAccountableOfficer: z.string().optional(),
	designation: z.string().optional(),
	station: z.string().optional(),
	fundCluster: z.string().optional(),
	disposal: z.string().optional(),
	sale: z.string().optional(),
	transfer: z.string().optional(),
	destruction: z.string().optional(),
	others: z.string().optional(),
	total: z.string().optional(),
	appraisedValue: z.string().optional(),
	recordOfSalesOrNo: z.string().optional(),
	recordOfSalesAmount: z.string().optional(),
	items: z.array(IiruspItemInputSchema),
})

export const UpdateIiruspReportSchema = z.object({
	id: z.string(),
	entityName: z.string().optional(),
	nameOfAccountableOfficer: z.string().optional(),
	designation: z.string().optional(),
	station: z.string().optional(),
	fundCluster: z.string().optional(),
	disposal: z.string().optional(),
	sale: z.string().optional(),
	transfer: z.string().optional(),
	destruction: z.string().optional(),
	others: z.string().optional(),
	total: z.string().optional(),
	appraisedValue: z.string().optional(),
	recordOfSalesOrNo: z.string().optional(),
	recordOfSalesAmount: z.string().optional(),
	status: z.string().optional(),
	items: z.array(IiruspItemInputSchema).optional(),
})

export type IiruspReport = z.infer<typeof IiruspReportSchema>
export type IiruspItem = z.infer<typeof IiruspItemSchema>
export type CreateIiruspReportInput = z.infer<typeof CreateIiruspReportSchema>
export type UpdateIiruspReportInput = z.infer<typeof UpdateIiruspReportSchema>
