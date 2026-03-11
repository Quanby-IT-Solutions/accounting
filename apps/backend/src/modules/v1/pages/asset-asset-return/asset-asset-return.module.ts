import { Module } from "@nestjs/common"

import { AssetAssetReturnPageController } from "./asset-asset-return.controller"
import { AssetAssetReturnPageService } from "./asset-asset-return.service"

@Module({
	controllers: [AssetAssetReturnPageController],
	providers: [AssetAssetReturnPageService],
	exports: [AssetAssetReturnPageService],
})
export class AssetAssetReturnPageModule {}
