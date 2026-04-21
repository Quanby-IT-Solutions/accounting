import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"

import { v1 } from "@/config/api-versions.config"

import { SystemConfigurabilityService } from "./system-configurability.service"

@Controller()
export class SystemConfigurabilityController {
	constructor(private readonly service: SystemConfigurabilityService) {}

	@Implement(v1.systemConfigEntries.list)
	async listConfigEntries() {
		return implement(v1.systemConfigEntries.list).handler(async ({ input }) =>
			this.service.listConfigEntries(input ?? {})
		)
	}

	@Implement(v1.systemConfigEntries.create)
	async createConfigEntry() {
		return implement(v1.systemConfigEntries.create).handler(async ({ input }) =>
			this.service.createConfigEntry(input)
		)
	}

	@Implement(v1.systemConfigEntries.update)
	async updateConfigEntry() {
		return implement(v1.systemConfigEntries.update).handler(async ({ input }) =>
			this.service.updateConfigEntry(input)
		)
	}

	@Implement(v1.systemConfigEntries.delete)
	async deleteConfigEntry() {
		return implement(v1.systemConfigEntries.delete).handler(async ({ input }) =>
			this.service.deleteConfigEntry(input.id)
		)
	}

	@Implement(v1.referenceTableEntries.list)
	async listReferenceEntries() {
		return implement(v1.referenceTableEntries.list).handler(async ({ input }) =>
			this.service.listReferenceEntries(input ?? {})
		)
	}

	@Implement(v1.referenceTableEntries.create)
	async createReferenceEntry() {
		return implement(v1.referenceTableEntries.create).handler(async ({ input }) =>
			this.service.createReferenceEntry(input)
		)
	}

	@Implement(v1.referenceTableEntries.update)
	async updateReferenceEntry() {
		return implement(v1.referenceTableEntries.update).handler(async ({ input }) =>
			this.service.updateReferenceEntry(input)
		)
	}

	@Implement(v1.referenceTableEntries.deactivate)
	async deactivateReferenceEntry() {
		return implement(v1.referenceTableEntries.deactivate).handler(async ({ input }) =>
			this.service.deactivateReferenceEntry(input.id)
		)
	}
}
