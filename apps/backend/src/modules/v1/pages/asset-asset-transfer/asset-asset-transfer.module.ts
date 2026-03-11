import { Module } from "@nestjs/common"

import { AssetAssetTransferPageController } from "./asset-asset-transfer.controller"
import { AssetAssetTransferPageService } from "./asset-asset-transfer.service"

@Module({
	controllers: [AssetAssetTransferPageController],
	providers: [AssetAssetTransferPageService],
	exports: [AssetAssetTransferPageService],
})
export class AssetAssetTransferPageModule {}
