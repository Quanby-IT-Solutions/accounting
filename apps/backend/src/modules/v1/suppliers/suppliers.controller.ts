import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { RequireAnyPage } from "@/common/security/require-any-page"
import { v1 } from "@/config/api-versions.config"

import { SuppliersService } from "./suppliers.service"

@Controller()
export class SuppliersController {
	constructor(private readonly svc: SuppliersService) {}

	@Implement(v1.suppliers.list)
	@RequireAnyPage("/shared/suppliers-directory", "/accounting/accounts-payable")
	async list(@Session() session: UserSession) {
		return implement(v1.suppliers.list).handler(async ({ input }) => {
			return this.svc.findAll(
				{
					search: input?.search,
					status: input?.status,
					category: input?.category,
				},
				session.user.id
			)
		})
	}

	@Implement(v1.suppliers.get)
	@RequireAnyPage("/shared/suppliers-directory", "/accounting/accounts-payable")
	async get(@Session() session: UserSession) {
		return implement(v1.suppliers.get).handler(async ({ input }) => {
			return this.svc.findOne(input.id, session.user.id)
		})
	}

	@Implement(v1.suppliers.create)
	@RequireAnyPage("/shared/suppliers-directory")
	async create(@Session() session: UserSession) {
		return implement(v1.suppliers.create).handler(async ({ input }) => {
			return this.svc.create(input, session.user.id)
		})
	}

	@Implement(v1.suppliers.update)
	@RequireAnyPage("/shared/suppliers-directory")
	async update(@Session() session: UserSession) {
		return implement(v1.suppliers.update).handler(async ({ input }) => {
			return this.svc.update(input.id, input, session.user.id)
		})
	}

	@Implement(v1.suppliers.delete)
	@RequireAnyPage("/shared/suppliers-directory")
	async remove(@Session() session: UserSession) {
		return implement(v1.suppliers.delete).handler(async ({ input }) => {
			await this.svc.remove(input.id, session.user.id)
		})
	}
}
