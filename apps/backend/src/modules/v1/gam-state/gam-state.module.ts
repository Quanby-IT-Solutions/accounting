import { Module } from "@nestjs/common"

import { GamStateController } from "./gam-state.controller"
import { GamStateService } from "./gam-state.service"
import { InventoryMovementService } from "./inventory-movement.service"

@Module({
	controllers: [GamStateController],
	providers: [GamStateService, InventoryMovementService],
})
export class GamStateModule {}
