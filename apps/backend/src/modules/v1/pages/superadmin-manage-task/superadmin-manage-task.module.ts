import { Module } from "@nestjs/common"

import { SuperadminManageTaskPageController } from "./superadmin-manage-task.controller"
import { SuperadminManageTaskPageService } from "./superadmin-manage-task.service"

@Module({
	controllers: [SuperadminManageTaskPageController],
	providers: [SuperadminManageTaskPageService],
	exports: [SuperadminManageTaskPageService],
})
export class SuperadminManageTaskPageModule {}
