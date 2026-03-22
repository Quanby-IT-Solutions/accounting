import { Module } from "@nestjs/common"

import { RealtimeModule } from "@/common/realtime/realtime.module"

import { NotificationsController } from "./notifications.controller"
import { NotificationsService } from "./notifications.service"

@Module({
	imports: [RealtimeModule],
	controllers: [NotificationsController],
	providers: [NotificationsService],
	exports: [NotificationsService],
})
export class NotificationsModule {}
