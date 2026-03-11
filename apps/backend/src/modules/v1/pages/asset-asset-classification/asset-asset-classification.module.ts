import { Module } from "@nestjs/common"

import { AssetAssetClassificationPageController } from "./asset-asset-classification.controller"
import { AssetAssetClassificationPageService } from "./asset-asset-classification.service"

@Module({
	controllers: [AssetAssetClassificationPageController],
	providers: [AssetAssetClassificationPageService],
	exports: [AssetAssetClassificationPageService],
})
export class AssetAssetClassificationPageModule {}
