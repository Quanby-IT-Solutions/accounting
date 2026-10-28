import { z } from "zod"

import { APP_ROLES } from "../../../app-roles.js"
import {
	ACCOUNTANT_APP_ROUTE_PATHS,
	APP_ROUTE_PATHS,
	DASHBOARD_ROUTE,
	type AppRoutePath,
} from "../../../app-routes.js"
import { NewPasswordSchema } from "../../../password-policy.js"

export const UserRoleSchema = z.enum(APP_ROLES)
export const UserTypeSchema = z.enum(["SuperAdmin"])
const EmailSchema = z.string().trim().toLowerCase().email()
// Keep the expanded route union named in generated router declarations.
export interface AppRoutePathValidator extends z.ZodType<AppRoutePath, AppRoutePath> {}
export const AppRoutePathSchema: AppRoutePathValidator = z.enum(APP_ROUTE_PATHS)

export const UserStatusSchema = z.enum(["active", "inactive"])

export const CreateUserSchema = z.object({
	companyId: z.string().uuid().optional(),
	isAdmin: z.boolean().default(false),
	email: EmailSchema,
	password: NewPasswordSchema,
	name: z.string().trim().min(1),
	isSuspended: z.boolean().default(false),
	image: z.string().optional(),
	firstname: z.string().optional(),
	lastname: z.string().optional(),
	fullname: z.string().optional(),
	username: z.string().optional(),
	position: z.string().optional(),
	userType: UserTypeSchema.optional(),
	officeId: z.string().nullable().optional(),
	role: UserRoleSchema.default("accountant"),
	allowedRoutes: z.array(AppRoutePathSchema).default(ACCOUNTANT_APP_ROUTE_PATHS),
	restrictedRedirectPath: AppRoutePathSchema.default(DASHBOARD_ROUTE),
	phoneNumber: z.string().optional(),
	address: z.string().optional(),
	nationality: z.string().optional(),
	birthdate: z.string().optional(),
	gender: z.string().optional(),
})

export const UpdateUserSchema = z.object({
	id: z.string(),
	companyId: z.string().uuid().optional(),
	isAdmin: z.boolean().optional(),
	email: EmailSchema.optional(),
	name: z.string().trim().min(1).optional(),
	firstname: z.string().optional(),
	lastname: z.string().optional(),
	fullname: z.string().optional(),
	username: z.string().optional(),
	position: z.string().optional(),
	userType: UserTypeSchema.optional(),
	officeId: z.string().nullable().optional(),
	role: UserRoleSchema.optional(),
	allowedRoutes: z.array(AppRoutePathSchema).optional(),
	restrictedRedirectPath: AppRoutePathSchema.optional(),
	phoneNumber: z.string().optional(),
	address: z.string().optional(),
	nationality: z.string().optional(),
	birthdate: z.string().optional(),
	gender: z.string().optional(),
	image: z.string().nullable().optional(),
	isSuspended: z.boolean().optional(),
	failedLoginCount: z.number().int().nonnegative().optional(),
	lockedAt: z.coerce.date().nullable().optional(),
	lastLoginAt: z.coerce.date().nullable().optional(),
	dormantFlaggedAt: z.coerce.date().nullable().optional(),
	passwordExpiresAt: z.coerce.date().nullable().optional(),
	mustChangePassword: z.boolean().optional(),
})

export const UserIdSchema = z.object({
	id: z.string(),
})

export const UserSchema = z.object({
	id: z.string(),
	companyId: z.string().min(1).nullable(),
	isAdmin: z.boolean(),
	isPlatformAdmin: z.boolean(),
	email: z.string(),
	name: z.string(),
	firstname: z.string().nullable(),
	lastname: z.string().nullable(),
	fullname: z.string().nullable(),
	username: z.string().nullable(),
	position: z.string().nullable(),
	userType: UserTypeSchema.nullable(),
	officeId: z.string().nullable(),
	role: UserRoleSchema,
	allowedRoutes: z.array(AppRoutePathSchema),
	restrictedRedirectPath: AppRoutePathSchema,
	phoneNumber: z.string().nullable(),
	address: z.string().nullable(),
	nationality: z.string().nullable(),
	birthdate: z.string().nullable(),
	gender: z.string().nullable(),
	image: z.string().nullable(),
	emailVerified: z.boolean(),
	isSuspended: z.boolean(),
	failedLoginCount: z.number().int().nonnegative(),
	lockedAt: z.date().nullable(),
	lastLoginAt: z.date().nullable(),
	dormantFlaggedAt: z.date().nullable(),
	passwordExpiresAt: z.date().nullable(),
	mustChangePassword: z.boolean(),
	createdAt: z.date(),
	updatedAt: z.date(),
})

export const UserListQuerySchema = z.object({
	role: UserRoleSchema.optional(),
})

export const ResetPasswordSchema = z.object({
	id: z.string(),
	newPassword: NewPasswordSchema,
	currentPassword: z.string().min(1).optional(),
	initiatedBy: z.string().optional(),
	forceChangeOnNextLogin: z.boolean().optional(),
	clearMustChangePassword: z.boolean().optional(),
	reason: z.string().optional(),
})

export const ForgotPasswordRequestSchema = z.object({
	email: z.string().email(),
})

export const ForgotPasswordResetSchema = z.object({
	email: z.string().email(),
	token: z.string().min(10),
	newPassword: NewPasswordSchema,
})

export const UserEsignSchema = z.object({
	esign: z.string().nullable(),
})

export const UpdateUserEsignSchema = z.object({
	id: z.string(),
	esign: z.string().nullable(),
})
