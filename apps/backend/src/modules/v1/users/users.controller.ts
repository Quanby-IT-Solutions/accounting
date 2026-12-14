import { Controller, Req, Res } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { AllowAnonymous, Session, type UserSession } from "@thallesp/nestjs-better-auth"
import type { Request, Response } from "express"

import { defaultAppRole, toAppRole, type QuanbyAppRole } from "@repo/contracts"

import { isPlatformAdministrator } from "@/common/security/actor-policy"
import { AuditPageDenial } from "@/common/security/audit-page-denial"
import { withHttpErrors } from "@/common/security/orpc-http-error"
import { PasswordResetRateLimitException } from "@/common/security/password-reset-rate-limit.exception"
import { RequireUserAdministration } from "@/common/security/require-any-page"
import { v1 } from "@/config/api-versions.config"

import { UsersService } from "./users.service"

type UserRecord = Awaited<ReturnType<UsersService["findOne"]>>

const STAFF_ACCOUNT_AUDIT = { module: "setup", entityName: "Staff account" }

@Controller()
export class UsersController {
	constructor(private readonly usersService: UsersService) {}

	private normalizeRole(role: string | null | undefined): QuanbyAppRole {
		return toAppRole(role) ?? defaultAppRole()
	}

	private toContractUser(user: UserRecord) {
		return {
			clientWorkspaceIds: user.clientWorkspaceIds ?? [],
			clientWorkspaces: user.clientWorkspaces ?? [],
			id: user.id,
			companyId: user.companyId ?? null,
			isAdmin: user.isAdmin,
			isPlatformAdmin: isPlatformAdministrator(user.id),
			email: user.email,
			name: user.name,
			firstname: user.firstname ?? null,
			lastname: user.lastname ?? null,
			fullname: user.fullname ?? null,
			username: user.username ?? null,
			position: user.position ?? null,
			branchId: user.branchId ?? null,
			officeId: user.officeId ?? null,
			role: this.normalizeRole(user.role),
			allowedRoutes: user.allowedRoutes,
			restrictedRedirectPath: user.restrictedRedirectPath,
			phoneNumber: user.phoneNumber ?? null,
			address: user.address ?? null,
			nationality: user.nationality ?? null,
			birthdate: user.birthdate ?? null,
			gender: user.gender ?? null,
			image: user.image ?? null,
			emailVerified: user.emailVerified,
			isSuspended: user.isSuspended,
			failedLoginCount: user.failedLoginCount,
			lockedAt: user.lockedAt ?? null,
			lastLoginAt: user.lastLoginAt ?? null,
			dormantFlaggedAt: user.dormantFlaggedAt ?? null,
			passwordExpiresAt: user.passwordExpiresAt ?? null,
			mustChangePassword: user.mustChangePassword,
			createdAt: user.createdAt,
			updatedAt: user.updatedAt,
		}
	}

	@Implement(v1.users.list)
	async listUsers(@Session() session: UserSession) {
		return implement(v1.users.list).handler(async ({ input }) => {
			const users = await withHttpErrors(() =>
				this.usersService.listForActor(session?.user?.id, input?.role)
			)

			return users.map(user => this.toContractUser(user))
		})
	}

	@Implement(v1.users.get)
	async getUser(@Session() session: UserSession) {
		return implement(v1.users.get).handler(async ({ input }) => {
			const user = await withHttpErrors(() =>
				this.usersService.findOneForActor(input.id, session?.user?.id)
			)
			return this.toContractUser(user)
		})
	}

	@RequireUserAdministration()
	@AuditPageDenial(STAFF_ACCOUNT_AUDIT)
	@Implement(v1.users.create)
	async createUser(@Session() session: UserSession) {
		return implement(v1.users.create).handler(async ({ input }) => {
			const user = await withHttpErrors(() => this.usersService.create(input, session?.user?.id))
			return this.toContractUser(user)
		})
	}

	@RequireUserAdministration()
	@AuditPageDenial(STAFF_ACCOUNT_AUDIT)
	@Implement(v1.users.update)
	async updateUser(@Session() session: UserSession) {
		return implement(v1.users.update).handler(async ({ input }) => {
			const user = await withHttpErrors(() =>
				this.usersService.update(input.id, input, session?.user?.id)
			)
			return this.toContractUser(user)
		})
	}

	@RequireUserAdministration()
	@AuditPageDenial(STAFF_ACCOUNT_AUDIT)
	@Implement(v1.users.delete)
	async deleteUser(@Session() session: UserSession) {
		return implement(v1.users.delete).handler(async ({ input }) => {
			return withHttpErrors(() => this.usersService.remove(input.id, session?.user?.id))
		})
	}

	@Implement(v1.users.resetPassword)
	async resetPassword(@Session() session: UserSession) {
		return implement(v1.users.resetPassword).handler(async ({ input }) => {
			return withHttpErrors(() =>
				this.usersService.resetPassword(input.id, input.newPassword, {
					currentPassword: input.currentPassword,
					actorId: session?.user?.id,
					currentSessionId: session?.session?.id,
					forceChangeOnNextLogin: input.forceChangeOnNextLogin,
					clearMustChangePassword: input.clearMustChangePassword,
				})
			)
		})
	}

	@AllowAnonymous()
	@Implement(v1.users.requestForgotPassword)
	async requestForgotPassword(
		@Req() request: Request,
		@Res({ passthrough: true }) response: Response
	) {
		return implement(v1.users.requestForgotPassword).handler(async ({ input }) => {
			return withHttpErrors(async () => {
				try {
					return await this.usersService.requestForgotPassword(
						input.email,
						request.ip ?? request.socket.remoteAddress ?? "unknown"
					)
				} catch (error) {
					if (error instanceof PasswordResetRateLimitException) {
						response.setHeader("Retry-After", String(error.retryAfterSeconds))
					}
					throw error
				}
			})
		})
	}

	@AllowAnonymous()
	@Implement(v1.users.completeForgotPassword)
	async completeForgotPassword(@Req() request: Request) {
		return implement(v1.users.completeForgotPassword).handler(async ({ input }) => {
			return withHttpErrors(() =>
				this.usersService.completeForgotPassword(
					input.email,
					input.token,
					input.newPassword,
					request.ip ?? request.socket.remoteAddress ?? "unknown"
				)
			)
		})
	}

	@Implement(v1.users.getEsign)
	async getEsign(@Session() session: UserSession) {
		return implement(v1.users.getEsign).handler(async ({ input }) => {
			return withHttpErrors(() => this.usersService.getEsign(input.id, session?.user?.id))
		})
	}

	@Implement(v1.users.setEsign)
	async setEsign(@Session() session: UserSession) {
		return implement(v1.users.setEsign).handler(async ({ input }) => {
			return withHttpErrors(() =>
				this.usersService.setEsign(input.id, input.esign, session?.user?.id)
			)
		})
	}
}
