import { Module } from "@nestjs/common"

import { NotificationsModule } from "../notifications/notifications.module"
import { SecurityEventsController } from "./security-events.controller"
import { SecurityEventsService } from "./security-events.service"

@Module({
	imports: [NotificationsModule],
	controllers: [SecurityEventsController],
	providers: [SecurityEventsService],
	exports: [SecurityEventsService],
})
export class SecurityEventsModule {}
