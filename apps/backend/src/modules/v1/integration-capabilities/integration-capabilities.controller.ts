import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"

import { PlatformAdministration } from "@/common/security/platform-administration"
import { v1 } from "@/config/api-versions.config"

import { IntegrationCapabilitiesService } from "./integration-capabilities.service"

@PlatformAdministration()
@Controller()
export class IntegrationCapabilitiesController {
	constructor(private readonly service: IntegrationCapabilitiesService) {}

	@Implement(v1.integrationConfigs.list)
	async listIntegrationConfigs() {
		return implement(v1.integrationConfigs.list).handler(async ({ input }) =>
			this.service.listIntegrationConfigs(input ?? {})
		)
	}

	@Implement(v1.integrationConfigs.create)
	async createIntegrationConfig() {
		return implement(v1.integrationConfigs.create).handler(async ({ input }) =>
			this.service.createIntegrationConfig(input)
		)
	}

	@Implement(v1.integrationConfigs.update)
	async updateIntegrationConfig() {
		return implement(v1.integrationConfigs.update).handler(async ({ input }) =>
			this.service.updateIntegrationConfig(input)
		)
	}

	@Implement(v1.integrationConfigs.deactivate)
	async deactivateIntegrationConfig() {
		return implement(v1.integrationConfigs.deactivate).handler(async ({ input }) =>
			this.service.deactivateIntegrationConfig(input.id)
		)
	}

	@Implement(v1.integrationConfigs.testConnection)
	async testIntegrationConnection() {
		return implement(v1.integrationConfigs.testConnection).handler(async ({ input }) =>
			this.service.testConnection(input.id)
		)
	}

	@Implement(v1.integrationApiLogs.list)
	async listIntegrationApiLogs() {
		return implement(v1.integrationApiLogs.list).handler(async ({ input }) =>
			this.service.listIntegrationApiLogs(input ?? {})
		)
	}
}
