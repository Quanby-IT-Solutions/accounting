import { Module } from "@nestjs/common"

import { ObligationRequestsController } from "./obligation-requests.controller"
import { ObligationRequestsService } from "./obligation-requests.service"

@Module({
	controllers: [ObligationRequestsController],
	providers: [ObligationRequestsService],
	exports: [ObligationRequestsService],
})
export class ObligationRequestsModule {}
