import { z } from "zod"

export const RlsddspReportSchema = z.object({
	id: z.string(),
	rlsddspNo: z.string(),
	entityName: z.string().optional(),
	fundCluster: z.string().optional(),
	// Section 1
	departmentOffice: z.string().optional(),
	accountableOfficer: z.string().optional(),
	designation: z.string().optional(),
	policeNotified: z.string().optional(), // "Yes" | "No"
	policeStation: z.string().optional(),
	policeNotifiedDate: z.string().optional(),
	rlsddspDate: z.string().optional(),
	icsNo: z.string().optional(),
	icsDate: z.string().optional(),
	// Section 2
	statusOfProperty: z.string().optional(), // "Lost" | "Stolen" | "Damaged" | "Destroyed"
	// Section 3
	propertyNo: z.string().optional(),
	description: z.string().optional(),
	acquisitionCost: z.string().optional(),
	// Section 4
	circumstances: z.string().optional(),
	// Section 5
	accountableOfficerSignature: z.string().optional(),
	accountableOfficerDate: z.string().optional(),
	governmentIssuedId: z.string().optional(),
	idNo: z.string().optional(),
	idDateIssued: z.string().optional(),
	immediateSupervisorSignature: z.string().optional(),
	immediateSupervisorDate: z.string().optional(),
	// Section 6
	swornDate: z.string().optional(),
	docNo: z.string().optional(),
	pageNo: z.string().optional(),
	bookNo: z.string().optional(),
	seriesOf: z.string().optional(),
	notaryPublic: z.string().optional(),
	status: z.string(),
	createdAt: z.string(),
	updatedAt: z.string(),
})

export const RlsddspIdSchema = z.object({
	id: z.string(),
})

const RlsddspBodySchema = z.object({
	entityName: z.string().optional(),
	fundCluster: z.string().optional(),
	departmentOffice: z.string().optional(),
	accountableOfficer: z.string().optional(),
	designation: z.string().optional(),
	policeNotified: z.string().optional(),
	policeStation: z.string().optional(),
	policeNotifiedDate: z.string().optional(),
	rlsddspDate: z.string().optional(),
	icsNo: z.string().optional(),
	icsDate: z.string().optional(),
	statusOfProperty: z.string().optional(),
	propertyNo: z.string().optional(),
	description: z.string().optional(),
	acquisitionCost: z.string().optional(),
	circumstances: z.string().optional(),
	accountableOfficerSignature: z.string().optional(),
	accountableOfficerDate: z.string().optional(),
	governmentIssuedId: z.string().optional(),
	idNo: z.string().optional(),
	idDateIssued: z.string().optional(),
	immediateSupervisorSignature: z.string().optional(),
	immediateSupervisorDate: z.string().optional(),
	swornDate: z.string().optional(),
	docNo: z.string().optional(),
	pageNo: z.string().optional(),
	bookNo: z.string().optional(),
	seriesOf: z.string().optional(),
	notaryPublic: z.string().optional(),
})

export const CreateRlsddspReportSchema = RlsddspBodySchema

export const UpdateRlsddspReportSchema = RlsddspBodySchema.extend({
	id: z.string(),
	status: z.string().optional(),
})

export type RlsddspReport = z.infer<typeof RlsddspReportSchema>
export type CreateRlsddspReportInput = z.infer<typeof CreateRlsddspReportSchema>
export type UpdateRlsddspReportInput = z.infer<typeof UpdateRlsddspReportSchema>
