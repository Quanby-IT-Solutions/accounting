import { Module } from "@nestjs/common"

import { GamStateController } from "./gam-state.controller"
import { GamStateService } from "./gam-state.service"

@Module({
	controllers: [GamStateController],
	providers: [GamStateService],
})
export class GamStateModule {}
