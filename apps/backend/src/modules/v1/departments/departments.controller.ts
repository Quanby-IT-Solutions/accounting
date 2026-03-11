import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"

import { v1 } from "@/config/api-versions.config"

import { DepartmentsService } from "./departments.service"

@Controller()
export class DepartmentsController {
	constructor(private readonly departmentsService: DepartmentsService) {}

	@Implement(v1.departments.list)
	async listDepartments() {
		return implement(v1.departments.list).handler(async ({ input }) => {
			return this.departmentsService.findAll(input?.search)
		})
	}

	@Implement(v1.departments.get)
	async getDepartment() {
		return implement(v1.departments.get).handler(async ({ input }) => {
			return this.departmentsService.findOne(input.id)
		})
	}

	@Implement(v1.departments.create)
	async createDepartment() {
		return implement(v1.departments.create).handler(async ({ input }) => {
			return this.departmentsService.create(input)
		})
	}

	@Implement(v1.departments.update)
	async updateDepartment() {
		return implement(v1.departments.update).handler(async ({ input }) => {
			return this.departmentsService.update(input.id, input)
		})
	}

	@Implement(v1.departments.delete)
	async deleteDepartment() {
		return implement(v1.departments.delete).handler(async ({ input }) => {
			return this.departmentsService.remove(input.id)
		})
	}
}
