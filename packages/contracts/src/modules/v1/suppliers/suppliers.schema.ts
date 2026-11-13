import { z } from "zod"

/** One or more BIR alphanumeric tax codes; an empty selection is stored as null. */
const supplierAtcCodesSchema = z.array(z.string().trim().min(1).max(50)).max(50)

export const SupplierSchema = z.object({
	id: z.number(),
	name: z.string(),
	tin: z.string().nullable(),
	philgepsNo: z.string().nullable(),
	address: z.string().nullable(),
	contactPerson: z.string().nullable(),
	contactNo: z.string().nullable(),
	email: z.string().nullable(),
	category: z.string().nullable(),
	status: z.string(),
	notes: z.string().nullable(),
	taxpayerClassification: z.string().nullable(),
	vatRegistration: z.string().nullable(),
	atc: z.array(z.string()).nullable(),
	taxTypeCode: z.string().nullable(),
	bir2303Key: z.string().nullable(),
	bir2303FileName: z.string().nullable(),
	bir2303MimeType: z.string().nullable(),
	bir2303Url: z.string().nullable(),
	createdAt: z.date(),
	updatedAt: z.date(),
})

export const SupplierIdSchema = z.object({
	id: z.number(),
})

export const CreateSupplierSchema = z.object({
	name: z.string().trim().min(1).max(250),
	tin: z.string().optional(),
	philgepsNo: z.string().optional(),
	address: z.string().optional(),
	contactPerson: z.string().optional(),
	contactNo: z.string().optional(),
	email: z.string().email().optional().or(z.literal("")),
	category: z.string().optional(),
	status: z.enum(["Active", "Inactive", "Blacklisted"]).default("Active"),
	notes: z.string().optional(),
	taxpayerClassification: z.string().trim().max(250).nullable().optional(),
	vatRegistration: z.string().trim().max(50).nullable().optional(),
	atc: supplierAtcCodesSchema.nullable().optional(),
	taxTypeCode: z.string().trim().max(50).nullable().optional(),
})

export const UpdateSupplierSchema = z.object({
	id: z.number(),
	name: z.string().trim().min(1).max(250).optional(),
	tin: z.string().nullable().optional(),
	philgepsNo: z.string().nullable().optional(),
	address: z.string().nullable().optional(),
	contactPerson: z.string().nullable().optional(),
	contactNo: z.string().nullable().optional(),
	email: z.string().nullable().optional(),
	category: z.string().nullable().optional(),
	status: z.enum(["Active", "Inactive", "Blacklisted"]).optional(),
	notes: z.string().nullable().optional(),
	taxpayerClassification: z.string().trim().max(250).nullable().optional(),
	vatRegistration: z.string().trim().max(50).nullable().optional(),
	atc: supplierAtcCodesSchema.nullable().optional(),
	taxTypeCode: z.string().trim().max(50).nullable().optional(),
})

export const ListSuppliersSchema = z.object({
	search: z.string().optional(),
	status: z.string().optional(),
	category: z.string().optional(),
})

export type Supplier = z.infer<typeof SupplierSchema>
export type CreateSupplierInput = z.infer<typeof CreateSupplierSchema>
export type UpdateSupplierInput = z.infer<typeof UpdateSupplierSchema>
