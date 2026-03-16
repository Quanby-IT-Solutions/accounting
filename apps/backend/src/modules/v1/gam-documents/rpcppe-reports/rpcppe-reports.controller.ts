import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"

import { v1 } from "@/config/api-versions.config"

import { RpcppeReportsService } from "./rpcppe-reports.service"

@Controller()
export class RpcppeReportsController {
	constructor(private readonly service: RpcppeReportsService) {}

	@Implement(v1.rpcppeReports.list)
	async list() {
		return implement(v1.rpcppeReports.list).handler(async () => {
			return this.service.list()
		})
	}

	@Implement(v1.rpcppeReports.get)
	async get() {
		return implement(v1.rpcppeReports.get).handler(async ({ input }) => {
			return this.service.get(input.id)
		})
	}

	@Implement(v1.rpcppeReports.create)
	async create() {
		return implement(v1.rpcppeReports.create).handler(async ({ input }) => {
			return this.service.createRpcppe(input)
		})
	}

	@Implement(v1.rpcppeReports.update)
	async update() {
		return implement(v1.rpcppeReports.update).handler(async ({ input }) => {
			return this.service.updateRpcppe(input)
		})
	}

	@Implement(v1.rpcppeReports.delete)
	async remove() {
		return implement(v1.rpcppeReports.delete).handler(async ({ input }) => {
			return this.service.removeRpcppe(input.id)
		})
	}
}
