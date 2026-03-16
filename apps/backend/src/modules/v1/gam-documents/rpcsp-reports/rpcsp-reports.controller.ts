import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"

import { v1 } from "@/config/api-versions.config"

import { RpcspReportsService } from "./rpcsp-reports.service"

@Controller()
export class RpcspReportsController {
	constructor(private readonly service: RpcspReportsService) {}

	@Implement(v1.rpcspReports.list)
	async list() {
		return implement(v1.rpcspReports.list).handler(async () => {
			return this.service.list()
		})
	}

	@Implement(v1.rpcspReports.get)
	async get() {
		return implement(v1.rpcspReports.get).handler(async ({ input }) => {
			return this.service.get(input.id)
		})
	}

	@Implement(v1.rpcspReports.create)
	async create() {
		return implement(v1.rpcspReports.create).handler(async ({ input }) => {
			return this.service.createRpcsp(input)
		})
	}

	@Implement(v1.rpcspReports.update)
	async update() {
		return implement(v1.rpcspReports.update).handler(async ({ input }) => {
			return this.service.updateRpcsp(input)
		})
	}

	@Implement(v1.rpcspReports.delete)
	async remove() {
		return implement(v1.rpcspReports.delete).handler(async ({ input }) => {
			return this.service.removeRpcsp(input.id)
		})
	}
}
