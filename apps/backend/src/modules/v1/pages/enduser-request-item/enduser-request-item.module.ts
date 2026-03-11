import { Module } from "@nestjs/common"

import { EnduserRequestItemPageController } from "./enduser-request-item.controller"
import { EnduserRequestItemPageService } from "./enduser-request-item.service"

@Module({
	controllers: [EnduserRequestItemPageController],
	providers: [EnduserRequestItemPageService],
	exports: [EnduserRequestItemPageService],
})
export class EnduserRequestItemPageModule {}
