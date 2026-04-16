import { Module } from "@nestjs/common"

import { EnduserAppPageController } from "./enduser-app.controller"
import { EnduserAppPageService } from "./enduser-app.service"

@Module({
	controllers: [EnduserAppPageController],
	providers: [EnduserAppPageService],
	exports: [EnduserAppPageService],
})
export class EnduserAppPageModule {}
