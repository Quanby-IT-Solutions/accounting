import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"

import { PlatformAdministration } from "@/common/security/platform-administration"
import { v1 } from "@/config/api-versions.config"

import { TaxManagementService } from "./tax-management.service"

@PlatformAdministration()
@Controller()
export class TaxManagementController {
	constructor(private readonly service: TaxManagementService) {}

	@Implement(v1.taxManagement.taxTypes.list)
	async listTaxTypes() {
		return implement(v1.taxManagement.taxTypes.list).handler(async ({ input }) =>
			this.service.listTaxTypes(input ?? {})
		)
	}

	@Implement(v1.taxManagement.taxTypes.create)
	async createTaxType() {
		return implement(v1.taxManagement.taxTypes.create).handler(async ({ input }) =>
			this.service.createTaxType(input)
		)
	}

	@Implement(v1.taxManagement.taxTypes.update)
	async updateTaxType() {
		return implement(v1.taxManagement.taxTypes.update).handler(async ({ input }) =>
			this.service.updateTaxType(input)
		)
	}

	@Implement(v1.taxManagement.taxTypes.delete)
	async deleteTaxType() {
		return implement(v1.taxManagement.taxTypes.delete).handler(async ({ input }) =>
			this.service.deleteTaxType(input.id)
		)
	}

	@Implement(v1.taxManagement.taxTemplates.list)
	async listTaxTemplates() {
		return implement(v1.taxManagement.taxTemplates.list).handler(async ({ input }) =>
			this.service.listTaxTemplates(input ?? {})
		)
	}

	@Implement(v1.taxManagement.taxTemplates.create)
	async createTaxTemplate() {
		return implement(v1.taxManagement.taxTemplates.create).handler(async ({ input }) =>
			this.service.createTaxTemplate(input)
		)
	}

	@Implement(v1.taxManagement.taxTemplates.update)
	async updateTaxTemplate() {
		return implement(v1.taxManagement.taxTemplates.update).handler(async ({ input }) =>
			this.service.updateTaxTemplate(input)
		)
	}

	@Implement(v1.taxManagement.taxTemplates.delete)
	async deleteTaxTemplate() {
		return implement(v1.taxManagement.taxTemplates.delete).handler(async ({ input }) =>
			this.service.deleteTaxTemplate(input.id)
		)
	}

	@Implement(v1.taxManagement.taxComputations.list)
	async listTaxComputations() {
		return implement(v1.taxManagement.taxComputations.list).handler(async ({ input }) =>
			this.service.listTaxComputations(input ?? {})
		)
	}

	@Implement(v1.taxManagement.taxComputations.create)
	async createTaxComputation() {
		return implement(v1.taxManagement.taxComputations.create).handler(async ({ input }) =>
			this.service.createTaxComputation(input)
		)
	}

	@Implement(v1.taxManagement.taxComputations.setStatus)
	async setTaxComputationStatus() {
		return implement(v1.taxManagement.taxComputations.setStatus).handler(async ({ input }) =>
			this.service.setTaxComputationStatus(input)
		)
	}

	@Implement(v1.taxManagement.taxComputations.amend)
	async amendTaxComputation() {
		return implement(v1.taxManagement.taxComputations.amend).handler(async ({ input }) =>
			this.service.amendTaxComputation(input)
		)
	}

	@Implement(v1.taxManagement.taxComputations.export)
	async exportTaxComputations() {
		return implement(v1.taxManagement.taxComputations.export).handler(async ({ input }) =>
			this.service.exportTaxComputations(input ?? {})
		)
	}
}
