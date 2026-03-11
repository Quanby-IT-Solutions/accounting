import { Module } from "@nestjs/common"

import { AssetAssetAcquisitionPageController } from "./asset-asset-acquisition.controller"
import { AssetAssetAcquisitionPageService } from "./asset-asset-acquisition.service"

@Module({
	controllers: [AssetAssetAcquisitionPageController],
	providers: [AssetAssetAcquisitionPageService],
	exports: [AssetAssetAcquisitionPageService],
})
export class AssetAssetAcquisitionPageModule {}
