import { Module } from "@nestjs/common"

import { PermitsPageController } from "./permits.controller"
import { PermitsPageService } from "./permits.service"

@Module({
	controllers: [PermitsPageController],
	providers: [PermitsPageService],
	exports: [PermitsPageService],
})
export class PermitsPageModule {}
