import { Module } from "@nestjs/common"

import { AssetDepreciationTrackingPageController } from "./asset-depreciation-tracking.controller"
import { AssetDepreciationTrackingPageService } from "./asset-depreciation-tracking.service"

@Module({
	controllers: [AssetDepreciationTrackingPageController],
	providers: [AssetDepreciationTrackingPageService],
	exports: [AssetDepreciationTrackingPageService],
})
export class AssetDepreciationTrackingPageModule {}
