import { Module } from "@nestjs/common"

import { SuperadminUserManagementPageController } from "./superadmin-user-management.controller"
import { SuperadminUserManagementPageService } from "./superadmin-user-management.service"

@Module({
	controllers: [SuperadminUserManagementPageController],
	providers: [SuperadminUserManagementPageService],
	exports: [SuperadminUserManagementPageService],
})
export class SuperadminUserManagementPageModule {}
