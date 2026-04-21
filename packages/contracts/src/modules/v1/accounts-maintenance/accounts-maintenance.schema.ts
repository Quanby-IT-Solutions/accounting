import { z } from "zod"

export {
	CreateGlChartAccountSchema as CreateAccountsMaintenanceChartAccountSchema,
	GlChartAccountIdSchema as AccountsMaintenanceChartAccountIdSchema,
	GlChartAccountSchema as AccountsMaintenanceChartAccountSchema,
	ListGlChartAccountsSchema as ListAccountsMaintenanceChartAccountsSchema,
	UpdateGlChartAccountSchema as UpdateAccountsMaintenanceChartAccountSchema,
} from "../general-ledger/general-ledger.schema.js"

const DateTimeStringSchema = z.string()

export const AccountsMaintenanceCostCenterSchema = z.object({
	id: z.string(),
	name: z.string(),
	code: z.string().nullable(),
})

export const ListAccountsMaintenanceCostCentersSchema = z.object({
	search: z.string().optional(),
})

export const CreateAccountsMaintenanceCostCenterSchema = z.object({
	id: z.string().min(1),
	name: z.string().min(1),
	code: z.string().optional(),
})

export const UpdateAccountsMaintenanceCostCenterSchema = z.object({
	id: z.string(),
	name: z.string().min(1).optional(),
	code: z.string().nullable().optional(),
})

export const AccountsMaintenanceCostCenterIdSchema = z.object({
	id: z.string(),
})

export const AccountsMaintenanceFiscalYearSchema = z.object({
	year: z.string(),
	label: z.string(),
	isActive: z.boolean(),
	sortOrder: z.number().int(),
	createdAt: DateTimeStringSchema,
	updatedAt: DateTimeStringSchema,
})

export const ListAccountsMaintenanceFiscalYearsSchema = z.object({
	search: z.string().optional(),
	isActive: z.boolean().optional(),
})

export const CreateAccountsMaintenanceFiscalYearSchema = z.object({
	year: z.string().min(1),
	label: z.string().min(1),
	isActive: z.boolean().optional(),
	sortOrder: z.number().int().optional(),
})

export const UpdateAccountsMaintenanceFiscalYearSchema = z.object({
	year: z.string(),
	label: z.string().min(1).optional(),
	isActive: z.boolean().optional(),
	sortOrder: z.number().int().optional(),
})

export const AccountsMaintenanceFiscalYearIdSchema = z.object({
	year: z.string(),
})

export const AccountsMaintenanceFundSourceSchema = z.object({
	id: z.number(),
	code: z.string(),
	name: z.string(),
	description: z.string().nullable(),
	isActive: z.boolean(),
	createdAt: DateTimeStringSchema,
	updatedAt: DateTimeStringSchema,
})

export const ListAccountsMaintenanceFundSourcesSchema = z.object({
	search: z.string().optional(),
	isActive: z.boolean().optional(),
})

export const CreateAccountsMaintenanceFundSourceSchema = z.object({
	code: z.string().min(1),
	name: z.string().min(1),
	description: z.string().optional(),
	isActive: z.boolean().optional(),
})

export const UpdateAccountsMaintenanceFundSourceSchema = z.object({
	id: z.number(),
	code: z.string().min(1).optional(),
	name: z.string().min(1).optional(),
	description: z.string().nullable().optional(),
	isActive: z.boolean().optional(),
})

export const AccountsMaintenanceFundSourceIdSchema = z.object({
	id: z.number(),
})
