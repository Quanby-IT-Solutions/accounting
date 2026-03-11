import { Module } from "@nestjs/common"

import { AssetAssetPulloutPageController } from "./asset-asset-pullout.controller"
import { AssetAssetPulloutPageService } from "./asset-asset-pullout.service"

@Module({
	controllers: [AssetAssetPulloutPageController],
	providers: [AssetAssetPulloutPageService],
	exports: [AssetAssetPulloutPageService],
})
export class AssetAssetPulloutPageModule {}
