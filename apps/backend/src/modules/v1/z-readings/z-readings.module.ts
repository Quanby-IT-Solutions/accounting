import { Module } from "@nestjs/common"

import { ZReadingsController } from "./z-readings.controller"
import { ZReadingsService } from "./z-readings.service"

@Module({
	controllers: [ZReadingsController],
	providers: [ZReadingsService],
	exports: [ZReadingsService],
})
export class ZReadingsModule {}
