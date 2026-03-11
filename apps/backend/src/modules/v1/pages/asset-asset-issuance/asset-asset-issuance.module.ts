import { Module } from "@nestjs/common"

import { AssetAssetIssuancePageController } from "./asset-asset-issuance.controller"
import { AssetAssetIssuancePageService } from "./asset-asset-issuance.service"

@Module({
	controllers: [AssetAssetIssuancePageController],
	providers: [AssetAssetIssuancePageService],
	exports: [AssetAssetIssuancePageService],
})
export class AssetAssetIssuancePageModule {}
