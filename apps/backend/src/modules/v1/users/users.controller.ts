import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { AllowAnonymous } from "@thallesp/nestjs-better-auth"

import { defaultAppRole, toAppRole, type QuanbyAppRole } from "@repo/contracts"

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
	async listUsers() {
		return implement(v1.users.list).handler(async ({ input }) => {
			const users = input?.role
				? await this.usersService.findByRole(input.role)
				: await this.usersService.findAll()

			return users.map(user => this.toContractUser(user))
		})
	}

	@Implement(v1.users.get)
	async getUser() {
		return implement(v1.users.get).handler(async ({ input }) => {
			const user = await this.usersService.findOne(input.id)
			return this.toContractUser(user)
		})
	}

	@Implement(v1.users.create)
	async createUser() {
		return implement(v1.users.create).handler(async ({ input }) => {
			const user = await this.usersService.create(input)
			return this.toContractUser(user)
		})
	}

	@Implement(v1.users.update)
	async updateUser() {
		return implement(v1.users.update).handler(async ({ input }) => {
			const user = await this.usersService.update(input.id, input)
			return this.toContractUser(user)
		})
	}

	@Implement(v1.users.delete)
	async deleteUser() {
		return implement(v1.users.delete).handler(async ({ input }) => {
			return this.usersService.remove(input.id)
		})
	}

	@Implement(v1.users.resetPassword)
	async resetPassword() {
		return implement(v1.users.resetPassword).handler(async ({ input }) => {
			return this.usersService.resetPassword(input.id, input.newPassword, {
				currentPassword: input.currentPassword,
				initiatedBy: input.initiatedBy,
				forceChangeOnNextLogin: input.forceChangeOnNextLogin,
				clearMustChangePassword: input.clearMustChangePassword,
				reason: input.reason,
			})
		})
	}

	@AllowAnonymous()
	@Implement(v1.users.requestForgotPassword)
	async requestForgotPassword() {
		return implement(v1.users.requestForgotPassword).handler(async ({ input }) => {
			return this.usersService.requestForgotPassword(input.email)
		})
	}

	@AllowAnonymous()
	@Implement(v1.users.completeForgotPassword)
	async completeForgotPassword() {
		return implement(v1.users.completeForgotPassword).handler(async ({ input }) => {
			return this.usersService.completeForgotPassword(input.email, input.token, input.newPassword)
		})
	}

	@Implement(v1.users.getEsign)
	async getEsign() {
		return implement(v1.users.getEsign).handler(async ({ input }) => {
			return this.usersService.getEsign(input.id)
		})
	}

	@Implement(v1.users.setEsign)
	async setEsign() {
		return implement(v1.users.setEsign).handler(async ({ input }) => {
			return this.usersService.setEsign(input.id, input.esign)
		})
	}
}
