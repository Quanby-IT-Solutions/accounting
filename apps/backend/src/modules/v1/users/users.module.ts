import { Module } from "@nestjs/common"

import { SecurityEventsModule } from "../security-events/security-events.module"
import { EmailService } from "./email.service"
import { RegistrationController } from "./registration.controller"
import { UsersController } from "./users.controller"
import { UsersService } from "./users.service"

@Module({
	imports: [SecurityEventsModule],
	controllers: [UsersController, RegistrationController],
	providers: [UsersService, EmailService],
	exports: [UsersService, EmailService],
})
export class UsersModule {}
