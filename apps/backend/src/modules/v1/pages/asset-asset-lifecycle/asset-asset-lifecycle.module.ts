import { Module } from "@nestjs/common"

import { AssetAssetLifecyclePageController } from "./asset-asset-lifecycle.controller"
import { AssetAssetLifecyclePageService } from "./asset-asset-lifecycle.service"

@Module({
	controllers: [AssetAssetLifecyclePageController],
	providers: [AssetAssetLifecyclePageService],
	exports: [AssetAssetLifecyclePageService],
})
export class AssetAssetLifecyclePageModule {}
