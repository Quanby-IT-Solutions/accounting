import { Module } from "@nestjs/common"

import { EnduserObligationRequestsPageController } from "./enduser-obligation-requests.controller"
import { EnduserObligationRequestsPageService } from "./enduser-obligation-requests.service"

@Module({
	controllers: [EnduserObligationRequestsPageController],
	providers: [EnduserObligationRequestsPageService],
	exports: [EnduserObligationRequestsPageService],
})
export class EnduserObligationRequestsPageModule {}
