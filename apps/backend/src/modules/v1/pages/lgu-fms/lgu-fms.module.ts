import { Module } from "@nestjs/common"

import { LguFmsPageController } from "./lgu-fms.controller"
import { LguFmsPageService } from "./lgu-fms.service"

@Module({
	controllers: [LguFmsPageController],
	providers: [LguFmsPageService],
	exports: [LguFmsPageService],
})
export class LguFmsPageModule {}
