import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"

import { v1 } from "@/config/api-versions.config"

import { LguFmsPageService } from "./lgu-fms.service"

@Controller()
export class LguFmsPageController {
	constructor(private readonly service: LguFmsPageService) {}

	@Implement(v1.lguFms.list)
	async list() {
		return implement(v1.lguFms.list).handler(async ({ input }) => {
			return this.service.list(input ?? {})
		})
	}

	@Implement(v1.lguFms.get)
	async get() {
		return implement(v1.lguFms.get).handler(async ({ input }) => {
			return this.service.get(input.id)
		})
	}

	@Implement(v1.lguFms.create)
	async create() {
		return implement(v1.lguFms.create).handler(async ({ input }) => {
			return this.service.create(input)
		})
	}

	@Implement(v1.lguFms.update)
	async update() {
		return implement(v1.lguFms.update).handler(async ({ input }) => {
			return this.service.update(input)
		})
	}

	@Implement(v1.lguFms.setStatus)
	async setStatus() {
		return implement(v1.lguFms.setStatus).handler(async ({ input }) => {
			return this.service.setStatus(input.id, input.status, input.updatedById)
		})
	}

	@Implement(v1.lguFms.delete)
	async remove() {
		return implement(v1.lguFms.delete).handler(async ({ input }) => {
			return this.service.remove(input.id)
		})
	}
}
