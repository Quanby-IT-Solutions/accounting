import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { AllowAnonymous } from "@thallesp/nestjs-better-auth"

import { v1 } from "@/config/api-versions.config"

import { UsersService } from "./users.service"

@Controller()
export class UsersController {
	constructor(private readonly usersService: UsersService) {}

	private normalizeRole(role: string | null | undefined): "enduser" | "supply" | "inspection" | "accounting" | "superadmin" {
		if (role === "supply" || role === "inspection" || role === "accounting" || role === "superadmin") {
			return role
		}
		return "enduser"
	}

	@Implement(v1.users.list)
	async listUsers() {
		return implement(v1.users.list).handler(async ({ input }) => {
			const users = input?.role
				? await this.usersService.findByRole(input.role)
				: await this.usersService.findAll()
			
			return users.map(user => ({
				id: user.id,
				email: user.email,
				name: user.name,
				firstname: user.firstname,
				lastname: user.lastname,
				fullname: user.fullname,
				username: user.username,
				position: user.position,
				userType: user.userType,
				officeId: user.officeId,
				role: this.normalizeRole(user.role),
				phoneNumber: user.phoneNumber,
					address: user.address,
					nationality: user.nationality,
					birthdate: user.birthdate,
					gender: user.gender,
					image: user.image,
				emailVerified: user.emailVerified,
				isSuspended: user.isSuspended,
				createdAt: user.createdAt,
				updatedAt: user.updatedAt,
			}))
		})
	}

	@Implement(v1.users.get)
	async getUser() {
		return implement(v1.users.get).handler(async ({ input }) => {
			const user = await this.usersService.findOne(input.id)
			if (!user) throw new Error('User not found')
			
			return {
				id: user.id,
				email: user.email,
				name: user.name,
				firstname: user.firstname,
				lastname: user.lastname,
				fullname: user.fullname,
				username: user.username,
				position: user.position,
				userType: user.userType,
				officeId: user.officeId,
				role: this.normalizeRole(user.role),
				phoneNumber: user.phoneNumber,
					address: user.address,
					nationality: user.nationality,
					birthdate: user.birthdate,
					gender: user.gender,
					image: user.image,
				emailVerified: user.emailVerified,
				isSuspended: user.isSuspended,
				createdAt: user.createdAt,
				updatedAt: user.updatedAt,
			}
		})
	}

	@Implement(v1.users.create)
	async createUser() {
		return implement(v1.users.create).handler(async ({ input }) => {
			const user = await this.usersService.create(input)
			
			return {
				id: user.id!,
				email: user.email!,
				name: user.name!,
				firstname: user.firstname ?? null,
				lastname: user.lastname ?? null,
				fullname: user.fullname ?? null,
				username: user.username ?? null,
				position: user.position ?? null,
				userType: user.userType ?? null,
				officeId: user.officeId ?? null,
				role: this.normalizeRole(user.role),
				phoneNumber: user.phoneNumber ?? null,
					address: user.address ?? null,
					nationality: user.nationality ?? null,
					birthdate: user.birthdate ?? null,
					gender: user.gender ?? null,
					image: user.image ?? null,
				emailVerified: user.emailVerified!,
				isSuspended: user.isSuspended!,
				createdAt: user.createdAt!,
				updatedAt: user.updatedAt!,
			}
		})
	}

	@Implement(v1.users.update)
	async updateUser() {
		return implement(v1.users.update).handler(async ({ input }) => {
			const user = await this.usersService.update(input.id, input)
			if (!user) throw new Error('User not found')
			
			return {
				id: user.id,
				email: user.email,
				name: user.name,
				firstname: user.firstname,
				lastname: user.lastname,
				fullname: user.fullname,
				username: user.username,
				position: user.position,
				userType: user.userType,
				officeId: user.officeId,
				role: this.normalizeRole(user.role),
				phoneNumber: user.phoneNumber,
					address: user.address,
					nationality: user.nationality,
					birthdate: user.birthdate,
					gender: user.gender,
					image: user.image,
				emailVerified: user.emailVerified,
				isSuspended: user.isSuspended,
				createdAt: user.createdAt,
				updatedAt: user.updatedAt,
			}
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
			return this.usersService.resetPassword(input.id, input.newPassword, input.initiatedBy)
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
