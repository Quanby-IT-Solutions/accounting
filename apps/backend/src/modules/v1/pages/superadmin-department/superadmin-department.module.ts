import { Module } from "@nestjs/common"

import { SuperadminDepartmentPageController } from "./superadmin-department.controller"
import { SuperadminDepartmentPageService } from "./superadmin-department.service"

@Module({
	controllers: [SuperadminDepartmentPageController],
	providers: [SuperadminDepartmentPageService],
	exports: [SuperadminDepartmentPageService],
})
export class SuperadminDepartmentPageModule {}
