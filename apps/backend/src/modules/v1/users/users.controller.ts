import { Controller, ForbiddenException, Req } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { AllowAnonymous, Session, type UserSession } from "@thallesp/nestjs-better-auth"
import type { Request } from "express"

import { defaultAppRole, toAppRole, type QuanbyAppRole } from "@repo/contracts"

import {
	assertPlatformAdministrator,
	isPlatformAdministrator,
	requireCurrentActor,
} from "@/common/security/actor-policy"
import { v1 } from "@/config/api-versions.config"

import { UsersService } from "./users.service"

type UserRecord = Awaited<ReturnType<UsersService["findOne"]>>

@Controller()
export class UsersController {
	constructor(private readonly usersService: UsersService) {}

	private normalizeRole(role: string | null | undefined): QuanbyAppRole {
		return toAppRole(role) ?? defaultAppRole()
	}

	private toContractUser(user: UserRecord) {
		return {
			id: user.id,
			email: user.email,
			name: user.name,
			firstname: user.firstname ?? null,
			lastname: user.lastname ?? null,
			fullname: user.fullname ?? null,
			username: user.username ?? null,
			position: user.position ?? null,
			userType: user.userType ?? null,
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
			const actor = await requireCurrentActor(session?.user?.id)
			const users = isPlatformAdministrator(actor.id)
				? input?.role
					? await this.usersService.findByRole(input.role)
					: await this.usersService.findAll()
				: [await this.usersService.findOne(actor.id)]

			return users.map(user => this.toContractUser(user))
		})
	}

	@Implement(v1.users.get)
	async getUser(@Session() session: UserSession) {
		return implement(v1.users.get).handler(async ({ input }) => {
			const actor = await requireCurrentActor(session?.user?.id, {
				allowPasswordChangeRequired: true,
			})
			if (input.id !== actor.id && !isPlatformAdministrator(actor.id))
				throw new ForbiddenException("User access denied")
			const user = await this.usersService.findOne(input.id)
			return this.toContractUser(user)
		})
	}

	@Implement(v1.users.create)
	async createUser(@Session() session: UserSession) {
		return implement(v1.users.create).handler(async ({ input }) => {
			const user = await this.usersService.create(input, session?.user?.id)
			return this.toContractUser(user)
		})
	}

	@Implement(v1.users.update)
	async updateUser(@Session() session: UserSession) {
		return implement(v1.users.update).handler(async ({ input }) => {
			const user = await this.usersService.update(input.id, input, session?.user?.id)
			return this.toContractUser(user)
		})
	}

	@Implement(v1.users.delete)
	async deleteUser(@Session() session: UserSession) {
		return implement(v1.users.delete).handler(async ({ input }) => {
			await assertPlatformAdministrator(session?.user?.id)
			return this.usersService.remove(input.id, session?.user?.id)
		})
	}

	@Implement(v1.users.resetPassword)
	async resetPassword(@Session() session: UserSession) {
		return implement(v1.users.resetPassword).handler(async ({ input }) => {
			return this.usersService.resetPassword(input.id, input.newPassword, {
				currentPassword: input.currentPassword,
				actorId: session?.user?.id,
				currentSessionId: session?.session?.id,
				forceChangeOnNextLogin: input.forceChangeOnNextLogin,
				clearMustChangePassword: input.clearMustChangePassword,
			})
		})
	}

	@AllowAnonymous()
	@Implement(v1.users.requestForgotPassword)
	async requestForgotPassword(@Req() request: Request) {
		return implement(v1.users.requestForgotPassword).handler(async ({ input }) => {
			return this.usersService.requestForgotPassword(
				input.email,
				request.ip ?? request.socket.remoteAddress ?? "unknown"
			)
		})
	}

	@AllowAnonymous()
	@Implement(v1.users.completeForgotPassword)
	async completeForgotPassword(@Req() request: Request) {
		return implement(v1.users.completeForgotPassword).handler(async ({ input }) => {
			return this.usersService.completeForgotPassword(
				input.email,
				input.token,
				input.newPassword,
				request.ip ?? request.socket.remoteAddress ?? "unknown"
			)
		})
	}

	@Implement(v1.users.getEsign)
	async getEsign(@Session() session: UserSession) {
		return implement(v1.users.getEsign).handler(async ({ input }) => {
			return this.usersService.getEsign(input.id, session?.user?.id)
		})
	}

	@Implement(v1.users.setEsign)
	async setEsign(@Session() session: UserSession) {
		return implement(v1.users.setEsign).handler(async ({ input }) => {
			return this.usersService.setEsign(input.id, input.esign, session?.user?.id)
		})
	}
}
