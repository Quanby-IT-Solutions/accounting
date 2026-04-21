import { Module } from "@nestjs/common"

import { IntegrationCapabilitiesController } from "./integration-capabilities.controller"
import { IntegrationCapabilitiesService } from "./integration-capabilities.service"

@Module({
	controllers: [IntegrationCapabilitiesController],
	providers: [IntegrationCapabilitiesService],
})
export class IntegrationCapabilitiesModule {}
