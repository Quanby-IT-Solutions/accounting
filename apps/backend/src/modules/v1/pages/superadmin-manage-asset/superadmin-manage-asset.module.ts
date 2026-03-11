import { Module } from "@nestjs/common"

import { SuperadminManageAssetPageController } from "./superadmin-manage-asset.controller"
import { SuperadminManageAssetPageService } from "./superadmin-manage-asset.service"

@Module({
	controllers: [SuperadminManageAssetPageController],
	providers: [SuperadminManageAssetPageService],
	exports: [SuperadminManageAssetPageService],
})
export class SuperadminManageAssetPageModule {}
