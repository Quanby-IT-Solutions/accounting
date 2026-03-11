import { Module } from "@nestjs/common"

import { AssetAssetDisposalPageController } from "./asset-asset-disposal.controller"
import { AssetAssetDisposalPageService } from "./asset-asset-disposal.service"

@Module({
	controllers: [AssetAssetDisposalPageController],
	providers: [AssetAssetDisposalPageService],
	exports: [AssetAssetDisposalPageService],
})
export class AssetAssetDisposalPageModule {}
