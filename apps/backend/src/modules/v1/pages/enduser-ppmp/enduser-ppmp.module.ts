import { Module } from "@nestjs/common"

import { EnduserPpmpPageController } from "./enduser-ppmp.controller"
import { EnduserPpmpPageService } from "./enduser-ppmp.service"

@Module({
	controllers: [EnduserPpmpPageController],
	providers: [EnduserPpmpPageService],
	exports: [EnduserPpmpPageService],
})
export class EnduserPpmpPageModule {}
