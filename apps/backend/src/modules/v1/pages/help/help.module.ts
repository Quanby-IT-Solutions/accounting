import { Module } from "@nestjs/common"

import { HelpPageController } from "./help.controller"
import { HelpPageService } from "./help.service"

@Module({
	controllers: [HelpPageController],
	providers: [HelpPageService],
	exports: [HelpPageService],
})
export class HelpPageModule {}
