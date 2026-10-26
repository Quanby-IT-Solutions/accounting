import { Module } from "@nestjs/common"

import { RealtimeModule } from "@/common/realtime/realtime.module"

import { NotificationsController } from "./notifications.controller"
import { NotificationsService } from "./notifications.service"
import { WorkflowNotificationsController } from "./workflow-notifications.controller"

@Module({
	imports: [RealtimeModule],
	controllers: [NotificationsController, WorkflowNotificationsController],
	providers: [NotificationsService],
	exports: [NotificationsService],
})
export class NotificationsModule {}
