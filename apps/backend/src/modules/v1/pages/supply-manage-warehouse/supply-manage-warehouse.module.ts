import { Module } from "@nestjs/common"

import { SupplyManageWarehousePageController } from "./supply-manage-warehouse.controller"
import { SupplyManageWarehousePageService } from "./supply-manage-warehouse.service"

@Module({
	controllers: [SupplyManageWarehousePageController],
	providers: [SupplyManageWarehousePageService],
	exports: [SupplyManageWarehousePageService],
})
export class SupplyManageWarehousePageModule {}
