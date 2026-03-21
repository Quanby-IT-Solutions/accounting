import { Module } from "@nestjs/common"

import { SystemNotificationsPageController } from "./system-notifications.controller"
import { SystemNotificationsPageService } from "./system-notifications.service"

@Module({
	controllers: [SystemNotificationsPageController],
	providers: [SystemNotificationsPageService],
	exports: [SystemNotificationsPageService],
})
export class SystemNotificationsPageModule {}
