import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"

import { PlatformAdministration } from "@/common/security/platform-administration"
import { v1 } from "@/config/api-versions.config"

import { SuppliersService } from "./suppliers.service"

@PlatformAdministration()
@Controller()
export class SuppliersController {
	constructor(private readonly svc: SuppliersService) {}

	@Implement(v1.suppliers.list)
	async list() {
		return implement(v1.suppliers.list).handler(async ({ input }) => {
			return this.svc.findAll({
				search: input?.search,
				status: input?.status,
				category: input?.category,
			})
		})
	}

	@Implement(v1.suppliers.get)
	async get() {
		return implement(v1.suppliers.get).handler(async ({ input }) => {
			return this.svc.findOne(input.id)
		})
	}

	@Implement(v1.suppliers.create)
	async create() {
		return implement(v1.suppliers.create).handler(async ({ input }) => {
			return this.svc.create(input)
		})
	}

	@Implement(v1.suppliers.update)
	async update() {
		return implement(v1.suppliers.update).handler(async ({ input }) => {
			return this.svc.update(input.id, input)
		})
	}

	@Implement(v1.suppliers.delete)
	async remove() {
		return implement(v1.suppliers.delete).handler(async ({ input }) => {
			await this.svc.remove(input.id)
		})
	}
}
