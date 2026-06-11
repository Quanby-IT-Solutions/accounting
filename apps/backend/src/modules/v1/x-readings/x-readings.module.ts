import { Module } from "@nestjs/common"

import { XReadingsController } from "./x-readings.controller"
import { XReadingsService } from "./x-readings.service"

@Module({
	controllers: [XReadingsController],
	providers: [XReadingsService],
	exports: [XReadingsService],
})
export class XReadingsModule {}
