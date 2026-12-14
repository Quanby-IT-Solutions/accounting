import { Module } from "@nestjs/common"

import { MobileAppController } from "@/modules/v1/mobile-app/mobile-app.controller"
import { MobileAppService } from "@/modules/v1/mobile-app/mobile-app.service"

@Module({
	controllers: [MobileAppController],
	providers: [MobileAppService],
})
export class MobileAppModule {}
