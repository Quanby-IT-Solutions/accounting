import { Module } from "@nestjs/common"

import { SystemConfigurabilityController } from "./system-configurability.controller"
import { SystemConfigurabilityService } from "./system-configurability.service"

@Module({
	controllers: [SystemConfigurabilityController],
	providers: [SystemConfigurabilityService],
})
export class SystemConfigurabilityModule {}
