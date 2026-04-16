import { Module } from "@nestjs/common"

import { LguPermitsPageController } from "./lgu-permits.controller"
import { LguPermitsPageService } from "./lgu-permits.service"

@Module({
	controllers: [LguPermitsPageController],
	providers: [LguPermitsPageService],
	exports: [LguPermitsPageService],
})
export class LguPermitsPageModule {}
