import { Module } from "@nestjs/common"

import { InventoryBarcodeOperationsPageController } from "./inventory-barcode-operations.controller"
import { InventoryBarcodeOperationsPageService } from "./inventory-barcode-operations.service"

@Module({
	controllers: [InventoryBarcodeOperationsPageController],
	providers: [InventoryBarcodeOperationsPageService],
	exports: [InventoryBarcodeOperationsPageService],
})
export class InventoryBarcodeOperationsPageModule {}
