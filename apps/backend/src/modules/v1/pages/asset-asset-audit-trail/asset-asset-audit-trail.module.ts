import { Module } from "@nestjs/common"

import { AssetAssetAuditTrailPageController } from "./asset-asset-audit-trail.controller"
import { AssetAssetAuditTrailPageService } from "./asset-asset-audit-trail.service"

@Module({
	controllers: [AssetAssetAuditTrailPageController],
	providers: [AssetAssetAuditTrailPageService],
	exports: [AssetAssetAuditTrailPageService],
})
export class AssetAssetAuditTrailPageModule {}
