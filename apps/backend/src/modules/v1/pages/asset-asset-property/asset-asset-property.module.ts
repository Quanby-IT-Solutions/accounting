import { Module } from "@nestjs/common"

import { AssetAssetPropertyPageController } from "./asset-asset-property.controller"
import { AssetAssetPropertyPageService } from "./asset-asset-property.service"

@Module({
	controllers: [AssetAssetPropertyPageController],
	providers: [AssetAssetPropertyPageService],
	exports: [AssetAssetPropertyPageService],
})
export class AssetAssetPropertyPageModule {}
