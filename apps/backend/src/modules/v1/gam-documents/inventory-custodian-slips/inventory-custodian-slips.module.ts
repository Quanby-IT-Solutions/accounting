import { Module } from "@nestjs/common"

import { InventoryCustodianSlipsController } from "./inventory-custodian-slips.controller"
import { InventoryCustodianSlipsService } from "./inventory-custodian-slips.service"

@Module({
	controllers: [InventoryCustodianSlipsController],
	providers: [InventoryCustodianSlipsService],
	exports: [InventoryCustodianSlipsService],
})
export class InventoryCustodianSlipsModule {}
