import { Module } from "@nestjs/common"

import { SecurityEventsModule } from "../security-events/security-events.module"
import { EmailService } from "./email.service"
import { UsersController } from "./users.controller"
import { UsersService } from "./users.service"

@Module({
	imports: [SecurityEventsModule],
	controllers: [UsersController],
	providers: [UsersService, EmailService],
	exports: [UsersService],
})
export class UsersModule {}
